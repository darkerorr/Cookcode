import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Bot, FolderOpen, GitBranch, PanelBottom, PanelLeft, PanelRight, Plus } from 'lucide-react';
import type { GitStatus, WorkspaceRoot } from '@cookcode/code-execution';
import type { Proposal } from '@cookcode/code-agent';
import { EmptyState } from '@cookcode/ui-arc';
import { useApp } from '../../state/store';
import { useAgents } from '../../state/agent';
import { nativeWorkspace, workspaces } from '../../lib/workspace';
import { Splitter, usePanelSize } from '../../components/Splitter';
import { Explorer } from './Explorer';
import { EditorArea, tabKey, type EditorTab } from './EditorArea';
import { AgentPanel } from './AgentPanel';
import { BottomPanel } from './BottomPanel';
import { SearchPanel } from './SearchPanel';
import type { ModelRef } from '../../components/ModelPicker';

const LAST_KEY = 'workspace.last';

export function WorkspaceView() {
  const { db, notify, setView } = useApp();
  const { live } = useAgents();
  const [roots, setRoots] = useState<WorkspaceRoot[] | null>(null);
  const [wsId, setWsId] = useState<string | null>(null);
  const [git, setGit] = useState<GitStatus | null>(null);
  const [tabs, setTabs] = useState<EditorTab[]>([]);
  const [active, setActive] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [leftMode, setLeftMode] = useState<'files' | 'search'>('files');
  const [reveal, setReveal] = useState<{ path: string; line: number; seq: number } | null>(null);
  const [panels, setPanels] = useState({ explorer: true, agent: true, bottom: true });
  const [project, setProject] = useState<{ id: string; model: ModelRef | null } | null>(null);
  const [left, setLeft] = usePanelSize('explorer', 260, 180, 520);
  const [right, setRight] = usePanelSize('agent', 420, 320, 720);
  const [bottom, setBottom] = usePanelSize('bottom', 220, 120, 520);

  const ws = roots?.find(r => r.id === wsId) ?? null;

  useEffect(() => {
    void Promise.all([workspaces.list(), db.settings.get<string | null>(LAST_KEY, null), db.settings.get('workspace.panels', panels)]).then(([list, last, saved]) => {
      setRoots(list);
      setPanels(saved);
      setWsId(list.find(r => r.id === last)?.id ?? list[0]?.id ?? null);
    }).catch(e => {
      setRoots([]);
      notify(e instanceof Error ? e.message : String(e), 'error');
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db]);

  // Project linked to this folder (defaults for the agent).
  useEffect(() => {
    if (!wsId) return setProject(null);
    void db.projects.list('ws_default').then(list => {
      const p = list.find(x => x.workspaceRef === wsId);
      setProject(p ? { id: p.id, model: p.defaultProviderId && p.defaultModelId ? { providerId: p.defaultProviderId, modelId: p.defaultModelId } : null } : null);
    });
  }, [db, wsId]);

  const refreshGit = useCallback(() => {
    if (!wsId) return;
    nativeWorkspace.gitStatus(wsId).then(setGit, () => setGit({ isRepo: false, ahead: 0, behind: 0, files: [] }));
  }, [wsId]);

  useEffect(() => {
    setTabs([]);
    setActive(null);
    setGit(null);
    if (wsId) {
      void db.settings.set(LAST_KEY, wsId);
      refreshGit();
    }
  }, [wsId, db, refreshGit]);

  // After the agent applied changes: refresh tree, git and clean open files.
  const appliedCount = useMemo(
    () => Object.values(live).filter(t => t.record.workspaceRef === wsId).reduce((n, t) => n + t.events.filter(e => e.type === 'proposal_result' && e.decision === 'applied').length, 0),
    [live, wsId],
  );
  const lastApplied = useRef(0);
  useEffect(() => {
    if (!wsId || appliedCount === lastApplied.current) return;
    lastApplied.current = appliedCount;
    setRefreshKey(k => k + 1);
    refreshGit();
    setTabs(ts => {
      for (const t of ts) {
        if (t.kind === 'file' && t.content === t.saved) {
          void nativeWorkspace.read(wsId, t.path).then(f => {
            if (f.content !== undefined) setTabs(cur => cur.map(c => (c.kind === 'file' && c.path === t.path && c.content === c.saved ? { ...c, content: f.content!, saved: f.content! } : c)));
          }, () => undefined);
        }
      }
      return ts;
    });
  }, [appliedCount, wsId, refreshGit]);

  const togglePanel = (k: keyof typeof panels) => {
    setPanels(p => {
      const next = { ...p, [k]: !p[k] };
      void db.settings.set('workspace.panels', next);
      return next;
    });
  };

  const openFolder = async () => {
    try {
      const root = await workspaces.pick();
      if (!root) return;
      setRoots(rs => (rs?.some(r => r.id === root.id) ? rs : [...(rs ?? []), root]));
      setWsId(root.id);
      void db.activity.record({ source: 'local', kind: 'workspace.opened', title: `Dossier ouvert : ${root.name}` });
    } catch (e) {
      notify(e instanceof Error ? e.message : String(e), 'error');
    }
  };

  const openFile = async (path: string, line?: number) => {
    if (!wsId) return;
    const key = `file:${path}`;
    if (line) setReveal(r => ({ path, line, seq: (r?.seq ?? 0) + 1 }));
    if (tabs.some(t => tabKey(t) === key)) return setActive(key);
    try {
      const f = await nativeWorkspace.read(wsId, path);
      setTabs(ts => [...ts, { kind: 'file', path, content: f.content ?? '', saved: f.content ?? '', binary: f.binary, tooLarge: f.tooLarge }]);
      setActive(key);
    } catch (e) {
      notify(e instanceof Error ? e.message : String(e), 'error');
    }
  };

  const save = async (path: string, content: string) => {
    if (!wsId) return;
    try {
      await nativeWorkspace.write(wsId, path, content);
      setTabs(ts => ts.map(t => (t.kind === 'file' && t.path === path ? { ...t, saved: content, content } : t)));
      refreshGit();
    } catch (e) {
      notify(`Enregistrement impossible : ${e instanceof Error ? e.message : String(e)}`, 'error');
    }
  };

  const close = (key: string) => {
    const t = tabs.find(x => tabKey(x) === key);
    if (t?.kind === 'file' && t.content !== t.saved) {
      notify(`${t.path} contient des modifications non enregistrées (Ctrl+S pour enregistrer).`, 'error');
      return;
    }
    const rest = tabs.filter(x => tabKey(x) !== key);
    setTabs(rest);
    if (active === key) setActive(rest.length ? tabKey(rest[rest.length - 1]!) : null);
  };

  const review = (proposal: Proposal, path: string) => {
    const c = proposal.changes.find(x => x.path === path);
    if (!c) return;
    const id = `${proposal.id}:${path}`;
    setTabs(ts => (ts.some(t => t.kind === 'diff' && t.id === id) ? ts : [...ts, { kind: 'diff', id, path, title: `${proposal.summary}, ${path}`, before: c.before, after: c.content ?? '' }]));
    setActive(`diff:${id}`);
  };

  if (roots === null) return <div className="page" aria-busy="true"><div className="skeleton-list">{[0, 1, 2].map(i => <span key={i} />)}</div></div>;

  if (!ws) {
    return (
      <div className="page" aria-labelledby="ws-title">
        <header className="page__head">
          <div>
            <h1 id="ws-title" className="page__title">Espace de développement</h1>
            <p className="page__subtitle">Ouvrez un dossier de projet pour l’explorer, modifier le code et confier des tâches à l’agent.</p>
          </div>
        </header>
        <div className="page__empty">
          <EmptyState
            icon={<FolderOpen size={24} strokeWidth={1.6} />}
            title="Aucun dossier ouvert"
            description="CookCode n’accède qu’aux dossiers que vous choisissez ici. Les modifications et les commandes demandent toujours votre confirmation."
            action={<button type="button" className="btn btn--primary btn--md" onClick={() => void openFolder()}><FolderOpen size={16} aria-hidden="true" />Ouvrir un dossier</button>}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="ide">
      <header className="ide__bar">
        <label className="ide__ws">
          <FolderOpen size={15} aria-hidden="true" />
          <select value={ws.id} onChange={e => (e.target.value === '__open' ? void openFolder() : setWsId(e.target.value))} aria-label="Dossier de projet">
            {roots.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
            <option value="__open">Ouvrir un dossier…</option>
          </select>
        </label>
        <span className="ide__path" title={ws.root}>{ws.root}</span>
        {git?.isRepo && (
          <span className="ide__branch" title="Branche Git">
            <GitBranch size={13} aria-hidden="true" />
            {git.branch}
            {git.files.length > 0 && <span className="count">{git.files.length} modif.</span>}
          </span>
        )}
        <span className="spacer" />
        {!project && (
          <button type="button" className="btn btn--sm btn--ghost" onClick={() => setView('projects')}><Plus size={13} aria-hidden="true" />Associer à un projet</button>
        )}
        <div className="ide__toggles" role="group" aria-label="Panneaux">
          <button type="button" className={`iconbtn ${panels.explorer ? 'is-on' : ''}`} aria-pressed={panels.explorer} aria-label="Explorateur" data-tooltip="Explorateur" onClick={() => togglePanel('explorer')}><PanelLeft size={16} /></button>
          <button type="button" className={`iconbtn ${panels.bottom ? 'is-on' : ''}`} aria-pressed={panels.bottom} aria-label="Panneau inférieur" data-tooltip="Commandes et Git" onClick={() => togglePanel('bottom')}><PanelBottom size={16} /></button>
          <button type="button" className={`iconbtn ${panels.agent ? 'is-on' : ''}`} aria-pressed={panels.agent} aria-label="Agent" data-tooltip="Agent" onClick={() => togglePanel('agent')}><PanelRight size={16} /></button>
        </div>
      </header>
      <div className="ide__main">
        {panels.explorer && (
          <>
            <aside className="ide__left" style={{ width: left }}>
              <div className="ide__lefttabs" role="tablist" aria-label="Panneau gauche">
                <button type="button" role="tab" aria-selected={leftMode === 'files'} className={leftMode === 'files' ? 'is-on' : ''} onClick={() => setLeftMode('files')}>Fichiers</button>
                <button type="button" role="tab" aria-selected={leftMode === 'search'} className={leftMode === 'search' ? 'is-on' : ''} onClick={() => setLeftMode('search')}>Rechercher</button>
              </div>
              {leftMode === 'files' ? (
                <Explorer workspaceId={ws.id} git={git} activePath={active?.startsWith('file:') ? active.slice(5) : null} onOpen={p => void openFile(p)} refreshKey={refreshKey} />
              ) : (
                <SearchPanel key={ws.id} workspaceId={ws.id} onOpen={(p, line) => void openFile(p, line)} />
              )}
            </aside>
            <Splitter orientation="vertical" edge="left" size={left} min={180} max={520} onResize={setLeft} label="Largeur de l’explorateur" />
          </>
        )}
        <div className="ide__center">
          <div className="ide__editor">
            <EditorArea
              tabs={tabs}
              active={active}
              onActivate={setActive}
              onClose={close}
              onChange={(path, content) => setTabs(ts => ts.map(t => (t.kind === 'file' && t.path === path ? { ...t, content } : t)))}
              onSave={(path, content) => void save(path, content)}
              reveal={reveal}
            />
          </div>
          {panels.bottom && (
            <>
              <Splitter orientation="horizontal" edge="bottom" size={bottom} min={120} max={520} onResize={setBottom} label="Hauteur du panneau inférieur" />
              <div className="ide__bottom" style={{ height: bottom }}>
                <BottomPanel workspaceId={ws.id} root={ws.root} git={git} onGitRefresh={refreshGit} onOpen={(p, line) => void openFile(p, line)} />
              </div>
            </>
          )}
        </div>
        {panels.agent && (
          <>
            <Splitter orientation="vertical" edge="right" size={right} min={320} max={720} onResize={setRight} label="Largeur du panneau de l’agent" />
            <aside className="ide__right" style={{ width: right }}>
              <AgentPanel workspaceId={ws.id} workspaceName={ws.name} {...(project && { projectId: project.id })} defaultModel={project?.model ?? null} onReview={review} />
            </aside>
          </>
        )}
      </div>
      {!panels.agent && Object.values(live).some(t => t.record.workspaceRef === ws.id && t.record.status === 'waiting_approval') && (
        <button type="button" className="ide__pending" onClick={() => togglePanel('agent')}><Bot size={14} aria-hidden="true" />Une tâche attend votre approbation</button>
      )}
    </div>
  );
}
