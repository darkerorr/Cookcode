import { Channel, invoke, isTauri } from '@tauri-apps/api/core';
import { createId, ProviderError, type AuthScheme, type ProviderErrorKind } from '@cookcode/shared';
import type { Transport, TransportRequest, TransportResponse } from '@cookcode/providers';
import type { ExecuteResult, SqlExecutor, SqlStatement, SqlValue } from '@cookcode/database';
import { DatabaseError } from '@cookcode/database';

export const inDesktopRuntime = (): boolean => isTauri();

interface NativeError {
  kind: string;
  message: string;
}

const isNativeError = (e: unknown): e is NativeError =>
  typeof e === 'object' && e !== null && 'kind' in e && 'message' in e;

function toProviderError(e: unknown): ProviderError {
  if (e instanceof ProviderError) return e;
  if (isNativeError(e)) return new ProviderError({ kind: e.kind as ProviderErrorKind, message: e.message });
  return new ProviderError({ kind: 'unknown', message: String(e) });
}

/** SqlExecutor backed by the native rusqlite bridge. */
export const nativeExecutor: SqlExecutor = {
  async execute(sql: string, params: SqlValue[] = []): Promise<ExecuteResult> {
    try {
      return await invoke<ExecuteResult>('db_execute', { sql, params });
    } catch (e) {
      throw new DatabaseError(isNativeError(e) ? e.message : String(e));
    }
  },
  async select<T>(sql: string, params: SqlValue[] = []): Promise<T[]> {
    try {
      return await invoke<T[]>('db_select', { sql, params });
    } catch (e) {
      throw new DatabaseError(isNativeError(e) ? e.message : String(e));
    }
  },
  async batch(statements: SqlStatement[]): Promise<void> {
    try {
      await invoke('db_batch', { statements: statements.map(s => ({ sql: s.sql, params: s.params ?? [] })) });
    } catch (e) {
      throw new DatabaseError(isNativeError(e) ? e.message : String(e));
    }
  },
  async script(sql: string): Promise<void> {
    try {
      await invoke('db_script', { sql });
    } catch (e) {
      throw new DatabaseError(isNativeError(e) ? e.message : String(e));
    }
  },
};

type HttpEvent =
  | { type: 'start'; status: number; headers: Record<string, string> }
  | { type: 'chunk'; data: string }
  | { type: 'end' };

/**
 * Transport over the native `http_request` command. The API key is injected
 * by Rust from the OS keychain; this code never sees it.
 */
export const nativeTransport: Transport = {
  request(req: TransportRequest): Promise<TransportResponse> {
    const requestId = createId('req');
    const queue: string[] = [];
    let done = false;
    let failure: ProviderError | undefined;
    let wake: (() => void) | undefined;
    const notify = () => {
      wake?.();
      wake = undefined;
    };

    return new Promise<TransportResponse>((resolve, reject) => {
      let started = false;
      const channel = new Channel<HttpEvent>();
      channel.onmessage = ev => {
        if (ev.type === 'start') {
          started = true;
          resolve({ status: ev.status, headers: ev.headers, body: iterate() });
        } else if (ev.type === 'chunk') {
          queue.push(ev.data);
          notify();
        } else if (ev.type === 'end') {
          done = true;
          notify();
        }
      };

      async function* iterate(): AsyncGenerator<string> {
        while (true) {
          if (queue.length) {
            yield queue.shift()!;
            continue;
          }
          if (failure) throw failure;
          if (done) return;
          await new Promise<void>(r => (wake = r));
        }
      }

      const onAbort = () => void invoke('http_cancel', { requestId }).catch(() => undefined);
      if (req.signal?.aborted) {
        reject(new ProviderError({ kind: 'cancelled', message: 'Requête annulée.' }));
        return;
      }
      req.signal?.addEventListener('abort', onAbort, { once: true });

      invoke('http_request', {
        request: {
          requestId,
          providerId: req.providerId,
          method: req.method,
          url: req.url,
          headers: req.headers ?? {},
          body: req.body ?? null,
          timeoutMs: req.timeoutMs ?? null,
        },
        onEvent: channel,
      })
        .then(() => {
          done = true;
          notify();
        })
        .catch(e => {
          const err = toProviderError(e);
          if (!started) reject(err);
          else {
            failure = err;
            notify();
          }
        })
        .finally(() => req.signal?.removeEventListener('abort', onAbort));
    });
  },
};

export interface BindingStatus {
  bound: boolean;
  baseUrl: string | null;
  authScheme: AuthScheme | null;
  hasSecret: boolean;
}

/** Credential bindings managed by the native layer (keys go to the OS keychain). */
export const secureStore = {
  async bind(providerId: string, baseUrl: string, authScheme: AuthScheme, apiKey?: string): Promise<BindingStatus> {
    try {
      return await invoke<BindingStatus>('provider_bind', { providerId, baseUrl, authScheme, apiKey: apiKey?.trim() || null });
    } catch (e) {
      throw toProviderError(e);
    }
  },
  async unbind(providerId: string): Promise<void> {
    try {
      await invoke('provider_unbind', { providerId });
    } catch (e) {
      throw toProviderError(e);
    }
  },
  status(providerId: string): Promise<BindingStatus> {
    return invoke<BindingStatus>('provider_binding_status', { providerId });
  },
};

export interface AppInfo {
  version: string;
  dataDir: string | null;
  platform: string;
}

export const getAppInfo = () => invoke<AppInfo>('app_info');

export async function openExternal(url: string): Promise<void> {
  if (!/^https:\/\//.test(url)) return;
  const { openUrl } = await import('@tauri-apps/plugin-opener');
  await openUrl(url);
}

/** Native "Save as" for a user-initiated export. Resolves to the saved path, or null if cancelled. */
export const saveExport = (fileName: string, format: 'markdown' | 'json', content: string) =>
  invoke<string | null>('export_save', { fileName, format, content });
