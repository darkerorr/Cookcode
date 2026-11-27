import type { ModelAvailability, ModelInfo } from '@cookcode/shared';
import type { SqlExecutor, SqlStatement } from '../executor';
import { optNum, optStr, parseJson, toJson } from '../json';

export interface StoredModel extends ModelInfo {
  firstSeenAt: string;
  lastSeenAt: string;
  /** Set when the last successful sync no longer listed this model. */
  missingSince?: string;
}

export interface SyncDiff {
  total: number;
  added: number;
  removed: number;
}

type Row = Record<string, unknown>;

function fromRow(r: Row): StoredModel {
  const pricing = parseJson<ModelInfo['pricing'] | null>(r.pricing, null);
  const description = optStr(r.description);
  const ownedBy = optStr(r.owned_by);
  const contextWindow = optNum(r.context_window);
  const maxOutputTokens = optNum(r.max_output_tokens);
  const releasedAt = optStr(r.released_at);
  const missingSince = optStr(r.missing_since);
  return {
    providerId: String(r.provider_id),
    modelId: String(r.model_id),
    displayName: String(r.display_name),
    inputModalities: parseJson(r.input_modalities, []),
    outputModalities: parseJson(r.output_modalities, []),
    capabilities: parseJson(r.capabilities, { streaming: 'unknown', tools: 'unknown', jsonMode: 'unknown', vision: 'unknown', reasoning: 'unknown' }),
    availability: r.availability as ModelAvailability,
    source: r.source as ModelInfo['source'],
    firstSeenAt: String(r.first_seen_at),
    lastSeenAt: String(r.last_seen_at),
    ...(description && { description }),
    ...(ownedBy && { ownedBy }),
    ...(contextWindow && { contextWindow }),
    ...(maxOutputTokens && { maxOutputTokens }),
    ...(pricing && { pricing }),
    ...(releasedAt && { releasedAt }),
    ...(missingSince && { missingSince }),
  };
}

const UPSERT = `INSERT INTO models (provider_id, model_id, display_name, description, owned_by, context_window, max_output_tokens,
    input_modalities, output_modalities, capabilities, pricing, availability, source, released_at, first_seen_at, last_seen_at, missing_since)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)
  ON CONFLICT (provider_id, model_id) DO UPDATE SET
    display_name = excluded.display_name, description = excluded.description, owned_by = excluded.owned_by,
    context_window = excluded.context_window, max_output_tokens = excluded.max_output_tokens,
    input_modalities = excluded.input_modalities, output_modalities = excluded.output_modalities,
    capabilities = excluded.capabilities, pricing = excluded.pricing,
    -- a model proven to work stays 'verified' while the provider keeps listing it
    availability = CASE WHEN models.availability = 'verified' AND excluded.availability = 'listed' THEN 'verified' ELSE excluded.availability END,
    source = excluded.source, released_at = excluded.released_at, last_seen_at = excluded.last_seen_at, missing_since = NULL`;

function upsertStatement(m: ModelInfo, at: string): SqlStatement {
  return {
    sql: UPSERT,
    params: [
      m.providerId, m.modelId, m.displayName, m.description ?? null, m.ownedBy ?? null, m.contextWindow ?? null,
      m.maxOutputTokens ?? null, toJson(m.inputModalities), toJson(m.outputModalities), toJson(m.capabilities),
      m.pricing ? toJson(m.pricing) : null, m.availability, m.source, m.releasedAt ?? null, at, at,
    ],
  };
}

export class ModelRepository {
  constructor(private readonly db: SqlExecutor) {}

  async listAll(): Promise<StoredModel[]> {
    const rows = await this.db.select<Row>('SELECT * FROM models ORDER BY display_name COLLATE NOCASE');
    return rows.map(fromRow);
  }

  async listByProvider(providerId: string): Promise<StoredModel[]> {
    const rows = await this.db.select<Row>('SELECT * FROM models WHERE provider_id = ? ORDER BY display_name COLLATE NOCASE', [providerId]);
    return rows.map(fromRow);
  }

  /**
   * Applies the result of a successful discovery atomically. Models that
   * disappeared are flagged `missing_since` rather than deleted, so favorites
   * and history keep pointing at something meaningful.
   */
  async applySync(providerId: string, discovered: ModelInfo[], at = new Date().toISOString()): Promise<SyncDiff> {
    const existing = await this.db.select<{ model_id: string; missing_since: string | null }>(
      "SELECT model_id, missing_since FROM models WHERE provider_id = ? AND source = 'provider-api'",
      [providerId],
    );
    const before = new Map(existing.map(r => [r.model_id, r.missing_since]));
    const seen = new Set(discovered.map(m => m.modelId));
    const statements: SqlStatement[] = discovered.map(m => upsertStatement({ ...m, providerId }, at));
    let removed = 0;
    for (const [id, missing] of before) {
      if (!seen.has(id) && missing === null) {
        removed++;
        statements.push({ sql: 'UPDATE models SET missing_since = ? WHERE provider_id = ? AND model_id = ?', params: [at, providerId, id] });
      }
    }
    const added = discovered.filter(m => !before.has(m.modelId) || before.get(m.modelId) !== null).length;
    if (statements.length) await this.db.batch(statements);
    return { total: discovered.length, added, removed };
  }

  /** Adds a model typed in by the user (providers without a listing endpoint). */
  async addManual(m: ModelInfo): Promise<void> {
    await this.db.batch([upsertStatement({ ...m, source: 'user' }, new Date().toISOString())]);
  }

  async setAvailability(providerId: string, modelId: string, availability: ModelAvailability): Promise<void> {
    await this.db.execute('UPDATE models SET availability = ? WHERE provider_id = ? AND model_id = ?', [availability, providerId, modelId]);
  }

  async remove(providerId: string, modelId: string): Promise<void> {
    await this.db.execute('DELETE FROM models WHERE provider_id = ? AND model_id = ?', [providerId, modelId]);
  }
}
