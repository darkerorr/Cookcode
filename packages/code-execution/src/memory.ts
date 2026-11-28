import { normalizeRelPath } from './diff';
import { WorkspaceError, type ChangeResult, type DirListing, type ExecEvent, type ExecHandle, type ExecRequest, type FileChange, type FileContent, type GitStatus, type WorkspaceAccess } from './types';

/**
 * In-memory workspace for tests (identified as such everywhere it is used).
 * Commands are answered by a script supplied by the test; approvals can be
 * refused to exercise rejection paths.
 */
export class MemoryWorkspace implements WorkspaceAccess {
  readonly files = new Map<string, string>();
  readonly applied: FileChange[][] = [];
  readonly executed: ExecRequest[] = [];
  approveChanges = true;
  approveCommands = true;

  constructor(
    initial: Record<string, string> = {},
    private readonly commands: (req: ExecRequest) => { code: number; output: string } = () => ({ code: 0, output: '' }),
  ) {
    for (const [p, c] of Object.entries(initial)) this.files.set(normalizeRelPath(p), c);
  }

  async list(_ws: string, path: string): Promise<DirListing> {
    const prefix = path ? `${normalizeRelPath(path)}/` : '';
    const seen = new Map<string, 'dir' | 'file'>();
    for (const f of this.files.keys()) {
      if (!f.startsWith(prefix)) continue;
      const rest = f.slice(prefix.length);
      const [head, ...tail] = rest.split('/');
      seen.set(head!, tail.length ? 'dir' : 'file');
    }
    return {
      entries: [...seen].map(([name, kind]) => ({ name, path: prefix + name, kind, size: kind === 'file' ? (this.files.get(prefix + name)?.length ?? 0) : 0 })),
      truncated: false,
    };
  }

  async read(_ws: string, path: string): Promise<FileContent> {
    const p = normalizeRelPath(path);
    const content = this.files.get(p);
    if (content === undefined) throw new WorkspaceError('not_found', `Fichier introuvable : ${p}`);
    return { path: p, size: content.length, binary: false, tooLarge: false, content };
  }

  async write(_ws: string, path: string, content: string): Promise<void> {
    this.files.set(normalizeRelPath(path), content);
  }

  async applyChanges(_ws: string, changes: FileChange[], _summary = ""): Promise<ChangeResult[]> {
    if (!this.approveChanges) throw new WorkspaceError('cancelled', 'Modifications refusées.');
    for (const c of changes) {
      const p = normalizeRelPath(c.path);
      if (c.expected !== undefined && (this.files.get(p) ?? '') !== c.expected) throw new WorkspaceError('config', `${p} a changé depuis la proposition.`);
      if (c.action === 'create' && this.files.has(p)) throw new WorkspaceError('config', `${p} existe déjà.`);
    }
    this.applied.push(changes);
    return changes.map(c => {
      const p = normalizeRelPath(c.path);
      if (c.action === 'delete') this.files.delete(p);
      else this.files.set(p, c.content ?? '');
      return { path: p, ok: true };
    });
  }

  exec(req: ExecRequest, onEvent?: (e: ExecEvent) => void): ExecHandle {
    const done = (async () => {
      if (!this.approveCommands) throw new WorkspaceError('cancelled', 'Exécution refusée.');
      this.executed.push(req);
      const { code, output } = this.commands(req);
      onEvent?.({ type: 'started' });
      if (output) onEvent?.({ type: 'stdout', data: output });
      onEvent?.({ type: 'exited', code, durationMs: 1, timedOut: false, cancelled: false });
      return { code, durationMs: 1, timedOut: false, cancelled: false, output };
    })();
    return { runId: `run_${this.executed.length}`, done, cancel: () => undefined };
  }

  async gitStatus(): Promise<GitStatus> {
    return { isRepo: false, ahead: 0, behind: 0, files: [] };
  }

  async gitHead(): Promise<string | null> {
    return null;
  }
}
