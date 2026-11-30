import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { CircleDot, FolderKanban, GitBranch, GitCommitHorizontal, GitPullRequest, Package, PlayCircle, Users } from 'lucide-react';
import type { GhCommit, GhIssue, GhPull, GhRepo } from '@cookcode/github';
import { AvatarGroup, Badge, EmptyState } from '@cookcode/ui-arc';
import type { Project } from '@cookcode/database';
import { useGithub } from '../../state/github';
import { useApp } from '../../state/store';
import { Button, Icon, relativeTime } from '../../components/ui';
import { openExternal } from '../../lib/native';
import { usePaged, type Paged } from './usePaged';
import { CommitDetail } from './CommitDetail';

type Tab = 'commits' | 'pulls' | 'issues' | 'branches' | 'releases' | 'contributors' | 'actions';

const TABS: Array<{ id: Tab; label: string; icon: ReactNode }> = [
  { id: 'commits', label: 'Commits', icon: <GitCommitHorizontal size={15} /> },
  { id: 'pulls', label: 'Pull requests', icon: <GitPullRequest size={15} /> },
  { id: 'issues', label: 'Issues', icon: <CircleDot size={15} /> },
  { id: 'branches', label: 'Branches', icon: <GitBranch size={15} /> },
  { id: 'releases', label: 'Releases', icon: <Package size={15} /> },
  { id: 'contributors', label: 'Contributeurs', icon: <Users size={15} /> },
  { id: 'actions', label: 'Actions', icon: <PlayCircle size={15} /> },
];

const firstLine = (msg: string) => msg.split('\n')[0] ?? '';

/** Shared list shell: loading skeleton, real error, real empty state, pagination. */
function ListShell<T>({ data, empty, children }: { data: Paged<T>; empty: { title: string; description: string; icon: ReactNode }; children: ReactNode }) {
  if (data.error) {
    return (
      <div className="notice notice--bad" role="alert">
        <strong>GitHub a refusé ou n’a pas pu répondre</strong>
        <span>{data.error.message}</span>
        <div className="row"><Button size="sm" onClick={data.reload}>Réessayer</Button></div>
      </div>
    );
  }
  if (data.loading && data.items.length === 0) return <div className="skeleton-list" aria-busy="true">{[0, 1, 2, 3, 4].map(i => <span key={i} />)}</div>;
  if (data.items.length === 0) return <EmptyState icon={empty.icon} title={empty.title} description={empty.description} />;
  return (
    <>
      {children}
      {(data.hasMore || data.loading) && (
        <div className="row row--center ghmore">
          <Button size="sm" onClick={data.loadMore} busy={data.loading}>Charger la suite</Button>
        </div>
      )}
    </>
  );
}

function stateBadge(item: GhPull | GhIssue) {
  if ('merged' in item && item.merged) return <Badge tone="info" size="sm" dot>Fusionnée</Badge>;
  if ('draft' in item && item.draft && item.state === 'open') return <Badge tone="neutral" size="sm" dot>Brouillon</Badge>;
  return item.state === 'open' ? <Badge tone="success" size="sm" dot>Ouverte</Badge> : <Badge tone="neutral" size="sm" dot>Fermée</Badge>;
}

function Commits({ fullName, branch }: { fullName: string; branch: string }) {
  const { client } = useGithub();
  const data = usePaged((page, signal) => client.commits(fullName, { page, branch }, signal), [client, fullName, branch]);
  const [open, setOpen] = useState<GhCommit | null>(null);
  return (
    <ListShell data={data} empty={{ icon: <GitCommitHorizontal size={22} />, title: 'Aucun commit', description: 'Cette branche ne contient encore aucun commit.' }}>
      <ul className="ghlist">
        {data.items.map(c => (
          <li key={c.sha}>
            <button type="button" className="ghitem" onClick={() => setOpen(c)}>
              <span className="ghitem__title">{firstLine(c.message)}</span>
              <span className="ghitem__meta">
                <code>{c.sha.slice(0, 7)}</code>
                <span>{c.author.login ? `@${c.author.login}` : c.author.name ?? 'Auteur inconnu'}</span>
                {c.date && <span>{relativeTime(c.date)}</span>}
                {c.verified && <Badge tone="success" size="sm">Signé</Badge>}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {open && <CommitDetail fullName={fullName} sha={open.sha} onClose={() => setOpen(null)} />}
    </ListShell>
  );
}

function Pulls({ fullName }: { fullName: string }) {
  const { client } = useGithub();
  const [state, setState] = useState<'open' | 'closed' | 'all'>('open');
  const data = usePaged((page, signal) => client.pulls(fullName, { page, state }, signal), [client, fullName, state]);
  return (
    <>
      <StateFilter value={state} onChange={setState} />
      <ListShell data={data} empty={{ icon: <GitPullRequest size={22} />, title: 'Aucune pull request', description: state === 'open' ? 'Aucune pull request ouverte sur ce dépôt.' : 'Aucune pull request dans cette catégorie.' }}>
        <ul className="ghlist">
          {data.items.map(p => (
            <li key={p.number}>
              <button type="button" className="ghitem" onClick={() => p.htmlUrl && void openExternal(p.htmlUrl)}>
                <span className="ghitem__title">#{p.number} {p.title}</span>
                <span className="ghitem__meta">
                  {stateBadge(p)}
                  {p.head && p.base && <code>{p.head} → {p.base}</code>}
                  {p.author.login && <span>@{p.author.login}</span>}
                  <span>mise à jour {relativeTime(p.updatedAt)}</span>
                  {p.labels.map(l => <span key={l.name} className="ghlabel" style={l.color ? { ['--label' as string]: l.color } : undefined}>{l.name}</span>)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </ListShell>
    </>
  );
}

function Issues({ fullName }: { fullName: string }) {
  const { client } = useGithub();
  const [state, setState] = useState<'open' | 'closed' | 'all'>('open');
  const data = usePaged((page, signal) => client.issues(fullName, { page, state }, signal), [client, fullName, state]);
  return (
    <>
      <StateFilter value={state} onChange={setState} />
      <ListShell data={data} empty={{ icon: <CircleDot size={22} />, title: 'Aucune issue', description: state === 'open' ? 'Aucune issue ouverte sur ce dépôt.' : 'Aucune issue dans cette catégorie.' }}>
        <ul className="ghlist">
          {data.items.map(i => (
            <li key={i.number}>
              <button type="button" className="ghitem" onClick={() => i.htmlUrl && void openExternal(i.htmlUrl)}>
                <span className="ghitem__title">#{i.number} {i.title}</span>
                <span className="ghitem__meta">
                  {stateBadge(i)}
                  {i.author.login && <span>@{i.author.login}</span>}
                  <span>{i.comments} commentaire{i.comments > 1 ? 's' : ''}</span>
                  <span>mise à jour {relativeTime(i.updatedAt)}</span>
                  {i.labels.map(l => <span key={l.name} className="ghlabel" style={l.color ? { ['--label' as string]: l.color } : undefined}>{l.name}</span>)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </ListShell>
    </>
  );
}

function Branches({ fullName, defaultBranch, onPick }: { fullName: string; defaultBranch: string; onPick(b: string): void }) {
  const { client } = useGithub();
  const data = usePaged((page, signal) => client.branches(fullName, page, signal), [client, fullName]);
  return (
    <ListShell data={data} empty={{ icon: <GitBranch size={22} />, title: 'Aucune branche', description: 'Ce dépôt est vide.' }}>
      <ul className="ghlist">
        {data.items.map(b => (
          <li key={b.name}>
            <button type="button" className="ghitem" onClick={() => onPick(b.name)} title="Voir les commits de cette branche">
              <span className="ghitem__title">{b.name}</span>
              <span className="ghitem__meta">
                {b.name === defaultBranch && <Badge tone="info" size="sm">Par défaut</Badge>}
                {b.protected && <Badge tone="warning" size="sm">Protégée</Badge>}
                <code>{b.sha.slice(0, 7)}</code>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </ListShell>
  );
}

function Releases({ fullName }: { fullName: string }) {
  const { client } = useGithub();
  const data = usePaged((page, signal) => client.releases(fullName, page, signal), [client, fullName]);
  return (
    <ListShell data={data} empty={{ icon: <Package size={22} />, title: 'Aucune release', description: 'Ce dépôt n’a publié aucune release sur GitHub.' }}>
      <ul className="ghlist">
        {data.items.map(r => (
          <li key={r.id}>
            <button type="button" className="ghitem" onClick={() => r.htmlUrl && void openExternal(r.htmlUrl)}>
              <span className="ghitem__title">{r.name ?? r.tag}</span>
              <span className="ghitem__meta">
                <code>{r.tag}</code>
                {r.draft && <Badge tone="neutral" size="sm">Brouillon</Badge>}
                {r.prerelease && <Badge tone="warning" size="sm">Pré-version</Badge>}
                {r.publishedAt && <span>publiée {relativeTime(r.publishedAt)}</span>}
                <span>{r.assetCount} fichier{r.assetCount > 1 ? 's' : ''}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </ListShell>
  );
}

function Contributors({ fullName }: { fullName: string }) {
  const { client } = useGithub();
  const data = usePaged((page, signal) => client.contributors(fullName, page, signal), [client, fullName]);
  const total = data.items.reduce((n, c) => n + c.contributions, 0);
  return (
    <ListShell data={data} empty={{ icon: <Users size={22} />, title: 'Aucun contributeur', description: 'GitHub ne liste aucun contributeur pour ce dépôt (il est peut-être vide).' }}>
      <div className="ghcontrib__head">
        <AvatarGroup members={data.items.slice(0, 12).map(c => ({ name: c.login, ...(c.avatarUrl && { src: c.avatarUrl }) }))} max={8} label="Contributeurs du dépôt" />
        <p className="fine">Commits sur la branche par défaut, selon GitHub. Les rôles ne sont pas déduits.</p>
      </div>
      <ul className="ghlist">
        {data.items.map(c => (
          <li key={c.login}>
            <button type="button" className="ghitem ghitem--row" onClick={() => c.htmlUrl && void openExternal(c.htmlUrl)}>
              {c.avatarUrl ? <img className="ghavatar" src={c.avatarUrl} alt="" width={28} height={28} /> : <span className="ghavatar" aria-hidden="true" />}
              <span className="ghitem__title">@{c.login}</span>
              {c.bot && <Badge tone="neutral" size="sm">Bot</Badge>}
              <span className="ghbar" aria-hidden="true"><i style={{ width: `${total ? (c.contributions / total) * 100 : 0}%` }} /></span>
              <span className="ghitem__meta">{c.contributions} commit{c.contributions > 1 ? 's' : ''}</span>
            </button>
          </li>
        ))}
      </ul>
    </ListShell>
  );
}

function Actions({ fullName }: { fullName: string }) {
  const { client } = useGithub();
  const data = usePaged((page, signal) => client.workflowRuns(fullName, page, signal), [client, fullName]);
  const tone = (c?: string) => (c === 'success' ? 'success' : c === 'failure' || c === 'timed_out' ? 'danger' : c === 'cancelled' ? 'neutral' : 'warning');
  const label = (s?: string, c?: string) =>
    c ? ({ success: 'Réussi', failure: 'Échec', cancelled: 'Annulé', skipped: 'Ignoré', timed_out: 'Délai dépassé', neutral: 'Neutre', action_required: 'Action requise' } as Record<string, string>)[c] ?? c : s === 'in_progress' ? 'En cours' : s === 'queued' ? 'En file' : s ?? 'Inconnu';
  return (
    <ListShell data={data} empty={{ icon: <PlayCircle size={22} />, title: 'Aucune exécution de workflow', description: 'Ce dépôt n’a pas de GitHub Actions, ou elles n’ont jamais tourné.' }}>
      <ul className="ghlist">
        {data.items.map(r => (
          <li key={r.id}>
            <button type="button" className="ghitem" onClick={() => r.htmlUrl && void openExternal(r.htmlUrl)}>
              <span className="ghitem__title">{r.name ?? `Exécution ${r.id}`}</span>
              <span className="ghitem__meta">
                <Badge tone={tone(r.conclusion)} size="sm" dot>{label(r.status, r.conclusion)}</Badge>
                {r.branch && <code>{r.branch}</code>}
                {r.event && <span>{r.event}</span>}
                <span>{relativeTime(r.createdAt)}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </ListShell>
  );
}

function StateFilter({ value, onChange }: { value: 'open' | 'closed' | 'all'; onChange(v: 'open' | 'closed' | 'all'): void }) {
  return (
    <div className="segmented ghstate" role="radiogroup" aria-label="État">
      {([['open', 'Ouvertes'], ['closed', 'Fermées'], ['all', 'Toutes']] as const).map(([v, l]) => (
        <button key={v} type="button" role="radio" aria-checked={value === v} className={value === v ? 'is-on' : ''} onClick={() => onChange(v)}>{l}</button>
      ))}
    </div>
  );
}

/** Projects of the local Project Hub linked to this repository, with link/unlink. */
function RepoProjects({ fullName }: { fullName: string }) {
  const { db, openItem } = useApp();
  const [projects, setProjects] = useState<Project[] | null>(null);
  const [pick, setPick] = useState('');
  const load = useCallback(() => void db.projects.list('ws_default').then(setProjects), [db]);
  useEffect(load, [load]);
  if (!projects) return null;
  const linked = projects.filter(p => p.repositories.includes(fullName));
  const others = projects.filter(p => !p.repositories.includes(fullName));
  return (
    <div className="repoprojects" aria-label="Projets liés">
      <FolderKanban size={14} aria-hidden="true" />
      {linked.length === 0 ? <span className="fine">Aucun projet lié</span> : linked.map(p => (
        <span key={p.id} className="chip chip--link">
          <button type="button" onClick={() => openItem('projects', p.id)}>{p.name}</button>
          <button type="button" aria-label={`Dissocier de ${p.name}`} onClick={() => void db.projects.setRepository(p.id, fullName, false).then(load)}>×</button>
        </span>
      ))}
      {others.length > 0 && (
        <select value={pick} aria-label="Associer à un projet" onChange={e => { const id = e.target.value; setPick(''); if (id) void db.projects.setRepository(id, fullName, true).then(load); }}>
          <option value="">Associer à un projet…</option>
          {others.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      )}
    </div>
  );
}

export function RepoDetail({ fullName, favorite, onFavorite }: { fullName: string; favorite: boolean; onFavorite(): void }) {
  const { client } = useGithub();
  const [repo, setRepo] = useState<GhRepo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('commits');
  const [branch, setBranch] = useState<string | null>(null);

  useEffect(() => {
    const c = new AbortController();
    client.repo(fullName, c.signal).then(
      r => {
        setRepo(r);
        setBranch(r.defaultBranch);
      },
      e => !c.signal.aborted && setError(e instanceof Error ? e.message : String(e)),
    );
    return () => c.abort();
  }, [client, fullName]);

  if (error) return <div className="ghdetail"><div className="notice notice--bad" role="alert"><strong>Dépôt indisponible</strong><span>{error}</span></div></div>;
  if (!repo || !branch) return <div className="ghdetail"><div className="skeleton-list" aria-busy="true">{[0, 1, 2].map(i => <span key={i} />)}</div></div>;

  return (
    <div className="ghdetail">
      <header className="ghdetail__head">
        <div>
          <h2>{repo.fullName}</h2>
          {repo.description && <p className="ghdetail__desc">{repo.description}</p>}
          <div className="ghdetail__facts">
            <Badge tone={repo.private ? 'warning' : 'neutral'} size="sm">{repo.private ? 'Privé' : 'Public'}</Badge>
            {repo.archived && <Badge tone="neutral" size="sm">Archivé</Badge>}
            {repo.fork && <Badge tone="neutral" size="sm">Fork</Badge>}
            {repo.language && <span>{repo.language}</span>}
            <span>{repo.stars} étoile{repo.stars > 1 ? 's' : ''}</span>
            <span>{repo.forks} fork{repo.forks > 1 ? 's' : ''}</span>
            {repo.license && <span>Licence {repo.license}</span>}
            {repo.pushedAt && <span>dernier push {relativeTime(repo.pushedAt)}</span>}
          </div>
          <RepoProjects fullName={repo.fullName} />
        </div>
        <div className="row">
          <button type="button" className={`fav ${favorite ? 'is-on' : ''}`} aria-pressed={favorite} aria-label={favorite ? 'Retirer des favoris' : 'Ajouter aux favoris'} onClick={onFavorite}>
            <Icon name="star" size={18} />
          </button>
          <Button size="sm" onClick={() => void openExternal(repo.htmlUrl)}><Icon name="external" size={14} />Ouvrir sur GitHub</Button>
        </div>
      </header>
      <nav className="ghtabs" role="tablist" aria-label="Contenu du dépôt">
        {TABS.map(t => (
          <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} className={tab === t.id ? 'is-on' : ''} onClick={() => setTab(t.id)}>
            {t.icon}
            {t.label}
          </button>
        ))}
      </nav>
      <div className="ghpanel" role="tabpanel">
        {tab === 'commits' && (
          <>
            {branch !== repo.defaultBranch && (
              <p className="notice row">Branche <code>{branch}</code><button type="button" className="link" onClick={() => setBranch(repo.defaultBranch)}>Revenir à {repo.defaultBranch}</button></p>
            )}
            <Commits fullName={repo.fullName} branch={branch} />
          </>
        )}
        {tab === 'pulls' && <Pulls fullName={repo.fullName} />}
        {tab === 'issues' && <Issues fullName={repo.fullName} />}
        {tab === 'branches' && <Branches fullName={repo.fullName} defaultBranch={repo.defaultBranch} onPick={b => { setBranch(b); setTab('commits'); }} />}
        {tab === 'releases' && <Releases fullName={repo.fullName} />}
        {tab === 'contributors' && <Contributors fullName={repo.fullName} />}
        {tab === 'actions' && <Actions fullName={repo.fullName} />}
      </div>
    </div>
  );
}
