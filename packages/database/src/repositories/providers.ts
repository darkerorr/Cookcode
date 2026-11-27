import type { ProviderConfig } from '@cookcode/shared';
import type { SqlExecutor } from '../executor';
import { bool, parseJson, toJson } from '../json';

export interface StoredProvider extends ProviderConfig {
  /** Keychain entry name. The secret itself is never in the database. */
  secretRef: string | null;
  autoSync: boolean;
  sortOrder: number;
}

type Row = Record<string, unknown>;

function fromRow(r: Row): StoredProvider {
  const options = parseJson<ProviderConfig['options']>(r.options, {});
  return {
    id: String(r.id),
    name: String(r.name),
    presetId: typeof r.preset_id === 'string' ? r.preset_id : null,
    protocol: r.protocol as ProviderConfig['protocol'],
    baseUrl: String(r.base_url),
    authScheme: r.auth_scheme as ProviderConfig['authScheme'],
    extraHeaders: parseJson(r.extra_headers, {}),
    discovery: parseJson(r.discovery, { mode: 'auto' as const }),
    identity: parseJson(r.identity, { monogram: '??', color: '#888888' }),
    ...(options && Object.keys(options).length > 0 && { options }),
    enabled: bool(r.enabled),
    secretRef: typeof r.secret_ref === 'string' ? r.secret_ref : null,
    autoSync: bool(r.auto_sync),
    sortOrder: Number(r.sort_order ?? 0),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

export class ProviderRepository {
  constructor(private readonly db: SqlExecutor) {}

  async list(): Promise<StoredProvider[]> {
    const rows = await this.db.select<Row>('SELECT * FROM providers ORDER BY sort_order, name COLLATE NOCASE');
    return rows.map(fromRow);
  }

  async get(id: string): Promise<StoredProvider | undefined> {
    const [row] = await this.db.select<Row>('SELECT * FROM providers WHERE id = ?', [id]);
    return row ? fromRow(row) : undefined;
  }

  async insert(p: ProviderConfig, extra: { secretRef?: string | null; autoSync?: boolean } = {}): Promise<void> {
    const [{ next } = { next: 0 }] = await this.db.select<{ next: number }>(
      'SELECT COALESCE(MAX(sort_order) + 1, 0) AS next FROM providers',
    );
    await this.db.execute(
      `INSERT INTO providers (id, name, preset_id, protocol, base_url, auth_scheme, extra_headers, discovery, identity, options,
         secret_ref, enabled, sort_order, auto_sync, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        p.id, p.name, p.presetId, p.protocol, p.baseUrl, p.authScheme, toJson(p.extraHeaders), toJson(p.discovery),
        toJson(p.identity), toJson(p.options ?? {}), extra.secretRef ?? null, p.enabled ? 1 : 0, Number(next),
        extra.autoSync === false ? 0 : 1, p.createdAt, p.updatedAt,
      ],
    );
  }

  async update(p: StoredProvider): Promise<void> {
    await this.db.execute(
      `UPDATE providers SET name = ?, protocol = ?, base_url = ?, auth_scheme = ?, extra_headers = ?, discovery = ?,
         identity = ?, options = ?, secret_ref = ?, enabled = ?, sort_order = ?, auto_sync = ?, updated_at = ?
       WHERE id = ?`,
      [
        p.name, p.protocol, p.baseUrl, p.authScheme, toJson(p.extraHeaders), toJson(p.discovery), toJson(p.identity),
        toJson(p.options ?? {}), p.secretRef, p.enabled ? 1 : 0, p.sortOrder, p.autoSync ? 1 : 0, new Date().toISOString(), p.id,
      ],
    );
  }

  /** Cascades to models, favorites, metadata and sync history. Messages keep their snapshot. */
  async delete(id: string): Promise<void> {
    await this.db.execute('DELETE FROM providers WHERE id = ?', [id]);
  }
}
