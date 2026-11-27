import { describe, expect, it, beforeEach } from 'vitest';
import { MockTransport, getPreset, providerFromPreset, type Transport, type TransportRequest } from '@cookcode/providers';
import { openDatabase, type Database } from '@cookcode/database';
import { NodeSqliteExecutor } from '../../database/src/node-executor';
import { buildContext, ChatService, estimateTokens, titleFromMessage, type ChatEvent } from './index';

const sse = (...texts: string[]) => [...texts.map(t => `data: ${JSON.stringify({ choices: [{ delta: { content: t } }] })}\n\n`), 'data: {"choices":[{"delta":{},"finish_reason":"stop"}]}\n\n', 'data: [DONE]\n\n'];

describe('context window', () => {
  it('keeps system prompt and latest turns that fit', () => {
    const long = 'x'.repeat(4000);
    const history = [
      { role: 'user' as const, content: long },
      { role: 'assistant' as const, content: long },
      { role: 'user' as const, content: 'court' },
      { role: 'assistant' as const, content: 'réponse' },
      { role: 'user' as const, content: 'dernière question' },
    ];
    const ctx = buildContext(history, { systemPrompt: 'Sois bref', contextWindow: 1300, reserveForOutput: 256 });
    expect(ctx.messages[0]).toEqual({ role: 'system', content: 'Sois bref' });
    expect(ctx.messages.at(-1)!.content).toBe('dernière question');
    expect(ctx.messages[1]!.role).toBe('user');
    expect(ctx.dropped).toBeGreaterThan(0);
  });
  it('always keeps the last message even if oversized', () => {
    const ctx = buildContext([{ role: 'user', content: 'y'.repeat(100000) }], { contextWindow: 1000 });
    expect(ctx.messages).toHaveLength(1);
  });
  it('estimates and titles', () => {
    expect(estimateTokens('abcd'.repeat(10))).toBe(14);
    expect(titleFromMessage('  explique-moi **les closures** en `JavaScript` stp ')).toBe('Explique-moi les closures en JavaScript stp');
    expect(titleFromMessage('a'.repeat(30) + ' ' + 'b'.repeat(30))).toBe('A'.padEnd(30, 'a') + '…');
  });
});

describe('ChatService', () => {
  let db: Database;
  const openai = providerFromPreset(getPreset('openai')!);
  const groq = providerFromPreset(getPreset('groq')!);

  beforeEach(async () => {
    db = await openDatabase(new NodeSqliteExecutor());
    await db.providers.insert(openai);
    await db.providers.insert(groq);
    await db.models.applySync(openai.id, [
      { providerId: openai.id, modelId: 'gpt-x', displayName: 'X', inputModalities: [], outputModalities: [], capabilities: { streaming: 'unknown', tools: 'unknown', jsonMode: 'unknown', vision: 'unknown', reasoning: 'unknown' }, availability: 'listed', source: 'provider-api' },
    ]);
  });

  it('streams, persists, titles the conversation and marks the model verified', async () => {
    const t = new MockTransport([{ match: r => r.url.endsWith('/chat/completions'), body: sse('Bon', 'jour') }]);
    const svc = new ChatService(db, t, { persistIntervalMs: 0 });
    const events: ChatEvent[] = [];
    svc.subscribe(e => events.push(e));
    const conv = await db.conversations.create({ systemPrompt: 'Tu es concis.' });
    const answer = await svc.send(conv.id, 'Salut, comment ça va ?', { provider: openai, modelId: 'gpt-x' });

    expect(answer).toMatchObject({ status: 'complete', content: 'Bonjour', finishReason: 'stop', providerName: 'OpenAI', modelId: 'gpt-x' });
    const stored = await db.messages.list(conv.id);
    expect(stored.map(m => [m.role, m.content, m.status])).toEqual([['user', 'Salut, comment ça va ?', 'complete'], ['assistant', 'Bonjour', 'complete']]);
    expect((await db.conversations.get(conv.id))!.title).toBe('Salut, comment ça va ?');
    expect((await db.models.listByProvider(openai.id))[0]!.availability).toBe('verified');
    const sent = JSON.parse(t.calls[0]!.body!);
    expect(sent.messages).toEqual([{ role: 'system', content: 'Tu es concis.' }, { role: 'user', content: 'Salut, comment ça va ?' }]);
    expect(events.some(e => e.type === 'message' && e.message.content === 'Bon')).toBe(true);
  });

  it('records provider errors on the message and flags missing models', async () => {
    const t = new MockTransport([{ match: () => true, status: 404, body: '{"error":{"message":"model gpt-x does not exist"}}' }]);
    const svc = new ChatService(db, t);
    const conv = await db.conversations.create();
    const answer = await svc.send(conv.id, 'hello', { provider: openai, modelId: 'gpt-x' });
    expect(answer).toMatchObject({ status: 'error', error: { kind: 'not_found' } });
    expect((await db.models.listByProvider(openai.id))[0]!.availability).toBe('unavailable');
  });

  it('cancels a running generation and keeps the partial text', async () => {
    let release!: () => void;
    const gate = new Promise<void>(r => (release = r));
    const slow: Transport = {
      async request(req: TransportRequest) {
        return {
          status: 200,
          headers: {},
          body: (async function* () {
            yield 'data: {"choices":[{"delta":{"content":"partiel"}}]}\n\n';
            await gate;
            if (req.signal?.aborted) throw Object.assign(new Error('aborted'), { name: 'AbortError' });
            yield 'data: [DONE]\n\n';
          })(),
        };
      },
    };
    const svc = new ChatService(db, slow, { persistIntervalMs: 0 });
    const conv = await db.conversations.create();
    svc.subscribe(e => {
      if (e.type === 'message' && e.message.content === 'partiel') {
        svc.cancel(e.message.id);
        release();
      }
    });
    const answer = await svc.send(conv.id, 'long', { provider: openai, modelId: 'gpt-x' });
    expect(answer).toMatchObject({ status: 'cancelled', content: 'partiel', finishReason: 'cancelled' });
    expect(svc.isRunning(answer.id)).toBe(false);
  });

  it('regenerates the last answer', async () => {
    let n = 0;
    const t = new MockTransport([{ match: () => true, body: sse('v1') }]);
    const t2 = { request: (r: TransportRequest) => (n++ === 0 ? t.request(r) : new MockTransport([{ match: () => true, body: sse('v2') }]).request(r)) };
    const svc = new ChatService(db, t2);
    const conv = await db.conversations.create();
    const a1 = await svc.send(conv.id, 'q', { provider: openai, modelId: 'gpt-x' });
    const a2 = await svc.regenerate(conv.id, a1.id, { provider: openai, modelId: 'gpt-x' });
    expect(a2.content).toBe('v2');
    expect((await db.messages.list(conv.id)).map(m => m.content)).toEqual(['q', 'v2']);
  });

  it('compares models in parallel with independent failures', async () => {
    const t = new MockTransport([
      { match: r => r.url.startsWith('https://api.openai.com'), body: sse('réponse A') },
      { match: r => r.url.startsWith('https://api.groq.com'), status: 429, headers: { 'retry-after': '3' }, body: '{"error":{"message":"rate limit"}}' },
    ]);
    const svc = new ChatService(db, t);
    const conv = await db.conversations.create({ mode: 'compare' });
    const results = await svc.compare(conv.id, 'Même question', [
      { provider: openai, modelId: 'gpt-x' },
      { provider: groq, modelId: 'llama-y' },
    ]);
    expect(results.map(r => [r.providerName, r.modelId, r.status])).toEqual([
      ['OpenAI', 'gpt-x', 'complete'],
      ['Groq', 'llama-y', 'error'],
    ]);
    expect(results[1]!.error!.kind).toBe('rate_limit');
    const usage = await db.executor.select<{ kind: string; status: string; error_kind: string | null }>('SELECT kind, status, error_kind FROM usage_events ORDER BY id');
    expect(usage).toEqual([
      expect.objectContaining({ kind: 'compare' }),
      expect.objectContaining({ kind: 'compare' }),
    ]);
    expect(usage.map(u => u.status).sort()).toEqual(['error', 'success']);
    expect(results[0]!.compareGroup).toBe(results[1]!.compareGroup);
  });

  it('times out a comparison target without blocking the others', async () => {
    const hanging: Transport = {
      async request(req) {
        if (req.url.startsWith('https://api.groq.com')) {
          return {
            status: 200,
            headers: {},
            body: (async function* () {
              await new Promise<void>((_, reject) => req.signal?.addEventListener('abort', () => reject(Object.assign(new Error('a'), { name: 'AbortError' }))));
              yield '';
            })(),
          };
        }
        return new MockTransport([{ match: () => true, body: sse('ok') }]).request(req);
      },
    };
    const svc = new ChatService(db, hanging, { compareTimeoutMs: 50 });
    const conv = await db.conversations.create();
    const [a, b] = await svc.compare(conv.id, 'q', [{ provider: openai, modelId: 'gpt-x' }, { provider: groq, modelId: 'slow' }]);
    expect(a!.status).toBe('complete');
    expect(b).toMatchObject({ status: 'error', error: { kind: 'timeout' } });
  });
});
