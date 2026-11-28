import { describe, expect, it, beforeEach } from 'vitest';
import { NodeSqliteExecutor } from './node-executor';
import { DEFAULT_WORKSPACE_ID, MIGRATIONS, migrate, openDatabase, type Database } from './index';

let exec: NodeSqliteExecutor;
let db: Database;
beforeEach(async () => {
  exec = new NodeSqliteExecutor();
  db = await openDatabase(exec);
});

describe('migration v2 on an existing v1 database', () => {
  it('keeps existing conversations in the default workspace', async () => {
    const fresh = new NodeSqliteExecutor();
    await migrate(fresh, MIGRATIONS.slice(0, 1));
    await fresh.execute(
      "INSERT INTO conversations (id, title, created_at, updated_at) VALUES ('c_old', 'Avant v2', '2026-01-01', '2026-01-01')",
    );
    expect(await migrate(fresh)).toEqual(MIGRATIONS.slice(1).map(m => m.version));
    const v2 = await openDatabase(fresh);
    expect((await v2.conversations.list())[0]).toMatchObject({ id: 'c_old', workspaceId: DEFAULT_WORKSPACE_ID });
  });
});

describe('workspaces and projects', () => {
  it('isolates conversations per workspace and cascades deletion', async () => {
    const ws = await db.workspaces.create({ name: 'Talévya' });
    await db.conversations.create({ title: 'perso' });
    const c = await db.conversations.create({ title: 'pro', workspaceId: ws.id });
    expect((await db.conversations.list(undefined, { workspaceId: ws.id })).map(x => x.title)).toEqual(['pro']);
    expect((await db.conversations.list()).map(x => x.title)).toEqual(['perso']);
    await db.messages.append({ conversationId: c.id, role: 'user', content: 'x' });
    await db.workspaces.delete(ws.id);
    expect(await exec.select('SELECT * FROM messages')).toHaveLength(0);
    await expect(db.workspaces.delete(DEFAULT_WORKSPACE_ID)).rejects.toThrow(/défaut/);
  });

  it('manages projects, repositories and conversation links', async () => {
    const id = await db.projects.create(DEFAULT_WORKSPACE_ID, { name: 'CookCode', description: 'Le projet' });
    await expect(db.projects.create(DEFAULT_WORKSPACE_ID, { name: 'CookCode' })).rejects.toThrow();
    await db.projects.setRepository(id, 'darkerorr/Cookcode', true);
    await db.projects.setRepository(id, 'darkerorr/Cookcode', true);
    await expect(db.projects.setRepository(id, 'not a repo', true)).rejects.toThrow();
    const conv = await db.conversations.create({ projectId: id });
    expect((await db.conversations.list(undefined, { projectId: id })).map(c => c.id)).toEqual([conv.id]);
    const [p] = await db.projects.list(DEFAULT_WORKSPACE_ID);
    expect(p).toMatchObject({ name: 'CookCode', repositories: ['darkerorr/Cookcode'], status: 'active' });
    await db.projects.delete(id);
    expect((await db.conversations.get(conv.id))!.projectId).toBeUndefined();
  });
});

describe('github accounts', () => {
  it('stores a reference, never the token, and favorites cascade', async () => {
    const cols = await exec.select<{ name: string }>("SELECT name FROM pragma_table_info('github_accounts')");
    expect(cols.map(c => c.name)).not.toContain('token');
    await db.github.upsert({
      id: 'gh_1', githubUserId: 1, login: 'octo', apiBaseUrl: 'https://api.github.com', secretRef: 'provider:github',
      tokenKind: 'fine-grained', scopes: [], connectedAt: 'a', lastVerifiedAt: 'a',
    });
    await db.github.setFavorite('gh_1', 'octo/repo', true);
    expect(await db.github.favorites('gh_1')).toEqual(['octo/repo']);
    await db.github.delete('gh_1');
    expect(await exec.select('SELECT * FROM repository_favorites')).toHaveLength(0);
    await expect(
      db.github.upsert({ id: 'gh_2', githubUserId: 2, login: 'x', apiBaseUrl: 'http://insecure', secretRef: 's', tokenKind: 'personal', scopes: [], connectedAt: 'a', lastVerifiedAt: 'a' }),
    ).rejects.toThrow();
  });
});

describe('activity and usage', () => {
  it('journals events and summarizes only real token counts', async () => {
    await db.activity.record({ source: 'github', kind: 'account.connected', title: 'GitHub connecté' });
    expect((await db.activity.list({ source: 'github' }))[0]).toMatchObject({ kind: 'account.connected' });

    await db.usage.record({ providerName: 'OpenAI', modelId: 'm', kind: 'chat', status: 'success', latencyMs: 1000, inputTokens: 10, outputTokens: 5 });
    await db.usage.record({ providerName: 'Mistral', modelId: 'm', kind: 'chat', status: 'success', latencyMs: 3000 });
    await db.usage.record({ providerName: 'Groq', modelId: 'm', kind: 'compare', status: 'error', errorKind: 'rate_limit', latencyMs: 100 });
    expect(await db.usage.summary()).toEqual({ requests: 3, errors: 1, requestsWithTokens: 1, inputTokens: 10, outputTokens: 5, avgLatencyMs: 2000 });
    const byProvider = await db.usage.byProvider();
    expect(byProvider).toHaveLength(3);
    expect(byProvider.find(p => p.providerName === 'Groq')).toMatchObject({ requests: 1, errors: 1 });
    expect(byProvider.find(p => p.providerName === 'OpenAI')!.avgLatencyMs).toBe(1000);
    expect(await db.usage.byProvider('2999-01-01T00:00:00Z')).toEqual([]);
    const models = await db.usage.byModel();
    expect(models.find(m => m.providerName === 'OpenAI')).toMatchObject({ modelId: 'm', requests: 1, requestsWithTokens: 1, inputTokens: 10, outputTokens: 5 });
    expect(models.find(m => m.providerName === 'Mistral')).toMatchObject({ requestsWithTokens: 0, inputTokens: 0 });
    const days = await db.usage.byDay(7);
    expect(days).toHaveLength(7);
    expect(days.at(-1)!.requests).toBe(3);
    expect(days.slice(0, -1).every(d => d.requests === 0)).toBe(true);
  });
});

describe('concurrent startup', () => {
  // Regression: React StrictMode ran the boot effect twice and both runs migrated in parallel.
  it('applies each migration once when migrate() is called concurrently', async () => {
    const fresh = new NodeSqliteExecutor();
    const results = await Promise.all([migrate(fresh), migrate(fresh), migrate(fresh)]);
    expect(results.flat().sort()).toEqual(MIGRATIONS.map(m => m.version));
    const rows = await fresh.select<{ version: number }>('SELECT version FROM schema_migrations');
    expect(rows).toHaveLength(MIGRATIONS.length);
  });
});
