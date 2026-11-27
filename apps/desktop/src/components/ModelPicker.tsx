import { useEffect, useMemo, useRef, useState } from 'react';
import { formatTokens, queryCatalog, type CatalogEntry } from '@cookcode/model-registry';
import { favKey, useApp } from '../state/store';
import { Icon, ProviderMark } from './ui';

export interface ModelRef {
  providerId: string;
  modelId: string;
}

export const refKey = (r: ModelRef) => favKey(r.providerId, r.modelId);

export function useModelLookup() {
  const { catalog, providers } = useApp();
  return useMemo(() => {
    const byKey = new Map(catalog.map(e => [favKey(e.providerId, e.modelId), e]));
    const providerById = new Map(providers.map(p => [p.id, p]));
    return { entry: (r: ModelRef) => byKey.get(refKey(r)), provider: (id: string) => providerById.get(id) };
  }, [catalog, providers]);
}

/** Searchable model menu. Lists chat-capable models; favourites first. */
export function ModelPicker({
  value,
  onChange,
  placeholder = 'Choisir un modèle',
  exclude = [],
}: {
  value: ModelRef | null;
  onChange(ref: ModelRef): void;
  placeholder?: string;
  exclude?: string[];
}) {
  const { catalog, providers } = useApp();
  const { entry, provider } = useModelLookup();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [active, setActive] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const results = useMemo(() => {
    const excluded = new Set(exclude);
    const list = queryCatalog(catalog, { search, chatOnly: true }).filter(e => !excluded.has(favKey(e.providerId, e.modelId)));
    return search ? list : [...list.filter(e => e.favorite), ...list.filter(e => !e.favorite)];
  }, [catalog, search, exclude]);

  useEffect(() => {
    if (!open) return;
    inputRef.current?.focus();
    const onDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [open]);

  useEffect(() => setActive(0), [search]);

  const current = value ? entry(value) : undefined;
  const currentProvider = value ? provider(value.providerId) : undefined;
  const choose = (e: CatalogEntry) => {
    onChange({ providerId: e.providerId, modelId: e.modelId });
    setOpen(false);
    setSearch('');
  };

  return (
    <div className="picker" ref={rootRef}>
      <button type="button" className="picker__button" onClick={() => setOpen(o => !o)} aria-haspopup="listbox" aria-expanded={open}>
        {current && currentProvider ? (
          <>
            <ProviderMark provider={currentProvider} modelId={current.modelId} size={22} />
            <span className="picker__name">{current.displayName}</span>
            <span className="picker__provider">{current.providerName}</span>
          </>
        ) : value ? (
          <span className="picker__name">{value.modelId} <em>(indisponible)</em></span>
        ) : (
          <span className="picker__placeholder">{providers.length ? placeholder : 'Ajoutez d’abord un fournisseur'}</span>
        )}
      </button>
      {open && (
        <div className="picker__menu glass" role="dialog" aria-label="Choisir un modèle">
          <div className="picker__search">
            <Icon name="search" size={16} />
            <input
              ref={inputRef}
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Rechercher un modèle ou un fournisseur"
              onKeyDown={e => {
                if (e.key === 'ArrowDown') { e.preventDefault(); setActive(a => Math.min(a + 1, results.length - 1)); }
                if (e.key === 'ArrowUp') { e.preventDefault(); setActive(a => Math.max(a - 1, 0)); }
                if (e.key === 'Enter' && results[active]) { e.preventDefault(); choose(results[active]); }
                if (e.key === 'Escape') setOpen(false);
              }}
              aria-controls="picker-list"
            />
          </div>
          <ul className="picker__list" role="listbox" id="picker-list">
            {results.slice(0, 200).map((e, i) => {
              const p = provider(e.providerId);
              return (
                <li
                  key={favKey(e.providerId, e.modelId)}
                  role="option"
                  aria-selected={i === active}
                  className={i === active ? 'is-active' : ''}
                  onMouseEnter={() => setActive(i)}
                  onClick={() => choose(e)}
                >
                  {p && <ProviderMark provider={p} modelId={e.modelId} size={22} />}
                  <span className="picker__item-name">
                    {e.displayName}
                    <small>{e.providerName}</small>
                  </span>
                  {e.favorite && <span className="picker__fav" aria-label="Favori"><Icon name="star" size={14} /></span>}
                  {e.contextWindow && <span className="chip">{formatTokens(e.contextWindow)}</span>}
                  {e.availability === 'verified' && <span className="chip chip--ok">vérifié</span>}
                  {e.availability === 'unavailable' && <span className="chip chip--bad">inaccessible</span>}
                </li>
              );
            })}
            {results.length === 0 && <li className="picker__none">Aucun modèle ne correspond.</li>}
            {results.length > 200 && <li className="picker__none">Affinez la recherche pour voir les {results.length - 200} autres.</li>}
          </ul>
        </div>
      )}
    </div>
  );
}
