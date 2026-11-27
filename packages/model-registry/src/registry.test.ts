import { describe, expect, it } from 'vitest';
import { MockTransport, getPreset, providerFromPreset } from '@cookcode/providers';
import { openDatabase } from '@cookcode/database';
import { NodeSqliteExecutor } from '../../database/src/node-executor';
import { UNKNOWN_CAPABILITIES } from '@cookcode/shared';
import { detectFamily, formatPrice, formatTokens, isSyncDue, queryCatalog, resolveIdentity, syncProviderModels, type CatalogEntry } from './index';

const entry = (modelId: string, extra: Partial<CatalogEntry> = {}): CatalogEntry => ({
  providerId: 'p1', providerName: 'OpenRouter', modelId, displayName: modelId, inputModalities: ['text'], outputModalities: ['text'],
  capabilities: { ...UNKNOWN_CAPABILITIES }, availability: 'listed', source: 'provider-api', favorite: false, ...extra,
});

describe('catalog', () => {
  const entries = [
    entry('anthropic/claude-x', { displayName: 'Claude X', contextWindow: 200000, capabilities: { ...UNKNOWN_CAPABILITIES, tools: 'yes', vision: 'yes' }, inputModalities: ['text', 'image'], favorite: true }),
    entry('meta/llama-y', { displayName: 'Llama Y', contextWindow: 8000, pricing: { currency: 'USD', source: 's', inputPerMTok: 0.1, outputPerMTok: 0.2 } }),
    entry('emb-1', { displayName: 'Embed Café', outputModalities: ['embedding'] }),
    entry('old', { displayName: 'Old', missingSince: '2026-01-01' }),
    entry('other', { providerId: 'p2', providerName: 'Groq', displayName: 'Zeta', pricing: { currency: 'USD', source: 's', inputPerMTok: 5 } }),
  ];
  it('searches across fields, ignoring accents and case', () => {
    expect(queryCatalog(entries, { search: 'cafe' }).map(e => e.modelId)).toEqual(['emb-1']);
    expect(queryCatalog(entries, { search: 'groq zeta' }).map(e => e.modelId)).toEqual(['other']);
    expect(queryCatalog(entries, { search: 'claude' })[0]!.modelId).toBe('anthropic/claude-x');
  });
  it('filters by capability (only explicit yes), modality, provider, favorites', () => {
    expect(queryCatalog(entries, { capabilities: ['tools'] }).map(e => e.modelId)).toEqual(['anthropic/claude-x']);
    expect(queryCatalog(entries, { inputModalities: ['image'] })).toHaveLength(1);
    expect(queryCatalog(entries, { providerIds: ['p2'] })).toHaveLength(1);
    expect(queryCatalog(entries, { favoritesOnly: true })).toHaveLength(1);
    expect(queryCatalog(entries, { chatOnly: true }).map(e => e.modelId)).not.toContain('emb-1');
    expect(queryCatalog(entries).map(e => e.modelId)).not.toContain('old');
    expect(queryCatalog(entries, { hideMissing: false })).toHaveLength(5);
  });
  it('sorts with unknown values last in both directions', () => {
    expect(queryCatalog(entries, { sort: 'context', direction: 'desc' }).map(e => e.modelId).slice(0, 2)).toEqual(['anthropic/claude-x', 'meta/llama-y']);
    expect(queryCatalog(entries, { sort: 'context' }).map(e => e.modelId).slice(0, 2)).toEqual(['meta/llama-y', 'anthropic/claude-x']);
    expect(queryCatalog(entries, { sort: 'price' }).map(e => e.modelId).slice(0, 2)).toEqual(['meta/llama-y', 'other']);
  });
  it('formats numbers', () => {
    expect([formatTokens(200000), formatTokens(1048576), formatTokens(undefined)]).toEqual(['200K', '1.0M', '—']);
    expect([formatPrice(0), formatPrice(3), formatPrice(0.05), formatPrice(undefined)]).toEqual(['Gratuit', '$3.00', '$0.050', '—']);
  });
});

describe('identity', () => {
  it('detects families from model ids only', () => {
    expect(detectFamily('anthropic/claude-sonnet')?.label).toBe('Anthropic');
    expect(detectFamily('meta-llama/Llama-3.3-70B-Instruct')?.label).toBe('Meta Llama');
    expect(detectFamily('o3-mini')?.label).toBe('OpenAI');
    expect(detectFamily('photon-1')).toBeUndefined();
    expect(detectFamily('graphite')).toBeUndefined();
  });
  it('prefers custom images, then families, then provider monogram', () => {
    const p = { name: 'Mine', identity: { monogram: 'Mi', color: '#123456' } };
    expect(resolveIdentity(p, 'qwen3-32b')).toMatchObject({ kind: 'family', label: 'Qwen' });
    expect(resolveIdentity(p, 'xyz')).toMatchObject({ kind: 'provider', monogram: 'Mi' });
    expect(resolveIdentity({ ...p, identity: { ...p.identity, customImage: 'data:image/png;base64,AA' } }, 'qwen')).toMatchObject({ kind: 'custom-image' });
  });
});

describe('syncProviderModels', () => {
  it('persists models and history on success, keeps state on failure', async () => {
    const db = await openDatabase(new NodeSqliteExecutor());
    const provider = providerFromPreset(getPreset('groq')!);
    await db.providers.insert(provider);
    const ok = new MockTransport([{ match: () => true, body: JSON.stringify({ data: [{ id: 'a' }, { id: 'b' }] }) }]);
    const r1 = await syncProviderModels(db, ok, provider, 'setup');
    expect(r1).toMatchObject({ ok: true, diff: { total: 2, added: 2 } });

    const down = new MockTransport([{ match: () => true, status: 503, body: 'upstream down' }]);
    const r2 = await syncProviderModels(db, down, provider, 'auto');
    expect(r2).toMatchObject({ ok: false, error: { kind: 'server' } });
    expect(await db.models.listByProvider(provider.id)).toHaveLength(2);
    const history = await db.syncHistory.list(provider.id);
    expect(history.map(h => h.status)).toEqual(['failed', 'success']);
    expect(history[0]!.errorMessage).toContain('503');
  });
  it('reports manual-discovery providers without calling the network', async () => {
    const db = await openDatabase(new NodeSqliteExecutor());
    const provider = providerFromPreset(getPreset('perplexity')!);
    await db.providers.insert(provider);
    const t = new MockTransport([]);
    expect(await syncProviderModels(db, t, provider, 'manual')).toMatchObject({ ok: false, error: { kind: 'unsupported' } });
    expect(t.calls).toHaveLength(0);
  });
  it('computes when an automatic sync is due', () => {
    const now = Date.parse('2026-02-02T00:00:00Z');
    expect(isSyncDue(undefined, now)).toBe(true);
    expect(isSyncDue('2026-02-01T12:00:00Z', now)).toBe(false);
    expect(isSyncDue('2026-01-30T00:00:00Z', now)).toBe(true);
  });
});

describe('monogramDataUri', () => {
  it('escapes markup and rejects non-hex colours', async () => {
    const { monogramDataUri } = await import('./index');
    const uri = decodeURIComponent(monogramDataUri('<s', 'red;x'));
    expect(uri).not.toContain('<s<');
    expect(uri).toContain('#888888');
  });
});
