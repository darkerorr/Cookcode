import { useMemo, useState } from 'react';
import { formatPrice, formatTokens, queryCatalog, type CapabilityKey, type CatalogEntry, type SortKey } from '@cookcode/model-registry';
import type { ModelAvailability } from '@cookcode/shared';
import { favKey, useApp } from '../state/store';
import { Button, Capability, Empty, Icon, ProviderMark, relativeTime } from '../components/ui';

const CAPS: Array<[CapabilityKey, string]> = [
  ['vision', 'Vision'],
  ['tools', 'Outils'],
  ['jsonMode', 'JSON'],
  ['reasoning', 'Raisonnement'],
];

const AVAILABILITY: Record<ModelAvailability, string> = {
  verified: 'Vérifié',
  listed: 'Listé',
  restricted: 'Accès restreint',
  unavailable: 'Inaccessible',
};

const AVAILABILITY_HELP: Record<ModelAvailability, string> = {
  verified: 'Une réponse a déjà été obtenue avec votre clé.',
  listed: 'Renvoyé par la liste du fournisseur ; pas encore utilisé avec votre clé.',
  restricted: 'Le fournisseur indique qu’une autorisation supplémentaire est requise.',
  unavailable: 'Une requête a échoué (modèle introuvable ou accès refusé).',
};

function ModelDetail({ model, onClose }: { model: CatalogEntry; onClose(): void }) {
  const { providers, toggleFavorite, setView, setCompareSeed } = useApp();
  const p = providers.find(x => x.id === model.providerId);
  return (
    <aside className="detail glass" aria-label={`Détails de ${model.displayName}`}>
      <header className="detail__head">
        {p && <ProviderMark provider={p} modelId={model.modelId} size={40} />}
        <div>
          <h2>{model.displayName}</h2>
          <p className="detail__sub">{model.providerName}</p>
        </div>
        <Button variant="ghost" size="sm" onClick={onClose} aria-label="Fermer"><Icon name="close" /></Button>
      </header>
      <code className="detail__id" title="Identifiant envoyé à l’API">{model.modelId}</code>
      {model.description && <p className="detail__desc">{model.description}</p>}
      <dl className="specs">
        <dt>Disponibilité</dt><dd title={AVAILABILITY_HELP[model.availability]}>{AVAILABILITY[model.availability]}<small>{AVAILABILITY_HELP[model.availability]}</small></dd>
        <dt>Contexte</dt><dd>{model.contextWindow ? `${model.contextWindow.toLocaleString('fr-FR')} tokens` : 'Non communiqué'}</dd>
        <dt>Sortie max</dt><dd>{model.maxOutputTokens ? `${model.maxOutputTokens.toLocaleString('fr-FR')} tokens` : 'Non communiqué'}</dd>
        <dt>Entrées</dt><dd>{model.inputModalities.length ? model.inputModalities.join(', ') : 'Non communiqué'}</dd>
        <dt>Sorties</dt><dd>{model.outputModalities.length ? model.outputModalities.join(', ') : 'Non communiqué'}</dd>
        <dt>Prix / M tokens</dt>
        <dd>
          {model.pricing ? (
            <>entrée {formatPrice(model.pricing.inputPerMTok)}, sortie {formatPrice(model.pricing.outputPerMTok)}<small>{model.pricing.source}</small></>
          ) : 'Non communiqué'}
        </dd>
        {model.ownedBy && (<><dt>Éditeur</dt><dd>{model.ownedBy}</dd></>)}
        {model.releasedAt && (<><dt>Publié</dt><dd>{new Date(model.releasedAt).toLocaleDateString('fr-FR')}</dd></>)}
        <dt>Source</dt><dd>{model.source === 'user' ? 'Ajouté manuellement' : 'Liste du fournisseur'}</dd>
      </dl>
      <div className="caps">
        <Capability label="Streaming" value={model.capabilities.streaming} />
        {CAPS.map(([k, l]) => <Capability key={k} label={l} value={model.capabilities[k]} />)}
      </div>
      <p className="detail__fine">Les capacités grisées ne sont pas communiquées par le fournisseur : CookCode ne les devine pas.</p>
      <div className="row">
        <Button variant={model.favorite ? 'secondary' : 'primary'} onClick={() => void toggleFavorite(model.providerId, model.modelId)}>
          <Icon name="star" size={16} />{model.favorite ? 'Retirer des favoris' : 'Ajouter aux favoris'}
        </Button>
        <Button onClick={() => { setCompareSeed([favKey(model.providerId, model.modelId)]); setView('compare'); }}>Comparer</Button>
      </div>
    </aside>
  );
}

export function ModelsView() {
  const { catalog, models, providers, toggleFavorite, setView, setCompareSeed, syncing } = useApp();
  const [search, setSearch] = useState('');
  const [providerIds, setProviderIds] = useState<string[]>([]);
  const [caps, setCaps] = useState<CapabilityKey[]>([]);
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [chatOnly, setChatOnly] = useState(true);
  const [hideUnavailable, setHideUnavailable] = useState(false);
  const [sort, setSort] = useState<SortKey | ''>('');
  const [selected, setSelected] = useState<string[]>([]);
  const [detail, setDetail] = useState<string | null>(null);

  const results = useMemo(
    () =>
      queryCatalog(catalog, {
        search,
        providerIds,
        capabilities: caps,
        favoritesOnly,
        chatOnly,
        ...(hideUnavailable && { availability: ['verified', 'listed', 'restricted'] as ModelAvailability[] }),
        ...(sort && { sort, direction: sort === 'context' || sort === 'recent' ? 'desc' : 'asc' }),
      }),
    [catalog, search, providerIds, caps, favoritesOnly, chatOnly, hideUnavailable, sort],
  );
  const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter(x => x !== v) : [...list, v]);
  const detailEntry = detail ? catalog.find(e => favKey(e.providerId, e.modelId) === detail) : undefined;

  if (providers.length === 0) {
    return (
      <section className="pane glass">
        <Empty title="Aucun modèle pour l’instant" action={<Button variant="primary" onClick={() => setView('providers')}>Ajouter un fournisseur</Button>}>
          Le catalogue se remplit avec les modèles que vos fournisseurs déclarent accessibles.
        </Empty>
      </section>
    );
  }

  return (
    <div className={`split split--catalog ${detailEntry ? 'has-detail' : ''}`}>
      <section className="pane glass" aria-label="Catalogue des modèles">
        <header className="pane__head pane__head--wrap">
          <h1 className="pane__title">Modèles <span className="count">{results.length}</span></h1>
          <label className="search search--wide">
            <Icon name="search" size={16} />
            <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Nom, identifiant, éditeur…" aria-label="Rechercher un modèle" autoFocus />
          </label>
          <select value={sort} onChange={e => setSort(e.target.value as SortKey | '')} aria-label="Trier">
            <option value="">Pertinence</option>
            <option value="name">Nom</option>
            <option value="provider">Fournisseur</option>
            <option value="context">Contexte le plus long</option>
            <option value="price">Prix le plus bas</option>
            <option value="recent">Plus récents</option>
          </select>
        </header>
        <div className="filters" role="group" aria-label="Filtres">
          {providers.map(p => (
            <button key={p.id} type="button" className={`pill ${providerIds.includes(p.id) ? 'is-on' : ''}`} aria-pressed={providerIds.includes(p.id)} onClick={() => setProviderIds(l => toggle(l, p.id))}>
              <ProviderMark provider={p} size={16} />{p.name}{syncing.has(p.id) && <span className="spinner spinner--xs" aria-label="Synchronisation" />}
            </button>
          ))}
          <span className="filters__sep" />
          {CAPS.map(([k, l]) => (
            <button key={k} type="button" className={`pill ${caps.includes(k) ? 'is-on' : ''}`} aria-pressed={caps.includes(k)} onClick={() => setCaps(l2 => toggle(l2, k))}>{l}</button>
          ))}
          <button type="button" className={`pill ${favoritesOnly ? 'is-on' : ''}`} aria-pressed={favoritesOnly} onClick={() => setFavoritesOnly(v => !v)}><Icon name="star" size={14} />Favoris</button>
          <button type="button" className={`pill ${chatOnly ? 'is-on' : ''}`} aria-pressed={chatOnly} onClick={() => setChatOnly(v => !v)}>Texte uniquement</button>
          <button type="button" className={`pill ${hideUnavailable ? 'is-on' : ''}`} aria-pressed={hideUnavailable} onClick={() => setHideUnavailable(v => !v)}>Masquer les inaccessibles</button>
        </div>
        {selected.length > 0 && (
          <div className="selectionbar">
            <span>{selected.length} sélectionné(s) pour comparaison (4 max.)</span>
            <Button size="sm" variant="primary" disabled={selected.length < 2} onClick={() => { setCompareSeed(selected); setSelected([]); setView('compare'); }}>Comparer la sélection</Button>
            <Button size="sm" variant="ghost" onClick={() => setSelected([])}>Vider</Button>
          </div>
        )}
        <div className="table-wrap">
          <table className="models">
            <thead>
              <tr>
                <th scope="col"><span className="sr-only">Sélection</span></th>
                <th scope="col">Modèle</th>
                <th scope="col">Contexte</th>
                <th scope="col">Prix entrée / sortie</th>
                <th scope="col">Capacités</th>
                <th scope="col"><span className="sr-only">Favori</span></th>
              </tr>
            </thead>
            <tbody>
              {results.slice(0, 500).map(e => {
                const key = favKey(e.providerId, e.modelId);
                const p = providers.find(x => x.id === e.providerId);
                return (
                  <tr key={key} className={detail === key ? 'is-active' : ''} data-availability={e.availability}>
                    <td>
                      <input
                        type="checkbox"
                        aria-label={`Sélectionner ${e.displayName}`}
                        checked={selected.includes(key)}
                        disabled={!selected.includes(key) && selected.length >= 4}
                        onChange={() => setSelected(s => toggle(s, key))}
                      />
                    </td>
                    <td>
                      <button type="button" className="models__name" onClick={() => setDetail(key)}>
                        {p && <ProviderMark provider={p} modelId={e.modelId} size={26} />}
                        <span>
                          {e.displayName}
                          <small>{e.providerName}{e.availability !== 'listed' && <em className={`avail avail--${e.availability}`}>{AVAILABILITY[e.availability]}</em>}</small>
                        </span>
                      </button>
                    </td>
                    <td className="num">{formatTokens(e.contextWindow)}</td>
                    <td className="num">{e.pricing ? `${formatPrice(e.pricing.inputPerMTok)} / ${formatPrice(e.pricing.outputPerMTok)}` : '—'}</td>
                    <td><div className="caps caps--compact">{CAPS.map(([k, l]) => e.capabilities[k] === 'yes' && <Capability key={k} label={l} value="yes" />)}</div></td>
                    <td>
                      <button type="button" className={`fav ${e.favorite ? 'is-on' : ''}`} aria-pressed={e.favorite} aria-label={e.favorite ? 'Retirer des favoris' : 'Ajouter aux favoris'} onClick={() => void toggleFavorite(e.providerId, e.modelId)}>
                        <Icon name="star" size={16} />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {results.length === 0 && <Empty title="Aucun modèle ne correspond">Retirez un filtre ou synchronisez vos fournisseurs.</Empty>}
          {results.length > 500 && <p className="fine">{results.length - 500} autres résultats : affinez la recherche.</p>}
        </div>
        <footer className="pane__foot fine">
          Dernière mise à jour du catalogue : {relativeTime(models.reduce<string | undefined>((a, m) => (!a || m.lastSeenAt > a ? m.lastSeenAt : a), undefined))}. Prix et capacités affichés uniquement lorsque le fournisseur les publie.
        </footer>
      </section>
      {detailEntry && <ModelDetail model={detailEntry} onClose={() => setDetail(null)} />}
    </div>
  );
}
