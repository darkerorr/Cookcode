import { describe, expect, it } from 'vitest';
import { MemoryWorkspace } from '@cookcode/code-execution';
import { getPreset, providerFromPreset, type Transport, type TransportRequest } from '@cookcode/providers';
import { CodingAgent, parseAction, type AgentEvent } from './index';

/** Test double: answers each model request with the next scripted reply (OpenAI-style SSE). */
class ScriptedTransport implements Transport {
  readonly requests: TransportRequest[] = [];
  constructor(private readonly replies: string[]) {}
  async request(req: TransportRequest) {
    this.requests.push(req);
    const text = this.replies.shift() ?? 'no more replies';
    const body = (async function* () {
      yield `data: ${JSON.stringify({ choices: [{ delta: { content: text } }] })}\n\n`;
      yield 'data: [DONE]\n\n';
    })();
    return { status: 200, headers: {}, body };
  }
}

const act = (o: unknown, text = 'Je continue.') => `${text}\n\n\`\`\`cookcode-action\n${JSON.stringify(o)}\n\`\`\``;
const provider = providerFromPreset(getPreset('openai')!);

function setup(replies: string[], files: Record<string, string> = { 'src/sum.ts': 'export const sum = (a: number, b: number) => a - b;\n' }) {
  const workspace = new MemoryWorkspace(files, req => ({ code: 0, output: `ran ${req.program} ${req.args.join(' ')}` }));
  const transport = new ScriptedTransport(replies);
  const events: AgentEvent[] = [];
  const agent = new CodingAgent({ provider, transport, model: 'gpt-x', workspace, workspaceId: 'w', projectName: 'demo', task: 'Corrige sum', onEvent: e => events.push(e) });
  return { workspace, transport, events, agent };
}

/** Approves/rejects pending requests as they appear. */
function autopilot(agent: CodingAgent, events: AgentEvent[], decide: (e: AgentEvent) => { approve: true } | { approve: false; feedback?: string } | undefined) {
  const seen = new Set<string>();
  const tick = setInterval(() => {
    for (const e of events) {
      const id = e.type === 'proposal' ? e.proposal.id : e.type === 'command' ? e.command.id : undefined;
      if (id && !seen.has(id) && agent.status === 'waiting_approval') {
        const d = decide(e);
        if (d) {
          seen.add(id);
          agent.decide(id, d);
        }
      }
    }
  }, 1);
  return () => clearInterval(tick);
}

describe('protocol', () => {
  it('validates actions strictly', () => {
    expect(parseAction(act({ type: 'read', paths: ['../etc/passwd'] })).ok).toBe(false);
    expect(parseAction(act({ type: 'propose', changes: [{ path: '.git/config', action: 'create', content: 'x' }] })).ok).toBe(false);
    expect(parseAction(act({ type: 'propose', changes: [{ path: 'a.ts', action: 'modify' }] })).ok).toBe(false);
    expect(parseAction('no block').ok).toBe(false);
    const ok = parseAction(act({ type: 'command', program: 'pnpm', args: ['test'], reason: 'tests' }, 'Je lance les tests.'));
    expect(ok).toMatchObject({ ok: true, text: 'Je lance les tests.', action: { type: 'command', program: 'pnpm', args: ['test'] } });
  });
});

describe('CodingAgent', () => {
  it('plans, reads, proposes, applies after approval and finishes', async () => {
    const fixed = 'export const sum = (a: number, b: number) => a + b;\n';
    const { agent, events, workspace, transport } = setup([
      act({ type: 'plan', steps: ['Lire sum.ts', 'Corriger le signe'] }),
      act({ type: 'read', paths: ['src/sum.ts'] }),
      act({ type: 'propose', summary: 'Corrige l’addition', changes: [{ path: 'src/sum.ts', action: 'modify', content: fixed }] }),
      act({ type: 'done', summary: 'sum additionne désormais.' }),
    ]);
    const stop = autopilot(agent, events, () => ({ approve: true }));
    const status = await agent.run();
    stop();
    expect(status).toBe('completed');
    expect(workspace.files.get('src/sum.ts')).toBe(fixed);
    const proposal = events.find(e => e.type === 'proposal');
    expect(proposal).toMatchObject({ proposal: { changes: [{ path: 'src/sum.ts', added: 1, removed: 1, expected: 'export const sum = (a: number, b: number) => a - b;\n' }] } });
    expect(events.map(e => e.type === 'status' && e.status).filter(Boolean)).toEqual(['planning', 'running', 'waiting_approval', 'running', 'completed']);
    // the model saw the file content it asked for
    expect(JSON.parse(transport.requests[2]!.body!).messages.at(-1).content).toContain('a - b');
  });

  it('feeds rejection feedback back to the model and never writes', async () => {
    const { agent, events, workspace, transport } = setup([
      act({ type: 'propose', summary: 's', changes: [{ path: 'src/new.ts', action: 'create', content: 'x' }] }),
      act({ type: 'done', summary: 'Abandon.' }),
    ]);
    const stop = autopilot(agent, events, () => ({ approve: false, feedback: 'Pas de nouveau fichier.' }));
    expect(await agent.run()).toBe('completed');
    stop();
    expect(workspace.files.has('src/new.ts')).toBe(false);
    expect(JSON.parse(transport.requests[1]!.body!).messages.at(-1).content).toContain('Pas de nouveau fichier.');
  });

  it('runs an approved command and reports its output', async () => {
    const { agent, events, workspace } = setup([act({ type: 'command', program: 'pnpm', args: ['test'], reason: 'tests' }), act({ type: 'done', summary: 'ok' })]);
    const stop = autopilot(agent, events, () => ({ approve: true }));
    await agent.run();
    stop();
    expect(workspace.executed).toEqual([{ workspaceId: 'w', program: 'pnpm', args: ['test'] }]);
    expect(events.find(e => e.type === 'command_result')).toMatchObject({ decision: 'ran', result: { code: 0, output: 'ran pnpm test' } });
  });

  it('refuses to overwrite an existing file with "create"', async () => {
    const { agent, events, transport } = setup([
      act({ type: 'propose', summary: 's', changes: [{ path: 'src/sum.ts', action: 'create', content: 'x' }] }),
      act({ type: 'done', summary: 'ok' }),
    ]);
    await agent.run();
    expect(events.some(e => e.type === 'proposal')).toBe(false);
    expect(JSON.parse(transport.requests[1]!.body!).messages.at(-1).content).toContain('already exists');
  });

  it('recovers from protocol errors, then fails after repeated ones', async () => {
    const recover = setup(['oops no action', act({ type: 'done', summary: 'ok' })]);
    expect(await recover.agent.run()).toBe('completed');
    expect(recover.events.some(e => e.type === 'protocol_error')).toBe(true);
    const broken = setup(['a', 'b', 'c', 'd', 'e']);
    expect(await broken.agent.run()).toBe('failed');
    expect(broken.events.find(e => e.type === 'error')).toMatchObject({ message: expect.stringContaining('protocole') });
  });

  it('can be cancelled while waiting for approval', async () => {
    const { agent, events, workspace } = setup([act({ type: 'propose', summary: 's', changes: [{ path: 'src/x.ts', action: 'create', content: 'x' }] })]);
    const run = agent.run();
    await new Promise(r => setTimeout(r, 10));
    expect(agent.status).toBe('waiting_approval');
    agent.cancel();
    expect(await run).toBe('cancelled');
    expect(workspace.files.has('src/x.ts')).toBe(false);
    expect(events.at(-1)).toEqual({ type: 'status', status: 'cancelled' });
  });

  it('stops at the step limit', async () => {
    const replies = Array.from({ length: 10 }, () => act({ type: 'list', path: '' }));
    const { workspace } = setup([]);
    const events: AgentEvent[] = [];
    const agent = new CodingAgent({ provider, transport: new ScriptedTransport(replies), model: 'm', workspace, workspaceId: 'w', projectName: 'p', task: 't', maxSteps: 3, onEvent: e => events.push(e) });
    expect(await agent.run()).toBe('failed');
    expect(events.find(e => e.type === 'error')).toMatchObject({ message: expect.stringContaining('3 étapes') });
  });
});
