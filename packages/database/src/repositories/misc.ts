import type { SqlExecutor } from '../executor';
import { optStr, parseJson, toJson } from '../json';

export interface FavoriteKey {
  providerId: string;
  modelId: string;
}

export class FavoriteRepository {
  constructor(private readonly db: SqlExecutor) {}

  async list(): Promise<FavoriteKey[]> {
    const rows = await this.db.select<{ provider_id: string; model_id: string }>('SELECT provider_id, model_id FROM favorites ORDER BY created_at');
    return rows.map(r => ({ providerId: r.provider_id, modelId: r.model_id }));
  }

  async set(key: FavoriteKey, favorite: boolean): Promise<void> {
    if (favorite) {
      await this.db.execute('INSERT OR IGNORE INTO favorites (provider_id, model_id, created_at) VALUES (?, ?, ?)', [
        key.providerId, key.modelId, new Date().toISOString(),
      ]);
    } else {
      await this.db.execute('DELETE FROM favorites WHERE provider_id = ? AND model_id = ?', [key.providerId, key.modelId]);
    }
  }
}

export type SyncTrigger = 'setup' | 'manual' | 'auto';

export interface SyncRecord {
  id: number;
  providerId: string;
  trigger: SyncTrigger;
  status: 'success' | 'failed';
  startedAt: string;
  finishedAt: string;
  modelCount: number;
  addedCount: number;
  removedCount: number;
  errorKind?: string;
  errorMessage?: string;
}

export class SyncHistoryRepository {
  constructor(private readonly db: SqlExecutor) {}

  async record(r: Omit<SyncRecord, 'id'>): Promise<number> {
    const res = await this.db.execute(
      `INSERT INTO sync_history (provider_id, trigger, status, started_at, finished_at, model_count, added_count, removed_count, error_kind, error_message)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [r.providerId, r.trigger, r.status, r.startedAt, r.finishedAt, r.modelCount, r.addedCount, r.removedCount, r.errorKind ?? null, r.errorMessage ?? null],
    );
    // keep the last 50 entries per provider
    await this.db.execute(
      `DELETE FROM sync_history WHERE provider_id = ? AND id NOT IN (
         SELECT id FROM sync_history WHERE provider_id = ? ORDER BY started_at DESC, id DESC LIMIT 50)`,
      [r.providerId, r.providerId],
    );
    return res.lastInsertId;
  }

  async list(providerId?: string, limit = 20): Promise<SyncRecord[]> {
    const rows = await this.db.select<Record<string, unknown>>(
      providerId
        ? 'SELECT * FROM sync_history WHERE provider_id = ? ORDER BY started_at DESC, id DESC LIMIT ?'
        : 'SELECT * FROM sync_history ORDER BY started_at DESC, id DESC LIMIT ?',
      providerId ? [providerId, limit] : [limit],
    );
    return rows.map(r => {
      const errorKind = optStr(r.error_kind);
      const errorMessage = optStr(r.error_message);
      return {
        id: Number(r.id),
        providerId: String(r.provider_id),
        trigger: r.trigger as SyncTrigger,
        status: r.status as SyncRecord['status'],
        startedAt: String(r.started_at),
        finishedAt: String(r.finished_at),
        modelCount: Number(r.model_count),
        addedCount: Number(r.added_count),
        removedCount: Number(r.removed_count),
        ...(errorKind && { errorKind }),
        ...(errorMessage && { errorMessage }),
      };
    });
  }

  async lastSuccess(providerId: string): Promise<string | undefined> {
    const [row] = await this.db.select<{ finished_at: string }>(
      "SELECT finished_at FROM sync_history WHERE provider_id = ? AND status = 'success' ORDER BY finished_at DESC LIMIT 1",
      [providerId],
    );
    return row?.finished_at;
  }
}

export class SettingsRepository {
  constructor(private readonly db: SqlExecutor) {}

  async get<T>(key: string, fallback: T): Promise<T> {
    const [row] = await this.db.select<{ value: string }>('SELECT value FROM user_settings WHERE key = ?', [key]);
    return row ? parseJson<T>(row.value, fallback) : fallback;
  }

  async set(key: string, value: unknown): Promise<void> {
    await this.db.execute(
      `INSERT INTO user_settings (key, value, updated_at) VALUES (?, ?, ?)
       ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
      [key, toJson(value), new Date().toISOString()],
    );
  }

  async delete(key: string): Promise<void> {
    await this.db.execute('DELETE FROM user_settings WHERE key = ?', [key]);
  }
}

export interface StoredTheme {
  id: string;
  name: string;
  baseThemeId: string;
  overrides: Record<string, string>;
  createdAt: string;
  updatedAt: string;
}

export class ThemeRepository {
  constructor(private readonly db: SqlExecutor) {}

  async list(): Promise<StoredTheme[]> {
    const rows = await this.db.select<Record<string, unknown>>('SELECT * FROM themes ORDER BY name COLLATE NOCASE');
    return rows.map(r => ({
      id: String(r.id),
      name: String(r.name),
      baseThemeId: String(r.base_theme_id),
      overrides: parseJson(r.overrides, {}),
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    }));
  }

  async save(t: StoredTheme): Promise<void> {
    await this.db.execute(
      `INSERT INTO themes (id, name, base_theme_id, overrides, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT (id) DO UPDATE SET name = excluded.name, base_theme_id = excluded.base_theme_id,
         overrides = excluded.overrides, updated_at = excluded.updated_at`,
      [t.id, t.name, t.baseThemeId, toJson(t.overrides), t.createdAt, t.updatedAt],
    );
  }

  async delete(id: string): Promise<void> {
    await this.db.execute('DELETE FROM themes WHERE id = ?', [id]);
  }
}
