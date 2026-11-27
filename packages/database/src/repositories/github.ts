import type { SqlExecutor } from '../executor';
import { optStr } from '../json';

export interface GithubAccount {
  id: string;
  githubUserId: number;
  login: string;
  name?: string;
  avatarUrl?: string;
  htmlUrl?: string;
  apiBaseUrl: string;
  /** Keychain entry name; the token itself is never stored here. */
  secretRef: string;
  tokenKind: 'personal' | 'fine-grained' | 'oauth';
  /** OAuth scopes reported by GitHub (classic tokens only). */
  scopes: string[];
  connectedAt: string;
  lastVerifiedAt: string;
}

type Row = Record<string, unknown>;

const fromRow = (r: Row): GithubAccount => {
  const name = optStr(r.name);
  const avatarUrl = optStr(r.avatar_url);
  const htmlUrl = optStr(r.html_url);
  return {
    id: String(r.id),
    githubUserId: Number(r.github_user_id),
    login: String(r.login),
    apiBaseUrl: String(r.api_base_url),
    secretRef: String(r.secret_ref),
    tokenKind: r.token_kind as GithubAccount['tokenKind'],
    scopes: optStr(r.scopes)?.split(',').map(s => s.trim()).filter(Boolean) ?? [],
    connectedAt: String(r.connected_at),
    lastVerifiedAt: String(r.last_verified_at),
    ...(name && { name }),
    ...(avatarUrl && { avatarUrl }),
    ...(htmlUrl && { htmlUrl }),
  };
};

export class GithubAccountRepository {
  constructor(private readonly db: SqlExecutor) {}

  async list(): Promise<GithubAccount[]> {
    return (await this.db.select<Row>('SELECT * FROM github_accounts ORDER BY connected_at')).map(fromRow);
  }

  async upsert(a: GithubAccount): Promise<void> {
    await this.db.execute(
      `INSERT INTO github_accounts (id, github_user_id, login, name, avatar_url, html_url, api_base_url, secret_ref, token_kind, scopes, connected_at, last_verified_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (id) DO UPDATE SET login = excluded.login, name = excluded.name, avatar_url = excluded.avatar_url,
         html_url = excluded.html_url, token_kind = excluded.token_kind, scopes = excluded.scopes, last_verified_at = excluded.last_verified_at`,
      [
        a.id, a.githubUserId, a.login, a.name ?? null, a.avatarUrl ?? null, a.htmlUrl ?? null, a.apiBaseUrl, a.secretRef,
        a.tokenKind, a.scopes.join(','), a.connectedAt, a.lastVerifiedAt,
      ],
    );
  }

  async delete(id: string): Promise<void> {
    await this.db.execute('DELETE FROM github_accounts WHERE id = ?', [id]);
  }

  async favorites(accountId: string): Promise<string[]> {
    const rows = await this.db.select<{ full_name: string }>('SELECT full_name FROM repository_favorites WHERE account_id = ? ORDER BY created_at', [accountId]);
    return rows.map(r => r.full_name);
  }

  async setFavorite(accountId: string, fullName: string, favorite: boolean): Promise<void> {
    if (favorite) {
      await this.db.execute('INSERT OR IGNORE INTO repository_favorites (account_id, full_name, created_at) VALUES (?, ?, ?)', [
        accountId, fullName, new Date().toISOString(),
      ]);
    } else {
      await this.db.execute('DELETE FROM repository_favorites WHERE account_id = ? AND full_name = ?', [accountId, fullName]);
    }
  }
}
