/**
 * Contract between CookCode's UI / coding agent and a project workspace.
 * The desktop app implements it with native commands (see
 * apps/desktop/src-tauri/src/workspace.rs and exec.rs); tests use
 * MemoryWorkspace. Nothing here can reach outside a granted workspace.
 */

export interface WorkspaceRoot {
  id: string;
  name: string;
  /** Absolute path, shown to the user for orientation only. */
  root: string;
  addedAt: string;
}

export type EntryKind = 'dir' | 'file' | 'other';

export interface DirEntry {
  name: string;
  /** Path relative to the workspace root, with forward slashes. */
  path: string;
  kind: EntryKind;
  size: number;
}

export interface DirListing {
  entries: DirEntry[];
  truncated: boolean;
}

export interface FileContent {
  path: string;
  size: number;
  binary: boolean;
  tooLarge: boolean;
  content?: string;
}

export type ChangeAction = 'create' | 'modify' | 'delete';

export interface FileChange {
  path: string;
  action: ChangeAction;
  /** New full content (create / modify). */
  content?: string;
  /** Content the change was computed from; the write is refused if the file changed. */
  expected?: string;
}

export interface ChangeResult {
  path: string;
  ok: boolean;
  message?: string;
}

export interface ExecRequest {
  workspaceId: string;
  program: string;
  args: string[];
  /** Working directory relative to the workspace root. */
  cwd?: string;
  timeoutMs?: number;
}

export type ExecEvent =
  | { type: 'started'; pid?: number }
  | { type: 'stdout'; data: string }
  | { type: 'stderr'; data: string }
  | { type: 'truncated' }
  | { type: 'exited'; code: number | null; durationMs: number; timedOut: boolean; cancelled: boolean };

export interface ExecResult {
  code: number | null;
  durationMs: number;
  timedOut: boolean;
  cancelled: boolean;
  /** Combined output, capped. */
  output: string;
}

export interface ExecHandle {
  runId: string;
  done: Promise<ExecResult>;
  cancel(): void;
}

export interface GitFile {
  path: string;
  /** Porcelain v1 status code, e.g. " M", "A ", "??". */
  code: string;
}

export interface GitStatus {
  isRepo: boolean;
  branch?: string;
  ahead: number;
  behind: number;
  files: GitFile[];
}

export interface WorkspaceAccess {
  list(workspaceId: string, path: string): Promise<DirListing>;
  read(workspaceId: string, path: string): Promise<FileContent>;
  /** Direct save of a file the user edited. */
  write(workspaceId: string, path: string, content: string): Promise<void>;
  /** Applies reviewed changes; the native layer asks the user to confirm. */
  applyChanges(workspaceId: string, changes: FileChange[], summary: string): Promise<ChangeResult[]>;
  /** Runs a command; the native layer asks the user to confirm. */
  exec(req: ExecRequest, onEvent?: (e: ExecEvent) => void): ExecHandle;
  gitStatus(workspaceId: string): Promise<GitStatus>;
  /** File content at HEAD, or null when untracked / not a repository. */
  gitHead(workspaceId: string, path: string): Promise<string | null>;
}

export class WorkspaceError extends Error {
  constructor(
    readonly kind: string,
    message: string,
  ) {
    super(message);
    this.name = 'WorkspaceError';
  }
}

export interface SearchMatch {
  path: string;
  /** 1-based. */
  line: number;
  text: string;
}

export interface SearchResult {
  matches: SearchMatch[];
  filesScanned: number;
  truncated: boolean;
}
