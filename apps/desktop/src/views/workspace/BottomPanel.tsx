import { useRef, useState } from 'react';
import { CircleAlert, Play, Square, Trash2, TriangleAlert } from 'lucide-react';
import { parseDiagnostics, type Diagnostic, type ExecHandle, type GitStatus } from '@cookcode/code-execution';
import { nativeWorkspace } from '../../lib/workspace';

interface Run {
  id: string;
  command: string;
  output: string;
  status: 'running' | 'done' | 'refused' | 'error';
  code?: number | null;
  durationMs?: number;
  handle?: ExecHandle;
  diagnostics?: Diagnostic[];
}

/** Path relative to the workspace root, or null when it points outside. */
function toRelative(path: string, root: string): string | null {
  const p = path.replace(/\\/g, '/').replace(/^\.\//, '');
  const r = root.replace(/\\/g, '/').replace(/\/$/, '');
  if (p.startsWith(`${r}/`)) return p.slice(r.length + 1);
  if (/^(?:[A-Za-z]:)?\//.test(p) || p.split('/').includes('..')) return null;
  return p;
}

/** Splits "pnpm test --watch=false" into program + args (no shell semantics). */
export function splitCommand(line: string): { program: string; args: string[] } | null {
  const parts: string[] = [];
  let cur = '';
  let quote: '"' | "'" | null = null;
  for (const ch of line.trim()) {
    if (quote) {
      if (ch === quote) quote = null;
      else cur += ch;
    } else if (ch === '"' || ch === "'") quote = ch;
    else if (/\s/.test(ch)) {
      if (cur) parts.push(cur);
      cur = '';
    } else cur += ch;
  }
  if (cur) parts.push(cur);
  if (!parts.length || quote) return null;
  return { program: parts[0]!, args: parts.slice(1) };
}

export function BottomPanel({ workspaceId, root, git, onGitRefresh, onOpen }: { workspaceId: string; root: string; git: GitStatus | null; onGitRefresh(): void; onOpen(path: string, line: number): void }) {
  const [tab, setTab] = useState<'commands' | 'problems' | 'git'>('commands');
  const [line, setLine] = useState('');
  const [runs, setRuns] = useState<Run[]>([]);
  const counter = useRef(0);
  const outRef = useRef<HTMLDivElement>(null);

  const patch = (id: string, fn: (r: Run) => Run) => setRuns(rs => rs.map(r => (r.id === id ? fn(r) : r)));

  const run = () => {
    const parsed = splitCommand(line);
    if (!parsed) return;
    const id = `r${++counter.current}`;
    const handle = nativeWorkspace.exec({ workspaceId, ...parsed }, e => {
      if (e.type === 'stdout' || e.type === 'stderr') {
        patch(id, r => ({ ...r, output: (r.output + e.data).slice(-200_000) }));
        requestAnimationFrame(() => outRef.current?.scrollTo({ top: outRef.current.scrollHeight }));
      }
      if (e.type === 'exited') patch(id, r => ({ ...r, status: 'done', code: e.code, durationMs: e.durationMs, diagnostics: parseDiagnostics(r.output) }));
    });
    setRuns(rs => [{ id, command: line.trim(), output: '', status: 'running' as const, handle }, ...rs].slice(0, 20));
    handle.done.catch(err => {
      const msg = err instanceof Error ? err.message : String(err);
      patch(id, r => ({ ...r, status: /refus/i.test(msg) ? 'refused' : 'error', output: r.output + (r.output ? '\n' : '') + msg }));
    });
    setLine('');
    onGitRefresh();
  };

  const current = runs[0];
  // Problems come from the most recent finished command; nothing is analysed in the background.
  const source = runs.find(r => r.status === 'done');
  const problems = source?.diagnostics ?? [];
  const errors = problems.filter(d => d.severity === 'error').length;
  return (
    <section className="bottompanel" aria-label="Panneau inférieur">
      <div className="bottompanel__tabs" role="tablist">
        <button type="button" role="tab" aria-selected={tab === 'commands'} className={tab === 'commands' ? 'is-on' : ''} onClick={() => setTab('commands')}>Commandes</button>
        <button type="button" role="tab" aria-selected={tab === 'problems'} className={tab === 'problems' ? 'is-on' : ''} onClick={() => setTab('problems')}>
          Problèmes {problems.length > 0 && <span className={`count ${errors ? 'count--danger' : ''}`}>{problems.length}</span>}
        </button>
        <button type="button" role="tab" aria-selected={tab === 'git'} className={tab === 'git' ? 'is-on' : ''} onClick={() => setTab('git')}>
          Git {git?.isRepo && git.files.length > 0 && <span className="count">{git.files.length}</span>}
        </button>
        <span className="spacer" />
        {tab === 'commands' && runs.length > 0 && (
          <button type="button" className="iconbtn iconbtn--sm" aria-label="Effacer l’historique" data-tooltip="Effacer" onClick={() => setRuns(rs => rs.filter(r => r.status === 'running'))}>
            <Trash2 size={13} />
          </button>
        )}
      </div>
      {tab === 'commands' ? (
        <div className="bottompanel__body">
          <form className="cmdline" onSubmit={e => { e.preventDefault(); run(); }}>
            <span className="cmdline__prompt" aria-hidden="true">›</span>
            <input value={line} onChange={e => setLine(e.target.value)} placeholder="ex. pnpm test" aria-label="Commande à exécuter" spellCheck={false} />
            <button type="submit" className="btn btn--sm btn--secondary" disabled={!splitCommand(line)}><Play size={13} aria-hidden="true" />Exécuter</button>
          </form>
          <div className="cmdout" ref={outRef} aria-live="polite">
            {!current ? (
              <p className="fine">Les commandes s’exécutent dans le dossier du projet, sans shell (pas de pipes ni de &amp;&amp;), avec un environnement réduit. Chaque exécution demande une confirmation.</p>
            ) : (
              runs.map(r => (
                <div key={r.id} className="cmdrun">
                  <div className="cmdrun__head">
                    <code>{r.command}</code>
                    <span className={`cmdrun__status cmdrun__status--${r.status === 'done' ? (r.code === 0 ? 'ok' : 'bad') : r.status}`}>
                      {r.status === 'running' ? 'En cours' : r.status === 'refused' ? 'Refusée' : r.status === 'error' ? 'Erreur' : `Code ${r.code ?? '—'}, ${((r.durationMs ?? 0) / 1000).toFixed(1)} s`}
                    </span>
                    {r.status === 'running' && (
                      <button type="button" className="btn btn--sm btn--ghost" onClick={() => r.handle?.cancel()}><Square size={12} aria-hidden="true" />Arrêter</button>
                    )}
                  </div>
                  {r.output && <pre className="cmdrun__out">{r.output}</pre>}
                </div>
              ))
            )}
          </div>
        </div>
      ) : tab === 'problems' ? (
        <div className="bottompanel__body problems">
          {!source ? (
            <p className="fine">Lancez une commande de vérification (par exemple <code>pnpm typecheck</code>, <code>cargo check</code>, <code>npx eslint .</code>) : les erreurs et avertissements de sa sortie apparaîtront ici.</p>
          ) : problems.length === 0 ? (
            <p className="fine">Aucun problème reconnu dans la sortie de <code>{source.command}</code>{source.code !== 0 ? ' (la commande a pourtant échoué : consultez sa sortie dans l’onglet Commandes)' : ''}.</p>
          ) : (
            <>
              <p className="fine">D’après la sortie de <code>{source.command}</code> : {errors} erreur{errors > 1 ? 's' : ''}, {problems.length - errors} avertissement{problems.length - errors > 1 ? 's' : ''}.</p>
              <ul className="problems__list">
                {problems.map((d, i) => {
                  const rel = toRelative(d.path, root);
                  const body = (
                    <>
                      {d.severity === 'error' ? <CircleAlert size={13} className="problems__icon--error" aria-label="Erreur" /> : <TriangleAlert size={13} className="problems__icon--warning" aria-label="Avertissement" />}
                      <span className="problems__msg">{d.message}{d.code && <span className="problems__code"> {d.code}</span>}</span>
                      <span className="problems__loc">{rel ?? d.path}:{d.line}{d.column ? `:${d.column}` : ''}</span>
                    </>
                  );
                  return (
                    <li key={i}>
                      {rel ? <button type="button" className="problems__row" onClick={() => onOpen(rel, d.line)}>{body}</button> : <span className="problems__row" title="Fichier hors du dossier ouvert">{body}</span>}
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </div>
      ) : (
        <div className="bottompanel__body">
          {!git ? (
            <p className="fine">Lecture du statut Git…</p>
          ) : !git.isRepo ? (
            <p className="fine">Ce dossier n’est pas un dépôt Git.</p>
          ) : (
            <div className="gitpanel">
              <p>
                Branche <code>{git.branch ?? '—'}</code>
                {(git.ahead > 0 || git.behind > 0) && <span className="fine">, {git.ahead} en avance, {git.behind} en retard</span>}
                <button type="button" className="textlink gitpanel__refresh" onClick={onGitRefresh}>Actualiser</button>
              </p>
              {git.files.length === 0 ? <p className="fine">Aucune modification locale.</p> : (
                <ul>{git.files.map(f => <li key={f.path}><code className="gitpanel__code">{f.code.replace(/ /g, '·')}</code>{f.path}</li>)}</ul>
              )}
              <p className="fine">Lecture seule : CookCode n’exécute pas d’opérations Git d’écriture (commit, push) depuis ce panneau.</p>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
