import type { ChatRequest, ChatResult, StreamEvent, TokenUsage, FinishReason } from '@cookcode/shared';
import { ProviderError } from '@cookcode/shared';
import type { AdapterContext, ConnectionTestResult, ProviderAdapter } from './adapter';
import { normalizeUnknownError } from './http';

/** Collects a stream into a single result (used by sendMessage implementations). */
export async function collectStream(events: AsyncIterable<StreamEvent>): Promise<ChatResult> {
  let text = '';
  let reasoning = '';
  let usage: TokenUsage | undefined;
  let finishReason: FinishReason = 'unknown';
  for await (const ev of events) {
    if (ev.type === 'text') text += ev.text;
    else if (ev.type === 'reasoning') reasoning += ev.text;
    else if (ev.type === 'usage') usage = { ...usage, ...ev.usage };
    else if (ev.type === 'done') finishReason = ev.finishReason;
  }
  return { text, finishReason, ...(reasoning && { reasoning }), ...(usage && { usage }) };
}

/** Default connection test: list models and report what happened. */
export async function testViaListing(adapter: ProviderAdapter, ctx: AdapterContext): Promise<ConnectionTestResult> {
  const started = Date.now();
  if (ctx.provider.discovery.mode === 'manual') {
    return {
      ok: true,
      latencyMs: 0,
      detail:
        'Ce fournisseur ne propose pas de liste de modèles : la connexion sera vérifiée lors du premier message envoyé.',
    };
  }
  try {
    const models = await adapter.listModels(ctx);
    return {
      ok: true,
      latencyMs: Date.now() - started,
      modelCount: models.length,
      detail: `Connexion réussie : ${models.length} modèle(s) listé(s) par le fournisseur.`,
    };
  } catch (err) {
    const error = normalizeUnknownError(err);
    return { ok: false, latencyMs: Date.now() - started, error, detail: error.message };
  }
}

export function assertMessages(req: ChatRequest): void {
  if (!req.model.trim()) throw new ProviderError({ kind: 'config', message: 'Aucun modèle sélectionné.' });
  if (req.messages.length === 0) throw new ProviderError({ kind: 'config', message: 'Aucun message à envoyer.' });
}

/** Wraps an async generator so every thrown error is normalized. */
export async function* guardStream(
  source: AsyncIterable<StreamEvent>,
  signal: AbortSignal | undefined,
): AsyncGenerator<StreamEvent> {
  try {
    for await (const ev of source) {
      if (signal?.aborted) throw new ProviderError({ kind: 'cancelled', message: 'Requête annulée.' });
      yield ev;
    }
  } catch (err) {
    if (signal?.aborted) throw new ProviderError({ kind: 'cancelled', message: 'Requête annulée.', cause: err });
    throw normalizeUnknownError(err);
  }
}

export const STREAM_IDLE_TIMEOUT_MS = 90_000;
export const LIST_TIMEOUT_MS = 30_000;
