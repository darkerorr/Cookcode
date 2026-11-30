import { useMemo, useRef, useState } from 'react';
import { CaseSensitive, Search } from 'lucide-react';
import type { SearchResult } from '@cookcode/code-execution';
import { searchWorkspace } from '../../lib/workspace';

/** Text search in the open folder. Results open the file at the matching line. */
export function SearchPanel({ workspaceId, onOpen }: { workspaceId: string; onOpen(path: string, line: number): void }) {
  const [query, setQuery] = useState('');
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [result, setResult] = useState<SearchResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = useRef(0);

  const submit = async () => {
    if (query.trim().length < 2) return;
    const id = ++run.current;
    setBusy(true);
    setError(null);
    try {
      const r = await searchWorkspace(workspaceId, query, caseSensitive);
      if (id === run.current) setResult(r);
    } catch (e) {
      if (id === run.current) setError(e instanceof Error ? e.message : String(e));
    } finally {
      if (id === run.current) setBusy(false);
    }
  };

  const groups = useMemo(() => {
    const g = new Map<string, SearchResult['matches']>();
    for (const m of result?.matches ?? []) g.set(m.path, [...(g.get(m.path) ?? []), m]);
    return [...g.entries()];
  }, [result]);

  return (
    <div className="searchpanel">
      <form className="explorer__head" onSubmit={e => { e.preventDefault(); void submit(); }}>
        <label className="explorer__filter">
          <Search size={13} aria-hidden="true" />
          <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Rechercher dans le dossier" aria-label="Texte à rechercher" spellCheck={false} />
        </label>
        <button type="button" className={`iconbtn iconbtn--sm ${caseSensitive ? 'is-on' : ''}`} aria-pressed={caseSensitive} aria-label="Respecter la casse" data-tooltip="Respecter la casse" onClick={() => setCaseSensitive(v => !v)}>
          <CaseSensitive size={14} />
        </button>
      </form>
      <div className="searchpanel__body" aria-live="polite" aria-busy={busy}>
        {busy && <p className="fine searchpanel__note">Recherche…</p>}
        {error && <p className="notice notice--bad">{error}</p>}
        {!busy && result && (
          <p className="fine searchpanel__note">
            {result.matches.length} résultat{result.matches.length > 1 ? 's' : ''} dans {groups.length} fichier{groups.length > 1 ? 's' : ''}, {result.filesScanned} fichiers lus
            {result.truncated && ' (limite atteinte, affinez la recherche)'}.
          </p>
        )}
        {!result && !busy && !error && <p className="fine searchpanel__note">Entrée pour lancer. node_modules, .git, target, dist et build sont ignorés.</p>}
        <ul className="searchpanel__list">
          {groups.map(([path, matches]) => (
            <li key={path}>
              <p className="searchpanel__file" title={path}>{path}<span className="count">{matches.length}</span></p>
              <ul>
                {matches.map(m => (
                  <li key={m.line}>
                    <button type="button" className="tree__row searchpanel__hit" onClick={() => onOpen(m.path, m.line)}>
                      <span className="searchpanel__line">{m.line}</span>
                      <span className="tree__name">{m.text}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
