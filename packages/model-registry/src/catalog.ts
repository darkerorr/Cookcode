import type { Modality, ModelAvailability, ModelCapabilities, ModelInfo } from '@cookcode/shared';

export type CapabilityKey = keyof ModelCapabilities;
export type SortKey = 'name' | 'provider' | 'context' | 'price' | 'recent';

export interface CatalogEntry extends ModelInfo {
  providerName: string;
  favorite: boolean;
  missingSince?: string;
}

export interface CatalogQuery {
  search?: string;
  providerIds?: string[];
  /** Only models where every listed capability is explicitly 'yes'. */
  capabilities?: CapabilityKey[];
  inputModalities?: Modality[];
  availability?: ModelAvailability[];
  favoritesOnly?: boolean;
  /** Hide models a sync no longer lists (default true). */
  hideMissing?: boolean;
  /** Hide models that cannot produce text (embeddings, image generators). */
  chatOnly?: boolean;
  sort?: SortKey;
  direction?: 'asc' | 'desc';
}

const normalize = (s: string) => s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Every whitespace-separated term must match somewhere (name, id, provider, owner, description). */
export function matchesSearch(entry: CatalogEntry, search: string): boolean {
  const terms = normalize(search).split(/\s+/).filter(Boolean);
  if (!terms.length) return true;
  const hay = normalize(`${entry.displayName} ${entry.modelId} ${entry.providerName} ${entry.ownedBy ?? ''} ${entry.description ?? ''}`);
  return terms.every(t => hay.includes(t));
}

/** Search relevance: exact id/name > prefix > word match > anywhere. */
function relevance(entry: CatalogEntry, search: string): number {
  const q = normalize(search.trim());
  if (!q) return 0;
  const name = normalize(entry.displayName);
  const id = normalize(entry.modelId);
  if (name === q || id === q || id.endsWith(`/${q}`)) return 4;
  if (name.startsWith(q) || id.startsWith(q) || id.includes(`/${q}`)) return 3;
  if (new RegExp(`\\b${q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`).test(name)) return 2;
  return 1;
}

export function isChatCapable(m: Pick<ModelInfo, 'outputModalities'>): boolean {
  return m.outputModalities.length === 0 || m.outputModalities.includes('text');
}

const totalPrice = (m: ModelInfo) =>
  m.pricing && (m.pricing.inputPerMTok !== undefined || m.pricing.outputPerMTok !== undefined)
    ? (m.pricing.inputPerMTok ?? 0) + (m.pricing.outputPerMTok ?? 0)
    : undefined;

export function queryCatalog(entries: readonly CatalogEntry[], q: CatalogQuery = {}): CatalogEntry[] {
  const providerSet = q.providerIds?.length ? new Set(q.providerIds) : undefined;
  const search = q.search?.trim() ?? '';
  const filtered = entries.filter(e => {
    if (providerSet && !providerSet.has(e.providerId)) return false;
    if (q.favoritesOnly && !e.favorite) return false;
    if ((q.hideMissing ?? true) && e.missingSince) return false;
    if (q.chatOnly && !isChatCapable(e)) return false;
    if (q.availability?.length && !q.availability.includes(e.availability)) return false;
    if (q.capabilities?.some(c => e.capabilities[c] !== 'yes')) return false;
    if (q.inputModalities?.some(m => !e.inputModalities.includes(m))) return false;
    return search ? matchesSearch(e, search) : true;
  });
  const dir = q.direction === 'desc' ? -1 : 1;
  const byName = (a: CatalogEntry, b: CatalogEntry) => a.displayName.localeCompare(b.displayName, undefined, { sensitivity: 'base', numeric: true });
  // Unknown values always sort last, whatever the direction.
  const byOptional = (a: number | undefined, b: number | undefined) =>
    a === undefined && b === undefined ? 0 : a === undefined ? 1 : b === undefined ? -1 : (a - b) * dir;
  const sorters: Record<SortKey, (a: CatalogEntry, b: CatalogEntry) => number> = {
    name: (a, b) => byName(a, b) * dir,
    provider: (a, b) => a.providerName.localeCompare(b.providerName) * dir || byName(a, b),
    context: (a, b) => byOptional(a.contextWindow, b.contextWindow) || byName(a, b),
    price: (a, b) => byOptional(totalPrice(a), totalPrice(b)) || byName(a, b),
    recent: (a, b) => byOptional(a.releasedAt ? -Date.parse(a.releasedAt) : undefined, b.releasedAt ? -Date.parse(b.releasedAt) : undefined) || byName(a, b),
  };
  const sort = sorters[q.sort ?? 'name'];
  return filtered.sort((a, b) => (search && !q.sort ? relevance(b, search) - relevance(a, search) || byName(a, b) : sort(a, b)));
}

export function formatTokens(n: number | undefined): string {
  if (n === undefined) return '—';
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(n % 1_000_000 === 0 ? 0 : 1)}M`;
  if (n >= 1000) return `${Math.round(n / 1000)}K`;
  return String(n);
}

export function formatPrice(perMTok: number | undefined): string {
  if (perMTok === undefined) return '—';
  if (perMTok === 0) return 'Gratuit';
  return `$${perMTok < 0.1 ? perMTok.toFixed(3) : perMTok < 10 ? perMTok.toFixed(2) : perMTok.toFixed(0)}`;
}
