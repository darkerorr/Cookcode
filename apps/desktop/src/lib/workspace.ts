import { Channel, invoke } from '@tauri-apps/api/core';
import { createId } from '@cookcode/shared';
import {
  WorkspaceError,
  type ChangeResult,
  type DirListing,
  type ExecEvent,
  type ExecHandle,
  type ExecRequest,
  type FileChange,
  type FileContent,
  type GitStatus,
  type SearchResult,
  type WorkspaceAccess,
  type WorkspaceRoot,
} from '@cookcode/code-execution';

const MAX_KEPT_OUTPUT = 200_000;

function toError(e: unknown): WorkspaceError {
  if (e instanceof WorkspaceError) return e;
  if (typeof e === 'object' && e && 'kind' in e && 'message' in e) return new WorkspaceError(String((e as { kind: unknown }).kind), String((e as { message: unknown }).message));
  return new WorkspaceError('unknown', String(e));
}

async function call<T>(cmd: string, args: Record<string, unknown>): Promise<T> {
  try {
    return await invoke<T>(cmd, args);
  } catch (e) {
    throw toError(e);
  }
}

/** Folder registry: access is granted only through the native folder picker. */
export const workspaces = {
  pick: () => call<WorkspaceRoot | null>('workspace_pick', {}),
  list: () => call<WorkspaceRoot[]>('workspace_list', {}),
  forget: (workspaceId: string) => call<void>('workspace_forget', { workspaceId }),
};

/** WorkspaceAccess over the native commands (workspace.rs / exec.rs). */
export const nativeWorkspace: WorkspaceAccess = {
  list: (workspaceId, path) => call<DirListing>('fs_list', { workspaceId, path }),
  read: (workspaceId, path) => call<FileContent>('fs_read', { workspaceId, path }),
  write: (workspaceId, path, content) => call<void>('fs_write', { workspaceId, path, content }),
  applyChanges: (workspaceId, changes: FileChange[], summary) => call<ChangeResult[]>('changes_apply', { workspaceId, changes, summary }),
  gitStatus: workspaceId => call<GitStatus>('git_status', { workspaceId }),
  gitHead: (workspaceId, path) => call<string | null>('git_head', { workspaceId, path }),
  exec(req: ExecRequest, onEvent?: (e: ExecEvent) => void): ExecHandle {
    const runId = createId('run');
    let output = '';
    let exited: Extract<ExecEvent, { type: 'exited' }> | null = null;
    const channel = new Channel<ExecEvent>();
    channel.onmessage = e => {
      if (e.type === 'stdout' || e.type === 'stderr') {
        output += e.data;
        if (output.length > MAX_KEPT_OUTPUT) output = output.slice(-MAX_KEPT_OUTPUT);
      }
      if (e.type === 'exited') exited = e;
      onEvent?.(e);
    };
    const done = call<void>('exec_run', {
      request: { runId, workspaceId: req.workspaceId, program: req.program, args: req.args, cwd: req.cwd ?? '', timeoutMs: req.timeoutMs ?? null },
      onEvent: channel,
    }).then(() => {
      const x = exited as Extract<ExecEvent, { type: 'exited' }> | null;
      return { code: x?.code ?? null, durationMs: x?.durationMs ?? 0, timedOut: x?.timedOut ?? false, cancelled: x?.cancelled ?? false, output };
    });
    return { runId, done, cancel: () => void invoke('exec_cancel', { runId }).catch(() => undefined) };
  },
};

/** Read-only text search inside a granted folder (Rust walks it; symlinks are not followed). */
export const searchWorkspace = (workspaceId: string, query: string, caseSensitive: boolean) =>
  call<SearchResult>('fs_search', { workspaceId, query, caseSensitive });
