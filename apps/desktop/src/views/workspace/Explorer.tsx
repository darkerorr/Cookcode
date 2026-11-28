import { useCallback, useEffect, useMemo, useState } from 'react';
import { ChevronRight, File, Folder, FolderOpen, RefreshCw, Search } from 'lucide-react';
import type { DirEntry, GitStatus } from '@cookcode/code-execution';
import { nativeWorkspace } from '../../lib/workspace';

const HIDDEN = new Set(['.git', 'node_modules', 'target', '.DS_Store']);

const gitLabel = (code: string) => {
  const c = code.trim();
  if (c === '??') return { letter: 'U', title: 'Non suivi', tone: 'success' };
  if (c.includes('A')) return { letter: 'A', title: 'Ajouté', tone: 'success' };
  if (c.includes('D')) return { letter: 'D', title: 'Supprimé', tone: 'danger' };
  if (c.includes('R')) return { letter: 'R', title: 'Renommé', tone: 'info' };
  return { letter: 'M', title: 'Modifié', tone: 'warning' };
};

export function Explorer({
  workspaceId,
  git,
  activePath,
  onOpen,
  refreshKey,
}: {
  workspaceId: string;
  git: GitStatus | null;
  activePath: string | null;
  onOpen(path: string): void;
  refreshKey: number;
}) {
  const [children, setChildren] = useState<Record<string, DirEntry[]>>({});
  const [open, setOpen] = useState<Set<string>>(new Set(['']));
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState('');

  const load = useCallback(
    async (path: string) => {
      try {
        const listing = await nativeWorkspace.list(workspaceId, path);
        setChildren(prev => ({ ...prev, [path]: listing.entries.filter(e => !HIDDEN.has(e.name)) }));
        setError(null);
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      }
    },
    [workspaceId],
  );

  useEffect(() => {
    setChildren({});
    setOpen(new Set(['']));
  }, [workspaceId]);

  useEffect(() => {
    for (const p of open) void load(p);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workspaceId, refreshKey]);

  const gitByPath = useMemo(() => new Map((git?.files ?? []).map(f => [f.path, f.code])), [git]);

  const toggle = (e: DirEntry) => {
    setOpen(prev => {
      const n = new Set(prev);
      if (n.has(e.path)) n.delete(e.path);
      else {
        n.add(e.path);
        if (!children[e.path]) void load(e.path);
      }
      return n;
    });
  };

  const q = filter.trim().toLowerCase();
  const render = (path: string, depth: number): React.ReactNode =>
    (children[path] ?? [])
      .filter(e => !q || e.kind === 'dir' || e.path.toLowerCase().includes(q))
      .map(e => {
        const isOpen = open.has(e.path);
        const status = gitByPath.get(e.path);
        const g = status ? gitLabel(status) : null;
        return (
          <li key={e.path} role="treeitem" aria-expanded={e.kind === 'dir' ? isOpen : undefined} aria-selected={activePath === e.path}>
            <button
              type="button"
              className={`tree__row ${activePath === e.path ? 'is-active' : ''}`}
              style={{ paddingLeft: `calc(var(--cc-space-2) + ${depth} * 14px)` }}
              onClick={() => (e.kind === 'dir' ? toggle(e) : onOpen(e.path))}
              title={e.path}
            >
              {e.kind === 'dir' ? (
                <>
                  <ChevronRight size={13} className={`tree__chev ${isOpen ? 'is-open' : ''}`} aria-hidden="true" />
                  {isOpen ? <FolderOpen size={15} aria-hidden="true" /> : <Folder size={15} aria-hidden="true" />}
                </>
              ) : (
                <>
                  <span className="tree__chev" />
                  <File size={15} aria-hidden="true" />
                </>
              )}
              <span className="tree__name">{e.name}</span>
              {g && <span className={`tree__git tree__git--${g.tone}`} title={g.title}>{g.letter}</span>}
            </button>
            {e.kind === 'dir' && isOpen && <ul role="group">{render(e.path, depth + 1)}</ul>}
          </li>
        );
      });

  return (
    <div className="explorer">
      <div className="explorer__head">
        <label className="explorer__filter">
          <Search size={14} aria-hidden="true" />
          <input value={filter} onChange={e => setFilter(e.target.value)} placeholder="Filtrer les dossiers dépliés" aria-label="Filtrer les fichiers des dossiers dépliés" />
        </label>
        <button type="button" className="iconbtn iconbtn--sm" aria-label="Actualiser" data-tooltip="Actualiser" onClick={() => open.forEach(p => void load(p))}>
          <RefreshCw size={14} />
        </button>
      </div>
      {error && <p className="notice notice--bad" role="alert">{error}</p>}
      <ul className="tree" role="tree" aria-label="Fichiers du projet">
        {render('', 0)}
      </ul>
      {git?.isRepo && git.files.length > 0 && (
        <section className="explorer__changes" aria-label="Modifications Git">
          <h3>Modifications <span className="count">{git.files.length}</span></h3>
          <ul>
            {git.files.slice(0, 200).map(f => {
              const g = gitLabel(f.code);
              return (
                <li key={f.path}>
                  <button type="button" className="tree__row" onClick={() => onOpen(f.path)} title={`${g.title} : ${f.path}`}>
                    <span className="tree__name">{f.path}</span>
                    <span className={`tree__git tree__git--${g.tone}`}>{g.letter}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
