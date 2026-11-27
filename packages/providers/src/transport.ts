/**
 * Transport abstraction.
 *
 * Adapters describe *what* to send; a Transport decides *how*. In the desktop
 * app the transport is the Rust command layer, which looks up the API key in
 * the OS keychain and injects the auth header itself — so adapters (and the
 * whole webview) never see a secret. Tests use an in-memory transport.
 */

export type HttpMethod = 'GET' | 'POST';

export interface TransportRequest {
  /** Provider whose credential binding must be used. */
  providerId: string;
  method: HttpMethod;
  url: string;
  /** Non-secret headers. Auth headers are rejected by the native layer. */
  headers?: Record<string, string>;
  body?: string;
  /** Whole-request timeout for buffered calls, idle timeout for streams. */
  timeoutMs?: number;
  signal?: AbortSignal;
}

export interface TransportResponse {
  status: number;
  headers: Record<string, string>;
  /** UTF-8 text chunks, already decoded on valid character boundaries. */
  body: AsyncIterable<string>;
}

export interface Transport {
  request(req: TransportRequest): Promise<TransportResponse>;
}

/** Default cap on buffered (non-streamed) response bodies. */
export const MAX_BUFFERED_BYTES = 16 * 1024 * 1024;

export async function readAll(body: AsyncIterable<string>, maxChars = MAX_BUFFERED_BYTES): Promise<string> {
  let out = '';
  for await (const chunk of body) {
    out += chunk;
    if (out.length > maxChars) throw new RangeError('response-too-large');
  }
  return out;
}
