import { describe, expect, it, beforeEach } from 'vitest';
import type { ModelInfo, ProviderConfig } from '@cookcode/shared';
import { NodeSqliteExecutor } from './node-executor';
import { migrate, openDatabase, MIGRATIONS, SCHEMA_VERSION, type Database } from './index';

const provider = (id = 'prv_1'): ProviderConfig => ({
  id,
  name: 'Test',
  presetId: 'openai',
  protocol: 'openai-compatible',
  baseUrl: 'https://api.example.com/v1',
  authScheme: 'bearer',
  extraHeaders: {},
  discovery: { mode: 'auto' },
  identity: { monogram: 'Te', color: '#000000' },
  enabled: true,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
});

const model = (modelId: string, extra: Partial<ModelInfo> = {}): ModelInfo => ({
  providerId: 'prv_1',
  modelId,
  displayName: modelId.toUpperCase(),
  inputModalities: ['text'],
  outputModalities: ['text'],
  capabilities: { streaming: 'yes', tools: 'unknown', jsonMode: 'unknown', vision: 'no', reasoning: 'unknown' },
  availability: 'listed',
  source: 'provider-api',
  ...extra,
});

let exec: NodeSqliteExecutor;
let db: Database;
beforeEach(async () => {
  exec = new NodeSqliteExecutor();
  db = await openDatabase(exec);
});

describe('migrations', () => {
  it('applies once and is idempotent', async () => {
    expect(await migrate(exec)).toEqual([]);
    const rows = await exec.select<{ version: number }>('SELECT version FROM schema_migrations');
    expect(rows.map(r => r.version)).toEqual(MIGRATIONS.map(m => m.version));
    expect(rows.at(-1)!.version).toBe(SCHEMA_VERSION);
  });
  it('refuses a database from a newer app version', async () => {
    await exec.execute("INSERT INTO schema_migrations VALUES (999, 'future', 'x')");
    await expect(migrate(exec)).rejects.toThrow(/plus récente/);
  });
  it('rolls back a failing migration entirely', async () => {
    const bad = [...MIGRATIONS, { version: SCHEMA_VERSION + 1, name: 'broken', sql: 'CREATE TABLE ok_table (x); SELECT * FROM nope;' }];
    await expect(migrate(exec, bad)).rejects.toThrow();
    const tables = await exec.select("SELECT name FROM sqlite_master WHERE name = 'ok_table'");
    expect(tables).toHaveLength(0);
  });
  it('has no column that could hold an API key', async () => {
    const cols = await exec.select<{ name: string }>("SELECT name FROM pragma_table_info('providers')");
    expect(cols.map(c => c.name)).not.toEqual(expect.arrayContaining(['api_key']));
    expect(cols.map(c => c.name)).toContain('secret_ref');
  });
});

describe('providers', () => {
  it('round-trips and enforces constraints', async () => {
    await db.providers.insert(provider(), { secretRef: 'provider:prv_1' });
    const got = await db.providers.get('prv_1');
    expect(got).toMatchObject({ name: 'Test', secretRef: 'provider:prv_1', autoSync: true, enabled: true });
    await expect(db.providers.insert({ ...provider('prv_2'), protocol: 'bogus' as never })).rejects.toThrow();
    await expect(db.providers.insert({ ...provider('prv_3'), baseUrl: 'ftp://x' })).rejects.toThrow();
  });
});

describe('model sync', () => {
  beforeEach(async () => db.providers.insert(provider()));

  it('computes diffs, flags missing models and keeps verified status', async () => {
    let diff = await db.models.applySync('prv_1', [model('a'), model('b')], '2026-01-01T00:00:00Z');
    expect(diff).toEqual({ total: 2, added: 2, removed: 0 });

    await db.models.setAvailability('prv_1', 'a', 'verified');
    diff = await db.models.applySync('prv_1', [model('a', { contextWindow: 8192 }), model('c')], '2026-01-02T00:00:00Z');
    expect(diff).toEqual({ total: 2, added: 1, removed: 1 });

    const all = await db.models.listByProvider('prv_1');
    const byId = Object.fromEntries(all.map(m => [m.modelId, m]));
    expect(byId.a).toMatchObject({ availability: 'verified', contextWindow: 8192, firstSeenAt: '2026-01-01T00:00:00Z' });
    expect(byId.b!.missingSince).toBe('2026-01-02T00:00:00Z');
    expect(byId.c!.missingSince).toBeUndefined();

    // b comes back: counted as added again, flag cleared
    diff = await db.models.applySync('prv_1', [model('a'), model('b'), model('c')], '2026-01-03T00:00:00Z');
    expect(diff).toEqual({ total: 3, added: 1, removed: 0 });
  });

  it('cascades provider deletion but keeps message snapshots', async () => {
    await db.models.applySync('prv_1', [model('a')]);
    await db.favorites.set({ providerId: 'prv_1', modelId: 'a' }, true);
    const conv = await db.conversations.create({ defaultProviderId: 'prv_1', defaultModelId: 'a' });
    await db.messages.append({ conversationId: conv.id, role: 'assistant', content: 'hi', providerId: 'prv_1', providerName: 'Test', modelId: 'a' });
    await db.providers.delete('prv_1');
    expect(await db.models.listAll()).toHaveLength(0);
    expect(await db.favorites.list()).toHaveLength(0);
    const [msg] = await db.messages.list(conv.id);
    expect(msg).toMatchObject({ providerName: 'Test', modelId: 'a' });
    expect((await db.conversations.get(conv.id))!.defaultProviderId).toBeUndefined();
  });
});

describe('conversations & messages', () => {
  it('appends with sequential seq, updates, truncates, searches', async () => {
    const conv = await db.conversations.create({ title: '  Plan 100% _secret_ ' });
    const m1 = await db.messages.append({ conversationId: conv.id, role: 'user', content: 'Bonjour le monde' });
    const m2 = await db.messages.append({ conversationId: conv.id, role: 'assistant', content: '', status: 'streaming' });
    expect([m1.seq, m2.seq]).toEqual([1, 2]);
    await db.messages.update(m2.id, { content: 'Salut', status: 'complete', usage: { outputTokens: 3 }, finishReason: 'stop' });
    expect((await db.messages.list(conv.id))[1]).toMatchObject({ content: 'Salut', usage: { outputTokens: 3 }, finishReason: 'stop' });

    expect(await db.conversations.list('monde')).toHaveLength(1);
    expect(await db.conversations.list('100%')).toHaveLength(1);
    expect(await db.conversations.list('zzz')).toHaveLength(0);

    await db.messages.truncateFrom(conv.id, 2);
    expect(await db.messages.list(conv.id)).toHaveLength(1);
  });

  it('recovers messages left streaming after a crash', async () => {
    const conv = await db.conversations.create();
    await db.messages.append({ conversationId: conv.id, role: 'assistant', content: 'partial', status: 'streaming' });
    expect(await db.messages.recoverInterrupted()).toBe(1);
    expect((await db.messages.list(conv.id))[0]).toMatchObject({ status: 'error', error: { kind: 'cancelled' } });
  });

  it('deleting a conversation removes its messages', async () => {
    const conv = await db.conversations.create();
    await db.messages.append({ conversationId: conv.id, role: 'user', content: 'x' });
    await db.conversations.delete(conv.id);
    expect(await exec.select('SELECT * FROM messages')).toHaveLength(0);
  });
});

describe('settings, sync history, themes', () => {
  it('stores JSON settings', async () => {
    expect(await db.settings.get('appearance', { theme: 'aurora' })).toEqual({ theme: 'aurora' });
    await db.settings.set('appearance', { theme: 'obsidian', blur: 12 });
    expect(await db.settings.get('appearance', {})).toEqual({ theme: 'obsidian', blur: 12 });
    await db.settings.delete('appearance');
    expect(await db.settings.get('appearance', 'défaut')).toBe('défaut');
  });
  it('records sync history and trims it', async () => {
    await db.providers.insert(provider());
    for (let i = 0; i < 55; i++) {
      const t = new Date(Date.UTC(2026, 0, 1, 0, i)).toISOString();
      await db.syncHistory.record({ providerId: 'prv_1', trigger: 'auto', status: i % 2 ? 'failed' : 'success', startedAt: t, finishedAt: t, modelCount: i, addedCount: 0, removedCount: 0, ...(i % 2 ? { errorKind: 'network', errorMessage: 'down' } : {}) });
    }
    expect(await db.syncHistory.list('prv_1', 100)).toHaveLength(50);
    expect(await db.syncHistory.lastSuccess('prv_1')).toBe(new Date(Date.UTC(2026, 0, 1, 0, 54)).toISOString());
  });
  it('saves custom themes', async () => {
    await db.themes.save({ id: 't1', name: 'Mine', baseThemeId: 'aurora', overrides: { accent: '#ff0000' }, createdAt: 'x', updatedAt: 'x' });
    expect((await db.themes.list())[0]).toMatchObject({ name: 'Mine', overrides: { accent: '#ff0000' } });
  });
});
