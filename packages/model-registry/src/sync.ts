import { ProviderError, type ModelInfo, type ProviderConfig } from '@cookcode/shared';
import { getAdapter, normalizeUnknownError, type Transport } from '@cookcode/providers';
import type { Database, SyncDiff, SyncTrigger } from '@cookcode/database';

export type SyncOutcome =
  | { ok: true; diff: SyncDiff; durationMs: number }
  | { ok: false; error: ProviderError; durationMs: number };

/**
 * Discovers a provider's models and persists the outcome.
 * A failed sync never touches existing models: the catalog keeps the last
 * known state and the failure is recorded in the sync history.
 */
export async function syncProviderModels(
  db: Database,
  transport: Transport,
  provider: ProviderConfig,
  trigger: SyncTrigger,
): Promise<SyncOutcome> {
  const started = new Date();
  const startedAt = started.toISOString();
  try {
    if (provider.discovery.mode === 'manual') {
      throw new ProviderError({ kind: 'unsupported', message: "Ce fournisseur n'expose pas de liste de modèles : ajoutez-les manuellement." });
    }
    const adapter = getAdapter(provider.protocol);
    const discovered = await adapter.listModels({ provider, transport });
    const models: ModelInfo[] = discovered.map(m => ({ ...m, providerId: provider.id }));
    const diff = await db.models.applySync(provider.id, models);
    const finishedAt = new Date().toISOString();
    await db.syncHistory.record({
      providerId: provider.id, trigger, status: 'success', startedAt, finishedAt,
      modelCount: diff.total, addedCount: diff.added, removedCount: diff.removed,
    });
    return { ok: true, diff, durationMs: Date.now() - started.getTime() };
  } catch (err) {
    const error = normalizeUnknownError(err);
    await db.syncHistory.record({
      providerId: provider.id, trigger, status: 'failed', startedAt, finishedAt: new Date().toISOString(),
      modelCount: 0, addedCount: 0, removedCount: 0, errorKind: error.kind, errorMessage: error.message,
    });
    return { ok: false, error, durationMs: Date.now() - started.getTime() };
  }
}

/** True when an automatic sync is due (default: older than 24 h or never synced). */
export function isSyncDue(lastSuccess: string | undefined, now = Date.now(), maxAgeMs = 24 * 3600 * 1000): boolean {
  if (!lastSuccess) return true;
  const t = Date.parse(lastSuccess);
  return Number.isNaN(t) || now - t > maxAgeMs;
}
