/**
 * Text protocol between CookCode and a model acting as a coding agent.
 * Provider-agnostic: works with any chat model, no tool-calling API needed.
 * Each assistant turn ends with exactly one fenced `cookcode-action` block.
 */
import { normalizeRelPath, type ChangeAction } from '@cookcode/code-execution';

export type AgentAction =
  | { type: 'plan'; steps: string[] }
  | { type: 'list'; path: string }
  | { type: 'read'; paths: string[] }
  | { type: 'propose'; summary: string; changes: Array<{ path: string; action: ChangeAction; content?: string }> }
  | { type: 'command'; program: string; args: string[]; reason: string; cwd?: string }
  | { type: 'ask'; question: string }
  | { type: 'done'; summary: string };

export const MAX_READ_PER_ACTION = 8;
export const MAX_CHANGES_PER_PROPOSAL = 40;

export function systemPrompt(opts: { projectName: string; tree: string; os: string }): string {
  return `You are CookCode Agent, a careful software engineer working inside the project "${opts.projectName}".
You can only act through the actions below. The user reviews and must approve every file change and every command; nothing runs or is written without approval.

Project files (partial listing):
${opts.tree}

End EVERY reply with exactly one action block:

\`\`\`cookcode-action
{ ...json... }
\`\`\`

Actions:
- {"type":"plan","steps":["...", "..."]}  Share a short plan before changing code.
- {"type":"list","path":"src"}  List a directory (relative path, "" for the root).
- {"type":"read","paths":["src/a.ts"]}  Read up to ${MAX_READ_PER_ACTION} files.
- {"type":"propose","summary":"...","changes":[{"path":"src/a.ts","action":"modify","content":"<FULL new file content>"}]}
  action is "create", "modify" or "delete". Always give the full file content for create/modify. Read a file before modifying it.
- {"type":"command","program":"pnpm","args":["test"],"reason":"run the tests"}  Run a program without a shell (no pipes, no &&). Shells are refused.
- {"type":"ask","question":"..."}  Ask the user when the request is ambiguous.
- {"type":"done","summary":"..."}  Finish with a summary of what changed.

Rules: paths are relative to the project root; never touch .git; keep changes minimal and focused; explain briefly before the action block; the operating system is ${opts.os}.`;
}

const BLOCK = /```cookcode-action\s*\n([\s\S]*?)```/g;

export type ParseResult = { ok: true; action: AgentAction; text: string } | { ok: false; error: string; text: string };

const isStr = (v: unknown): v is string => typeof v === 'string';

/** Extracts and validates the last action block. `text` is the reply without it. */
export function parseAction(reply: string): ParseResult {
  const blocks = [...reply.matchAll(BLOCK)];
  const text = reply.replace(BLOCK, '').trim();
  const last = blocks[blocks.length - 1];
  if (!last) return { ok: false, error: 'Missing ```cookcode-action block.', text };
  let raw: unknown;
  try {
    raw = JSON.parse(last[1]!.trim());
  } catch {
    return { ok: false, error: 'The action block is not valid JSON.', text };
  }
  if (typeof raw !== 'object' || raw === null) return { ok: false, error: 'The action must be a JSON object.', text };
  const a = raw as Record<string, unknown>;
  const fail = (error: string): ParseResult => ({ ok: false, error, text });
  const safePath = (p: unknown): string | null => {
    if (!isStr(p)) return null;
    try {
      return normalizeRelPath(p);
    } catch {
      return null;
    }
  };
  switch (a.type) {
    case 'plan': {
      const steps = Array.isArray(a.steps) ? a.steps.filter(isStr).map(s => s.trim()).filter(Boolean) : [];
      return steps.length ? { ok: true, text, action: { type: 'plan', steps: steps.slice(0, 20) } } : fail('plan.steps must be a non-empty list of strings.');
    }
    case 'list': {
      if (a.path === '' || a.path === '.' || a.path === undefined) return { ok: true, text, action: { type: 'list', path: '' } };
      const p = safePath(a.path);
      return p !== null ? { ok: true, text, action: { type: 'list', path: p } } : fail('list.path must be a relative path inside the project.');
    }
    case 'read': {
      const paths = Array.isArray(a.paths) ? a.paths.map(safePath) : [];
      if (!paths.length || paths.some(p => p === null)) return fail('read.paths must be relative paths inside the project.');
      return { ok: true, text, action: { type: 'read', paths: (paths as string[]).slice(0, MAX_READ_PER_ACTION) } };
    }
    case 'propose': {
      if (!Array.isArray(a.changes) || a.changes.length === 0) return fail('propose.changes must be a non-empty list.');
      if (a.changes.length > MAX_CHANGES_PER_PROPOSAL) return fail(`Too many changes (max ${MAX_CHANGES_PER_PROPOSAL}).`);
      const changes: Array<{ path: string; action: ChangeAction; content?: string }> = [];
      for (const c of a.changes) {
        if (typeof c !== 'object' || c === null) return fail('Each change must be an object.');
        const ch = c as Record<string, unknown>;
        const path = safePath(ch.path);
        if (!path) return fail('Each change needs a relative path inside the project.');
        if (path.split('/').includes('.git')) return fail('.git cannot be modified.');
        if (ch.action !== 'create' && ch.action !== 'modify' && ch.action !== 'delete') return fail('change.action must be create, modify or delete.');
        if (ch.action !== 'delete' && !isStr(ch.content)) return fail(`Full content is required to ${ch.action} ${path}.`);
        changes.push({ path, action: ch.action, ...(isStr(ch.content) && ch.action !== 'delete' && { content: ch.content }) });
      }
      if (new Set(changes.map(c => c.path)).size !== changes.length) return fail('Each path may appear only once per proposal.');
      return { ok: true, text, action: { type: 'propose', summary: isStr(a.summary) ? a.summary : 'Modifications proposées', changes } };
    }
    case 'command': {
      if (!isStr(a.program) || !a.program.trim()) return fail('command.program is required.');
      const args = Array.isArray(a.args) ? a.args : [];
      if (!args.every(isStr)) return fail('command.args must be strings.');
      const cwd = a.cwd === undefined || a.cwd === '' ? undefined : safePath(a.cwd);
      if (cwd === null) return fail('command.cwd must be a relative path inside the project.');
      return { ok: true, text, action: { type: 'command', program: a.program.trim(), args: args as string[], reason: isStr(a.reason) ? a.reason : '', ...(cwd && { cwd }) } };
    }
    case 'ask':
      return isStr(a.question) && a.question.trim() ? { ok: true, text, action: { type: 'ask', question: a.question.trim() } } : fail('ask.question is required.');
    case 'done':
      return { ok: true, text, action: { type: 'done', summary: isStr(a.summary) ? a.summary : '' } };
    default:
      return fail('Unknown action type.');
  }
}
