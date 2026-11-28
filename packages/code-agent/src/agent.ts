import { diffLines, type ExecResult, type FileChange, type WorkspaceAccess } from '@cookcode/code-execution';
import { collectStream, getAdapter, normalizeUnknownError, type Transport } from '@cookcode/providers';
import type { ChatMessage, GenerationParams, ProviderConfig, TokenUsage } from '@cookcode/shared';
import { parseAction, systemPrompt, type AgentAction } from './protocol';

export type TaskStatus = 'queued' | 'planning' | 'running' | 'waiting_approval' | 'completed' | 'failed' | 'cancelled';

export interface ProposedChange extends FileChange {
  /** Content before the change ('' for new files). */
  before: string;
  added: number;
  removed: number;
}

export interface Proposal {
  id: string;
  summary: string;
  changes: ProposedChange[];
}

export interface CommandRequest {
  id: string;
  program: string;
  args: string[];
  cwd?: string;
  reason: string;
}

export type AgentEvent =
  | { type: 'status'; status: TaskStatus }
  | { type: 'model'; text: string; usage?: TokenUsage }
  | { type: 'plan'; steps: string[] }
  | { type: 'listed'; path: string; entries: string[] }
  | { type: 'read'; paths: string[]; failed: string[] }
  | { type: 'proposal'; proposal: Proposal }
  | { type: 'proposal_result'; id: string; decision: 'applied' | 'rejected' | 'failed'; message?: string }
  | { type: 'command'; command: CommandRequest }
  | { type: 'command_output'; id: string; data: string }
  | { type: 'command_result'; id: string; decision: 'ran' | 'rejected' | 'failed'; result?: ExecResult; message?: string }
  | { type: 'question'; text: string }
  | { type: 'answer'; text: string }
  | { type: 'protocol_error'; error: string }
  | { type: 'done'; summary: string }
  | { type: 'error'; message: string };

export interface AgentOptions {
  provider: ProviderConfig;
  transport: Transport;
  model: string;
  workspace: WorkspaceAccess;
  workspaceId: string;
  projectName: string;
  task: string;
  params?: GenerationParams;
  os?: string;
  maxSteps?: number;
  onEvent: (e: AgentEvent) => void;
}

type Decision = { approve: true } | { approve: false; feedback?: string };

const MAX_FILE_CHARS = 24_000;
const MAX_OUTPUT_CHARS = 12_000;
const MAX_PROTOCOL_ERRORS = 3;
const TREE_LIMIT = 300;
const SKIP_DIRS = new Set(['.git', 'node_modules', 'target', 'dist', 'build', '.next', '.venv', '__pycache__']);

/**
 * A real coding agent loop. The model reads files and proposes changes and
 * commands; every write and every command waits for the user's decision and
 * then goes through the workspace layer (which asks for native confirmation).
 */
export class CodingAgent {
  status: TaskStatus = 'queued';
  private readonly controller = new AbortController();
  private pending: { kind: 'proposal' | 'command' | 'question'; id: string; resolve: (d: Decision | string) => void } | null = null;
  private messages: ChatMessage[] = [];
  private seq = 0;

  constructor(private readonly opts: AgentOptions) {}

  get cancelled() {
    return this.controller.signal.aborted;
  }

  private set(status: TaskStatus) {
    this.status = status;
    this.opts.onEvent({ type: 'status', status });
  }

  /** Approve or reject the pending proposal / command. */
  decide(id: string, decision: Decision): boolean {
    if (!this.pending || this.pending.id !== id || this.pending.kind === 'question') return false;
    const p = this.pending;
    this.pending = null;
    p.resolve(decision);
    return true;
  }

  answer(text: string): boolean {
    if (!this.pending || this.pending.kind !== 'question') return false;
    const p = this.pending;
    this.pending = null;
    p.resolve(text);
    return true;
  }

  cancel() {
    this.controller.abort();
    if (this.pending) {
      const p = this.pending;
      this.pending = null;
      p.resolve(p.kind === 'question' ? '' : { approve: false, feedback: 'Task cancelled by the user.' });
    }
  }

  private wait<T extends Decision | string>(kind: 'proposal' | 'command' | 'question', id: string): Promise<T> {
    this.set('waiting_approval');
    return new Promise<T>(resolve => {
      this.pending = { kind, id, resolve: resolve as (d: Decision | string) => void };
    });
  }

  private async tree(): Promise<string> {
    const lines: string[] = [];
    const walk = async (path: string, depth: number) => {
      if (lines.length >= TREE_LIMIT || depth > 3) return;
      let listing;
      try {
        listing = await this.opts.workspace.list(this.opts.workspaceId, path);
      } catch {
        return;
      }
      for (const e of listing.entries) {
        if (lines.length >= TREE_LIMIT) break;
        if (e.kind === 'dir' && SKIP_DIRS.has(e.name)) continue;
        lines.push(`${'  '.repeat(depth)}${e.name}${e.kind === 'dir' ? '/' : ''}`);
        if (e.kind === 'dir') await walk(e.path, depth + 1);
      }
    };
    await walk('', 0);
    return lines.length ? lines.join('\n') + (lines.length >= TREE_LIMIT ? '\n…' : '') : '(empty)';
  }

  private async ask(): Promise<{ text: string; usage?: TokenUsage }> {
    const adapter = getAdapter(this.opts.provider.protocol);
    const result = await collectStream(
      adapter.streamMessage(
        { provider: this.opts.provider, transport: this.opts.transport },
        { model: this.opts.model, messages: this.messages, ...(this.opts.params && { params: this.opts.params }) },
        this.controller.signal,
      ),
    );
    return { text: result.text, ...(result.usage && { usage: result.usage }) };
  }

  private feed(text: string) {
    this.messages.push({ role: 'user', content: text });
  }

  async run(): Promise<TaskStatus> {
    const { workspace, workspaceId } = this.opts;
    try {
      this.set('planning');
      this.messages = [
        { role: 'system', content: systemPrompt({ projectName: this.opts.projectName, tree: await this.tree(), os: this.opts.os ?? 'unknown' }) },
        { role: 'user', content: this.opts.task },
      ];
      let protocolErrors = 0;
      const maxSteps = this.opts.maxSteps ?? 24;
      for (let step = 0; step < maxSteps; step++) {
        if (this.cancelled) return this.finish('cancelled');
        const reply = await this.ask();
        this.messages.push({ role: 'assistant', content: reply.text });
        const parsed = parseAction(reply.text);
        this.opts.onEvent({ type: 'model', text: parsed.text, ...(reply.usage && { usage: reply.usage }) });
        if (!parsed.ok) {
          this.opts.onEvent({ type: 'protocol_error', error: parsed.error });
          if (++protocolErrors > MAX_PROTOCOL_ERRORS) throw new Error(`Le modèle ne respecte pas le protocole d’action (${parsed.error}).`);
          this.feed(`Your reply could not be used: ${parsed.error} End your reply with exactly one valid cookcode-action block.`);
          continue;
        }
        protocolErrors = 0;
        const done = await this.handle(parsed.action, workspace, workspaceId);
        if (done) return this.finish('completed');
      }
      throw new Error(`La tâche a atteint la limite de ${this.opts.maxSteps ?? 24} étapes sans se terminer.`);
    } catch (err) {
      if (this.cancelled) return this.finish('cancelled');
      this.opts.onEvent({ type: 'error', message: normalizeUnknownError(err).message });
      return this.finish('failed');
    }
  }

  private finish(status: TaskStatus): TaskStatus {
    this.set(status);
    return status;
  }

  /** Returns true when the task is finished. */
  private async handle(action: AgentAction, workspace: WorkspaceAccess, workspaceId: string): Promise<boolean> {
    if (this.status !== 'running') this.set('running');
    switch (action.type) {
      case 'plan':
        this.opts.onEvent({ type: 'plan', steps: action.steps });
        this.feed('Plan recorded. Continue with the next action.');
        return false;
      case 'list': {
        try {
          const listing = await workspace.list(workspaceId, action.path);
          const entries = listing.entries.map(e => `${e.name}${e.kind === 'dir' ? '/' : ''}`);
          this.opts.onEvent({ type: 'listed', path: action.path, entries });
          this.feed(`Listing of "${action.path || '.'}":\n${entries.join('\n') || '(empty)'}${listing.truncated ? '\n…(truncated)' : ''}`);
        } catch (e) {
          this.feed(`Listing failed: ${e instanceof Error ? e.message : String(e)}`);
        }
        return false;
      }
      case 'read': {
        const parts: string[] = [];
        const failed: string[] = [];
        for (const path of action.paths) {
          try {
            const f = await workspace.read(workspaceId, path);
            if (f.binary || f.tooLarge || f.content === undefined) {
              failed.push(path);
              parts.push(`=== ${path} ===\n(${f.binary ? 'binary file' : 'file too large'}, not shown)`);
            } else {
              const body = f.content.length > MAX_FILE_CHARS ? `${f.content.slice(0, MAX_FILE_CHARS)}\n…(truncated at ${MAX_FILE_CHARS} chars)` : f.content;
              parts.push(`=== ${path} ===\n${body}`);
            }
          } catch (e) {
            failed.push(path);
            parts.push(`=== ${path} ===\n(could not read: ${e instanceof Error ? e.message : String(e)})`);
          }
        }
        this.opts.onEvent({ type: 'read', paths: action.paths, failed });
        this.feed(parts.join('\n\n'));
        return false;
      }
      case 'propose': {
        const id = `p${++this.seq}`;
        const changes: ProposedChange[] = [];
        for (const c of action.changes) {
          let before = '';
          let exists = false;
          try {
            const f = await workspace.read(workspaceId, c.path);
            exists = true;
            before = f.content ?? '';
          } catch {
            exists = false;
          }
          if (c.action === 'create' && exists) {
            this.feed(`Proposal refused: ${c.path} already exists, use "modify" after reading it.`);
            return false;
          }
          if ((c.action === 'modify' || c.action === 'delete') && !exists) {
            this.feed(`Proposal refused: ${c.path} does not exist.`);
            return false;
          }
          const after = c.action === 'delete' ? '' : (c.content ?? '');
          const d = diffLines(before, after);
          changes.push({
            path: c.path,
            action: c.action,
            ...(c.action !== 'delete' && { content: after }),
            ...(exists && { expected: before }),
            before,
            added: d.added,
            removed: d.removed,
          });
        }
        const proposal: Proposal = { id, summary: action.summary, changes };
        this.opts.onEvent({ type: 'proposal', proposal });
        const decision = await this.wait<Decision>('proposal', id);
        if (this.cancelled) return false;
        this.set('running');
        if (!decision.approve) {
          this.opts.onEvent({ type: 'proposal_result', id, decision: 'rejected', ...(decision.feedback && { message: decision.feedback }) });
          this.feed(`The user rejected the proposal.${decision.feedback ? ` Feedback: ${decision.feedback}` : ''} Adjust your approach.`);
          return false;
        }
        try {
          const results = await workspace.applyChanges(
            workspaceId,
            changes.map(({ path, action, content, expected }) => ({ path, action, ...(content !== undefined && { content }), ...(expected !== undefined && { expected }) })),
            action.summary,
          );
          const failed = results.filter(r => !r.ok);
          this.opts.onEvent({ type: 'proposal_result', id, decision: failed.length ? 'failed' : 'applied', ...(failed.length && { message: failed.map(f => `${f.path}: ${f.message}`).join('; ') }) });
          this.feed(failed.length ? `Some changes failed: ${failed.map(f => `${f.path}: ${f.message}`).join('; ')}` : `Changes applied to: ${results.map(r => r.path).join(', ')}.`);
        } catch (e) {
          const message = e instanceof Error ? e.message : String(e);
          this.opts.onEvent({ type: 'proposal_result', id, decision: 'failed', message });
          this.feed(`Applying the changes failed: ${message}`);
        }
        return false;
      }
      case 'command': {
        const id = `c${++this.seq}`;
        const command: CommandRequest = { id, program: action.program, args: action.args, reason: action.reason, ...(action.cwd && { cwd: action.cwd }) };
        this.opts.onEvent({ type: 'command', command });
        const decision = await this.wait<Decision>('command', id);
        if (this.cancelled) return false;
        this.set('running');
        if (!decision.approve) {
          this.opts.onEvent({ type: 'command_result', id, decision: 'rejected', ...(decision.feedback && { message: decision.feedback }) });
          this.feed(`The user declined to run the command.${decision.feedback ? ` Feedback: ${decision.feedback}` : ''}`);
          return false;
        }
        try {
          const handle = workspace.exec(
            { workspaceId, program: action.program, args: action.args, ...(action.cwd && { cwd: action.cwd }) },
            e => {
              if (e.type === 'stdout' || e.type === 'stderr') this.opts.onEvent({ type: 'command_output', id, data: e.data });
            },
          );
          const result = await handle.done;
          this.opts.onEvent({ type: 'command_result', id, decision: 'ran', result });
          const out = result.output.length > MAX_OUTPUT_CHARS ? `…${result.output.slice(-MAX_OUTPUT_CHARS)}` : result.output;
          this.feed(`Command finished with exit code ${result.code ?? 'none'}${result.timedOut ? ' (timed out)' : ''}${result.cancelled ? ' (cancelled)' : ''}.\nOutput:\n${out || '(no output)'}`);
        } catch (e) {
          const message = e instanceof Error ? e.message : String(e);
          this.opts.onEvent({ type: 'command_result', id, decision: 'failed', message });
          this.feed(`The command could not run: ${message}`);
        }
        return false;
      }
      case 'ask': {
        const id = `q${++this.seq}`;
        this.opts.onEvent({ type: 'question', text: action.question });
        const reply = await this.wait<string>('question', id);
        if (this.cancelled) return false;
        this.set('running');
        this.opts.onEvent({ type: 'answer', text: reply });
        this.feed(reply);
        return false;
      }
      case 'done':
        this.opts.onEvent({ type: 'done', summary: action.summary });
        return true;
    }
  }
}
