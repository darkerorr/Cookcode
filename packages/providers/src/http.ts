import { ProviderError, isObject, safeJsonParse, str, type ProviderErrorKind } from '@cookcode/shared';
import { readAll, type Transport, type TransportRequest, type TransportResponse } from './transport';

/** Extracts the provider's own error message from the usual JSON envelopes. */
export function extractProviderMessage(body: string): string | undefined {
  const json = safeJsonParse(body);
  if (!isObject(json)) return body.trim().slice(0, 500) || undefined;
  const err = json.error;
  if (isObject(err)) return str(err.message) ?? str(err.type);
  return str(err) ?? str(json.message) ?? str(json.detail) ?? str(json.msg);
}

export function statusToKind(status: number, message = ''): ProviderErrorKind {
  const m = message.toLowerCase();
  if (status === 401) return 'auth';
  if (status === 403) return 'permission';
  if (status === 402) return 'quota';
  if (status === 404) return 'not_found';
  if (status === 408) return 'timeout';
  if (status === 413) return 'context_length';
  if (status === 429) return m.includes('quota') || m.includes('credit') || m.includes('billing') ? 'quota' : 'rate_limit';
  if (status >= 500) return 'server';
  if (status >= 400) {
    if (m.includes('context') && (m.includes('length') || m.includes('window') || m.includes('too long'))) return 'context_length';
    if (m.includes('maximum context') || m.includes('too many tokens')) return 'context_length';
    if (m.includes('safety') || m.includes('content filter') || m.includes('content_filter')) return 'content_filter';
    return 'bad_request';
  }
  return 'unknown';
}

export function parseRetryAfter(headers: Record<string, string>): number | undefined {
  const raw = headers['retry-after'] ?? headers['Retry-After'];
  if (!raw) return undefined;
  const seconds = Number(raw);
  if (Number.isFinite(seconds)) return Math.max(0, seconds * 1000);
  const date = Date.parse(raw);
  return Number.isNaN(date) ? undefined : Math.max(0, date - Date.now());
}

export async function errorFromResponse(res: TransportResponse): Promise<ProviderError> {
  let body = '';
  try {
    body = await readAll(res.body, 64 * 1024);
  } catch {
    /* body unreadable or too large: status code is enough */
  }
  const providerMessage = extractProviderMessage(body);
  const kind = statusToKind(res.status, providerMessage);
  const retryAfterMs = parseRetryAfter(res.headers);
  return new ProviderError({
    kind,
    status: res.status,
    message: providerMessage ? `HTTP ${res.status} — ${providerMessage}` : `HTTP ${res.status}`,
    ...(providerMessage !== undefined && { providerMessage }),
    ...(retryAfterMs !== undefined && { retryAfterMs }),
  });
}

/** Maps transport-level failures (thrown, not HTTP statuses) to ProviderError. */
export function normalizeUnknownError(err: unknown): ProviderError {
  if (err instanceof ProviderError) return err;
  if (err instanceof RangeError && err.message === 'response-too-large') {
    return new ProviderError({ kind: 'invalid_response', message: 'Réponse trop volumineuse.', cause: err });
  }
  const name = isObject(err) ? str(err.name) : undefined;
  const message = err instanceof Error ? err.message : isObject(err) ? (str(err.message) ?? String(err)) : String(err);
  const kindHint = isObject(err) ? str(err.kind) : undefined;
  if (name === 'AbortError' || kindHint === 'cancelled') {
    return new ProviderError({ kind: 'cancelled', message: 'Requête annulée.', cause: err });
  }
  if (kindHint === 'timeout' || /timed? ?out/i.test(message)) {
    return new ProviderError({ kind: 'timeout', message, cause: err });
  }
  if (kindHint === 'config' || kindHint === 'auth' || kindHint === 'network' || kindHint === 'invalid_response') {
    return new ProviderError({ kind: kindHint, message, cause: err });
  }
  return new ProviderError({ kind: 'network', message: message || 'Erreur réseau.', cause: err });
}

/** Sends a request and returns the response only when it is 2xx. */
export async function send(transport: Transport, req: TransportRequest): Promise<TransportResponse> {
  let res: TransportResponse;
  try {
    res = await transport.request(req);
  } catch (err) {
    throw normalizeUnknownError(err);
  }
  if (res.status < 200 || res.status >= 300) throw await errorFromResponse(res);
  return res;
}

/** Sends a request and parses a JSON body, with size limit and validation. */
export async function sendJson(transport: Transport, req: TransportRequest): Promise<unknown> {
  const res = await send(transport, req);
  let text: string;
  try {
    text = await readAll(res.body);
  } catch (err) {
    throw normalizeUnknownError(err);
  }
  const json = safeJsonParse(text);
  if (json === undefined) {
    throw new ProviderError({ kind: 'invalid_response', message: 'Le fournisseur a renvoyé un contenu qui n’est pas du JSON.' });
  }
  return json;
}
