import { useEffect, useMemo, useState } from 'react';
import { GitFork, Lock, Star, Unplug } from 'lucide-react';
import type { GhRateLimit, GhRepo } from '@cookcode/github';
import { Avatar, EmptyState, ExpandingSearch, UsageMeter } from '@cookcode/ui-arc';
import { useGithub } from '../../state/github';
import { Button, Icon, relativeTime } from '../../components/ui';
import { ConnectGithub } from './ConnectGithub';
import { RepoDetail } from './RepoDetail';
import { useApp } from '../../state/store';
import { usePaged } from './usePaged';

type Sort = 'pushed' | 'full_name';

function RateLimit() {
  const { client } = useGithub();
  const [limit, setLimit] = useState<GhRateLimit | null>(null);
  useEffect(() => {
    const c = new AbortController();
    client.rateLimit(c.signal).then(setLimit, () => setLimit(null));
    return () => c.abort();
  }, [client]);
  if (!limit) return null;
  return (
    <div className="ghrate">
      <UsageMeter label="Requêtes API GitHub (heure en cours)" segments={[{ id: 'used', label: 'Utilisées', value: limit.used }]} limit={limit.limit} decimals={0} freeLabel="Restantes" overLabel="Limite dépassée" />
      <p className="fine">Source : GitHub /rate_limit. Réinitialisation {new Date(limit.resetAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}.</p>
    </div>
  );
}

function RepoRow({ repo, active, favorite, onOpen, onFavorite }: { repo: GhRepo; active: boolean; favorite: boolean; onOpen(): void; onFavorite(): void }) {
  return (
    <li className={active ? 'is-active' : ''}>
      <button type="button" className="ghrepo" onClick={onOpen} aria-current={active || undefined}>
        <span className="ghrepo__name">
          {repo.private && <Lock size={12} aria-label="Privé" />}
          {repo.fullName}
        </span>
        <span className="ghrepo__meta">
          {repo.language && <span>{repo.language}</span>}
          <span><Star size={11} aria-hidden="true" /> {repo.stars}</span>
          {repo.pushedAt && <span>{relativeTime(repo.pushedAt)}</span>}
        </span>
      </button>
      <button type="button" className={`fav ${favorite ? 'is-on' : ''}`} aria-pressed={favorite} aria-label={favorite ? `Retirer ${repo.fullName} des favoris` : `Ajouter ${repo.fullName} aux favoris`} onClick={onFavorite}>
        <Icon name="star" size={15} />
      </button>
    </li>
  );
}

export function GithubView() {
  const { account, client, favorites, toggleFavorite, disconnect } = useGithub();
  const [sort, setSort] = useState<Sort>('pushed');
  const [filter, setFilter] = useState('');
  const [onlyFav, setOnlyFav] = useState(false);
  const { focus } = useApp();
  const [selected, setSelected] = useState<string | null>(focus?.view === 'github' ? focus.id : null);
  useEffect(() => {
    if (focus?.view === 'github') setSelected(focus.id);
  }, [focus]);
  const [confirmOut, setConfirmOut] = useState(false);

  const repos = usePaged((page, signal) => client.listRepos({ page, sort }, signal), [client, sort, account?.id]);

  // Load the following pages so filter and favourites cover the account, up to 1000 repositories (10 API calls).
  const { hasMore, loadMore } = repos;
  const loaded = repos.items.length;
  useEffect(() => {
    if (hasMore && loaded < 1000) loadMore();
  }, [hasMore, loaded, loadMore]);

  const shown = useMemo(() => {
    const q = filter.trim().toLowerCase();
    return repos.items.filter(r => (!onlyFav || favorites.has(r.fullName)) && (!q || `${r.fullName} ${r.description ?? ''} ${r.language ?? ''}`.toLowerCase().includes(q)));
  }, [repos.items, filter, onlyFav, favorites]);

  if (account === undefined) return <section className="pane glass" aria-busy="true"><div className="skeleton-list">{[0, 1, 2].map(i => <span key={i} />)}</div></section>;
  if (account === null) return <ConnectGithub />;

  return (
    <div className="split split--github">
      <aside className="column glass" aria-label="Dépôts GitHub">
        <div className="ghprofile">
          <Avatar name={account.name ?? account.login} {...(account.avatarUrl && { src: account.avatarUrl })} size="lg" />
          <div className="ghprofile__who">
            <strong>{account.name ?? account.login}</strong>
            <span className="fine">@{account.login}</span>
          </div>
          {confirmOut ? (
            <span className="row">
              <Button size="sm" variant="danger" onClick={() => void disconnect()}>Déconnecter</Button>
              <Button size="sm" variant="ghost" onClick={() => setConfirmOut(false)}>Annuler</Button>
            </span>
          ) : (
            <Button size="sm" variant="ghost" onClick={() => setConfirmOut(true)} aria-label="Déconnecter GitHub" title="Déconnecter GitHub"><Unplug size={16} /></Button>
          )}
        </div>
        <RateLimit />
        <div className="column__head">
          <h2>Dépôts <span className="count">{repos.items.length}{repos.loading ? '…' : ''}</span></h2>
          <select value={sort} onChange={e => setSort(e.target.value as Sort)} aria-label="Trier les dépôts">
            <option value="pushed">Activité récente</option>
            <option value="full_name">Nom</option>
          </select>
        </div>
        <label className="search">
          <Icon name="search" size={16} />
          <input value={filter} onChange={e => setFilter(e.target.value)} placeholder="Filtrer les dépôts" aria-label="Filtrer les dépôts" />
        </label>
        <button type="button" className={`pill ${onlyFav ? 'is-on' : ''}`} aria-pressed={onlyFav} onClick={() => setOnlyFav(v => !v)}>
          <Icon name="star" size={13} />Favoris ({favorites.size})
        </button>
        {repos.error ? (
          <div className="notice notice--bad" role="alert">
            <strong>Impossible de charger les dépôts</strong>
            <span>{repos.error.message}</span>
            <Button size="sm" onClick={repos.reload}>Réessayer</Button>
          </div>
        ) : (
          <ul className="ghrepos">
            {shown.map(r => (
              <RepoRow key={r.id} repo={r} active={selected === r.fullName} favorite={favorites.has(r.fullName)} onOpen={() => setSelected(r.fullName)} onFavorite={() => void toggleFavorite(r.fullName)} />
            ))}
            {repos.loading && repos.items.length === 0 && <li className="skeleton-list">{[0, 1, 2, 3].map(i => <span key={i} />)}</li>}
            {!repos.loading && shown.length === 0 && (
              <li>
                <EmptyState
                  icon={<Icon name="github" size={22} />}
                  title={repos.items.length === 0 ? 'Aucun dépôt accessible' : 'Aucun dépôt ne correspond'}
                  description={repos.items.length === 0 ? 'Ce jeton ne donne accès à aucun dépôt. Vérifiez sa sélection de dépôts sur GitHub.' : 'Changez le filtre ou affichez tous les dépôts.'}
                />
              </li>
            )}
          </ul>
        )}
      </aside>
      <section className="pane glass" aria-label="Dépôt sélectionné">
        <header className="pane__head">
          <h1 className="pane__title">GitHub</h1>
          <div className="ghsearch">
            <ExpandingSearch
              label="Ouvrir un dépôt"
              placeholder="Nom du dépôt"
              anchor="end"
              expandedWidth={340}
              emptyHint="Recherche parmi les dépôts chargés"
              items={repos.items.map(r => ({
                id: r.fullName,
                title: r.fullName,
                ...(r.description && { meta: r.description }),
                group: favorites.has(r.fullName) ? 'Favoris' : 'Dépôts',
                keywords: [r.language ?? '', ...r.topics],
              }))}
              onSelect={item => setSelected(item.id)}
            />
          </div>
        </header>
        {selected ? (
          <RepoDetail key={selected} fullName={selected} favorite={favorites.has(selected)} onFavorite={() => void toggleFavorite(selected)} />
        ) : (
          <EmptyState
            icon={<GitFork size={24} strokeWidth={1.5} />}
            title="Choisissez un dépôt"
            description="Ses commits, pull requests, issues, branches, releases, contributeurs et workflows s’affichent ici, directement depuis GitHub."
          />
        )}
      </section>
    </div>
  );
}
