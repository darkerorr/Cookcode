import { describe, expect, it } from 'vitest';
import { ProviderError, type ProviderConfig, type StreamEvent } from '@cookcode/shared';
import {
  MockTransport,
  anthropicAdapter,
  geminiAdapter,
  getAdapter,
  getPreset,
  openAiCompatibleAdapter,
  providerFromPreset,
  validateExtraHeaders,
  createProviderConfig,
  toAnthropicMessages,
  PROVIDER_PRESETS,
} from './index';

const preset = (id: string): ProviderConfig => providerFromPreset(getPreset(id)!);
const sse = (objs: unknown[], done = true) => [...objs.map(o => `data: ${JSON.stringify(o)}\n\n`), ...(done ? ['data: [DONE]\n\n'] : [])];
async function drain(it: AsyncIterable<StreamEvent>) {
  const out: StreamEvent[] = [];
  for await (const ev of it) out.push(ev);
  return out;
}

describe('presets', () => {
  it('every preset has a registered adapter and a valid base URL', () => {
    for (const p of PROVIDER_PRESETS) {
      expect(() => getAdapter(p.protocol)).not.toThrow();
      expect(() => providerFromPreset(p)).not.toThrow();
    }
  });
  it('preset ids are unique', () => {
    const ids = PROVIDER_PRESETS.map(p => p.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('factory', () => {
  it('refuses credential headers', () => {
    expect(() => validateExtraHeaders({ Authorization: 'Bearer x' })).toThrow(ProviderError);
    expect(() => validateExtraHeaders({ 'X-Api-Key': 'x' })).toThrow(/réservé/);
    expect(validateExtraHeaders({ 'HTTP-Referer': 'https://x' })).toEqual({ 'http-referer': 'https://x' });
  });
  it('rejects insecure public URLs', () => {
    expect(() =>
      createProviderConfig({ name: 'X', protocol: 'openai-compatible', baseUrl: 'http://evil.example.com', authScheme: 'bearer' }),
    ).toThrow(/https/);
  });
});

describe('openai-compatible listing', () => {
  it('normalizes OpenRouter metadata (context, modalities, params, pricing)', async () => {
    const t = new MockTransport([
      {
        match: r => r.url === 'https://openrouter.ai/api/v1/models',
        body: JSON.stringify({
          data: [
            {
              id: 'vendor/model-a',
              name: 'Vendor: Model A',
              description: 'desc',
              context_length: 200000,
              created: 1700000000,
              architecture: { input_modalities: ['text', 'image'], output_modalities: ['text'] },
              pricing: { prompt: '0.000003', completion: '0.000015' },
              top_provider: { max_completion_tokens: 64000 },
              supported_parameters: ['tools', 'response_format', 'temperature'],
            },
          ],
        }),
      },
    ]);
    const [m] = await openAiCompatibleAdapter.listModels({ provider: preset('openrouter'), transport: t });
    expect(m).toMatchObject({
      modelId: 'vendor/model-a',
      displayName: 'Model A',
      contextWindow: 200000,
      maxOutputTokens: 64000,
      inputModalities: ['text', 'image'],
      availability: 'listed',
      capabilities: { vision: 'yes', tools: 'yes', jsonMode: 'yes', reasoning: 'no', streaming: 'unknown' },
      pricing: { inputPerMTok: 3, outputPerMTok: 15, currency: 'USD' },
    });
    expect(t.calls[0]!.providerId).toMatch(/^prv_/);
    expect(t.calls[0]!.headers).not.toHaveProperty('authorization');
  });

  it('keeps unknowns unknown for minimal listings (OpenAI / NVIDIA style)', async () => {
    const t = new MockTransport([{ match: () => true, body: JSON.stringify({ object: 'list', data: [{ id: 'm1', owned_by: 'x' }, { id: 'm1' }] }) }]);
    const models = await openAiCompatibleAdapter.listModels({ provider: preset('openai'), transport: t });
    expect(models).toHaveLength(1);
    expect(models[0]).toMatchObject({ inputModalities: [], capabilities: { tools: 'unknown', vision: 'unknown' } });
    expect(models[0]!.contextWindow).toBeUndefined();
    expect(models[0]!.pricing).toBeUndefined();
  });

  it('reads Together arrays, Groq inactive flags and Mistral capabilities', async () => {
    const together = new MockTransport([
      { match: () => true, body: JSON.stringify([{ id: 'emb', type: 'embedding' }, { id: 'chat', type: 'chat', context_length: 8192, pricing: { input: 0.2, output: 0.6 } }]) },
    ]);
    const tm = await openAiCompatibleAdapter.listModels({ provider: preset('together'), transport: together });
    expect(tm[0]!.outputModalities).toEqual(['embedding']);
    expect(tm[1]).toMatchObject({ contextWindow: 8192, pricing: { inputPerMTok: 0.2, outputPerMTok: 0.6 } });

    const groq = new MockTransport([{ match: () => true, body: JSON.stringify({ data: [{ id: 'old', active: false, context_window: 4096 }] }) }]);
    const [g] = await openAiCompatibleAdapter.listModels({ provider: preset('groq'), transport: groq });
    expect(g).toMatchObject({ availability: 'unavailable', contextWindow: 4096 });

    const mistral = new MockTransport([
      { match: () => true, body: JSON.stringify({ data: [{ id: 'mm', max_context_length: 128000, capabilities: { completion_chat: true, function_calling: true, vision: false } }] }) },
    ]);
    const [mm] = await openAiCompatibleAdapter.listModels({ provider: preset('mistral'), transport: mistral });
    expect(mm).toMatchObject({ contextWindow: 128000, inputModalities: ['text'], capabilities: { tools: 'yes', vision: 'no' } });
  });

  it('maps HTTP failures to normalized errors without leaking keys', async () => {
    const t = new MockTransport([
      { match: () => true, status: 401, body: JSON.stringify({ error: { message: 'Incorrect API key provided: sk-abcdefghijklmnop' } }) },
    ]);
    const err = await openAiCompatibleAdapter.listModels({ provider: preset('openai'), transport: t }).catch(e => e);
    expect(err).toBeInstanceOf(ProviderError);
    expect(err.kind).toBe('auth');
    expect(err.message).not.toContain('sk-abcdefghijklmnop');
  });

  it('reads Retry-After on 429', async () => {
    const t = new MockTransport([{ match: () => true, status: 429, headers: { 'retry-after': '7' }, body: '{"error":{"message":"slow down"}}' }]);
    const res = await openAiCompatibleAdapter.testConnection({ provider: preset('groq'), transport: t });
    expect(res.ok).toBe(false);
    expect(res.error).toMatchObject({ kind: 'rate_limit', retryAfterMs: 7000 });
  });

  it('manual-discovery providers do not hit the network on test', async () => {
    const t = new MockTransport([]);
    const res = await openAiCompatibleAdapter.testConnection({ provider: preset('perplexity'), transport: t });
    expect(res.ok).toBe(true);
    expect(t.calls).toHaveLength(0);
  });
});

describe('openai-compatible streaming', () => {
  it('streams text, reasoning and usage and sends stream_options only when enabled', async () => {
    const t = new MockTransport([
      {
        match: r => r.url.endsWith('/chat/completions'),
        body: sse([
          { choices: [{ delta: { reasoning_content: 'hmm' } }] },
          { choices: [{ delta: { content: 'Bon' } }] },
          { choices: [{ delta: { content: 'jour' }, finish_reason: 'stop' }] },
          { choices: [], usage: { prompt_tokens: 5, completion_tokens: 2 } },
        ]).flatMap(s => [s.slice(0, 7), s.slice(7)]),
      },
    ]);
    const events = await drain(
      openAiCompatibleAdapter.streamMessage({ provider: preset('deepseek'), transport: t }, { model: 'x', messages: [{ role: 'user', content: 'hi' }], params: { temperature: 0.2 } }),
    );
    expect(events).toEqual([
      { type: 'reasoning', text: 'hmm' },
      { type: 'text', text: 'Bon' },
      { type: 'text', text: 'jour' },
      { type: 'usage', usage: { inputTokens: 5, outputTokens: 2 } },
      { type: 'done', finishReason: 'stop' },
    ]);
    const body = JSON.parse(t.calls[0]!.body!);
    expect(body).toMatchObject({ model: 'x', stream: true, temperature: 0.2, stream_options: { include_usage: true } });

    const t2 = new MockTransport([{ match: () => true, body: sse([{ choices: [{ delta: { content: 'a' } }] }]) }]);
    await drain(openAiCompatibleAdapter.streamMessage({ provider: preset('mistral'), transport: t2 }, { model: 'x', messages: [{ role: 'user', content: 'hi' }] }));
    expect(JSON.parse(t2.calls[0]!.body!)).not.toHaveProperty('stream_options');
  });

  it('surfaces mid-stream provider errors', async () => {
    const t = new MockTransport([{ match: () => true, body: sse([{ choices: [{ delta: { content: 'a' } }] }, { error: { code: 429, message: 'Rate limited' } }], false) }]);
    const err = await drain(openAiCompatibleAdapter.streamMessage({ provider: preset('openrouter'), transport: t }, { model: 'x', messages: [{ role: 'user', content: 'hi' }] })).catch(e => e);
    expect(err).toMatchObject({ kind: 'rate_limit' });
  });

  it('supports cancellation', async () => {
    const controller = new AbortController();
    const t = new MockTransport([{ match: () => true, body: sse([{ choices: [{ delta: { content: 'a' } }] }, { choices: [{ delta: { content: 'b' } }] }]) }]);
    const events: StreamEvent[] = [];
    const err = await (async () => {
      for await (const ev of openAiCompatibleAdapter.streamMessage({ provider: preset('openai'), transport: t }, { model: 'x', messages: [{ role: 'user', content: 'hi' }] }, controller.signal)) {
        events.push(ev);
        controller.abort();
      }
    })().catch(e => e);
    expect(events).toHaveLength(1);
    expect(err).toMatchObject({ kind: 'cancelled' });
  });

  it('rejects empty requests before any network call', async () => {
    const t = new MockTransport([]);
    expect(() => openAiCompatibleAdapter.streamMessage({ provider: preset('openai'), transport: t }, { model: '', messages: [] })).toThrow(ProviderError);
  });
});

describe('anthropic', () => {
  it('paginates the model listing', async () => {
    const t = new MockTransport([
      { match: r => r.url.includes('after_id=b'), body: JSON.stringify({ data: [{ id: 'c', display_name: 'C' }], has_more: false }) },
      { match: r => r.url.includes('/models?limit'), body: JSON.stringify({ data: [{ id: 'a', display_name: 'A', created_at: '2025-01-01T00:00:00Z' }, { id: 'b' }], has_more: true, last_id: 'b' }) },
    ]);
    const models = await anthropicAdapter.listModels({ provider: preset('anthropic'), transport: t });
    expect(models.map(m => m.modelId)).toEqual(['a', 'b', 'c']);
    expect(models[0]).toMatchObject({ displayName: 'A', releasedAt: '2025-01-01T00:00:00Z', inputModalities: ['text'] });
    expect(t.calls[0]!.headers).toMatchObject({ 'anthropic-version': '2023-06-01' });
  });

  it('builds a valid Messages body and parses the event stream', async () => {
    expect(toAnthropicMessages([
      { role: 'system', content: 'S' },
      { role: 'assistant', content: 'A' },
      { role: 'user', content: 'U1' },
      { role: 'user', content: 'U2' },
    ])).toEqual({ system: 'S', messages: [{ role: 'user', content: '(suite de la conversation)' }, { role: 'assistant', content: 'A' }, { role: 'user', content: 'U1\n\nU2' }] });

    const ev = (type: string, obj: object) => `event: ${type}\ndata: ${JSON.stringify({ type, ...obj })}\n\n`;
    const t = new MockTransport([
      {
        match: r => r.url.endsWith('/messages'),
        body: [
          ev('message_start', { message: { usage: { input_tokens: 12 } } }),
          ev('content_block_delta', { delta: { type: 'thinking_delta', thinking: 'th' } }),
          ev('content_block_delta', { delta: { type: 'text_delta', text: 'Salut' } }),
          ev('message_delta', { delta: { stop_reason: 'max_tokens' }, usage: { output_tokens: 3 } }),
          ev('message_stop', {}),
        ],
      },
    ]);
    const events = await drain(anthropicAdapter.streamMessage({ provider: preset('anthropic'), transport: t }, { model: 'm', messages: [{ role: 'user', content: 'x' }] }));
    expect(events).toEqual([
      { type: 'usage', usage: { inputTokens: 12 } },
      { type: 'reasoning', text: 'th' },
      { type: 'text', text: 'Salut' },
      { type: 'usage', usage: { outputTokens: 3 } },
      { type: 'done', finishReason: 'length' },
    ]);
    expect(JSON.parse(t.calls[0]!.body!)).toMatchObject({ max_tokens: 4096, stream: true });
  });

  it('maps overloaded stream errors to server errors', async () => {
    const t = new MockTransport([{ match: () => true, body: 'event: error\ndata: {"type":"error","error":{"type":"overloaded_error","message":"Overloaded"}}\n\n' }]);
    const err = await drain(anthropicAdapter.streamMessage({ provider: preset('anthropic'), transport: t }, { model: 'm', messages: [{ role: 'user', content: 'x' }] })).catch(e => e);
    expect(err).toMatchObject({ kind: 'server', message: 'Overloaded' });
  });
});

describe('gemini', () => {
  it('lists models, strips the models/ prefix and classifies embeddings', async () => {
    const t = new MockTransport([
      {
        match: r => r.url.startsWith('https://generativelanguage.googleapis.com/v1beta/models?pageSize'),
        body: JSON.stringify({
          models: [
            { name: 'models/g-pro', displayName: 'G Pro', inputTokenLimit: 1048576, outputTokenLimit: 65536, supportedGenerationMethods: ['generateContent', 'countTokens'], thinking: true },
            { name: 'models/emb', supportedGenerationMethods: ['embedContent'] },
          ],
        }),
      },
    ]);
    const [chat, emb] = await geminiAdapter.listModels({ provider: preset('gemini'), transport: t });
    expect(chat).toMatchObject({ modelId: 'g-pro', contextWindow: 1048576, maxOutputTokens: 65536, capabilities: { streaming: 'yes', reasoning: 'yes' } });
    expect(emb).toMatchObject({ modelId: 'emb', outputModalities: ['embedding'], capabilities: { streaming: 'no' } });
  });

  it('streams generateContent output and maps safety stops', async () => {
    const t = new MockTransport([
      {
        match: r => r.url.endsWith('/models/g-pro:streamGenerateContent?alt=sse'),
        body: sse(
          [
            { candidates: [{ content: { parts: [{ text: 'pensée', thought: true }, { text: 'Bonjour' }] } }] },
            { candidates: [{ content: { parts: [{ text: '!' }] }, finishReason: 'SAFETY' }], usageMetadata: { promptTokenCount: 4, candidatesTokenCount: 2 } },
          ],
          false,
        ),
      },
    ]);
    const events = await drain(
      geminiAdapter.streamMessage({ provider: preset('gemini'), transport: t }, { model: 'g-pro', messages: [{ role: 'system', content: 'S' }, { role: 'user', content: 'x' }] }),
    );
    expect(events.at(-1)).toEqual({ type: 'done', finishReason: 'content_filter' });
    expect(events.filter(e => e.type === 'text').map(e => (e as { text: string }).text).join('')).toBe('Bonjour!');
    expect(JSON.parse(t.calls[0]!.body!)).toEqual({ contents: [{ role: 'user', parts: [{ text: 'x' }] }], systemInstruction: { parts: [{ text: 'S' }] } });
  });
});

describe('getCapabilities', () => {
  it('fills streaming only when unknown', () => {
    const base = { modelId: 'm', capabilities: { streaming: 'unknown', tools: 'yes', jsonMode: 'unknown', vision: 'no', reasoning: 'unknown' } } as const;
    expect(openAiCompatibleAdapter.getCapabilities(base)).toMatchObject({ streaming: 'yes', tools: 'yes', vision: 'no' });
    expect(anthropicAdapter.getCapabilities({ ...base, capabilities: { ...base.capabilities, streaming: 'no' } }).streaming).toBe('no');
  });
});
