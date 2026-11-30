import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, FolderKanban, FolderOpen, GitBranch, Plus, Trash2 } from 'lucide-react';
import type { AgentTaskRecord, Conversation, Project, ProjectNote, ProjectStatus } from '@cookcode/database';
import type { WorkspaceRoot } from '@cookcode/code-execution';
import { Badge, EmptyState } from '@cookcode/ui-arc';
import { useApp } from '../state/store';
import { workspaces } from '../lib/workspace';
import { ModelPicker, type ModelRef } from '../components/ModelPicker';
import { Button, Dialog, Field, relativeTime } from '../components/ui';
import { STATUS_LABEL } from './workspace/AgentPanel';

const WS = 'ws_default';
const STATUS: Record<ProjectStatus, { label: string; tone: 'success' | 'warning' | 'neutral' }> = {
  active: { label: 'Actif', tone: 'success' },
  paused: { label: 'En pause', tone: 'warning' },
  archived: { label: 'Archivé', tone: 'neutral' },
};

function CreateProject({ onClose, onCreated }: { onClose(): void; onCreated(id: string): void }) {
  const { db, notify } = useApp();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState<string>();
  return (
    <Dialog title="Nouveau projet" onClose={onClose}>
      <form className="form" onSubmit={async e => {
        e.preventDefault();
        try {
          const id = await db.projects.create(WS, { name, description });
          await db.activity.record({ source: 'local', kind: 'project.created', title: `Projet créé : ${name.trim()}`, refType: 'project', refId: id });
          onCreated(id);
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          setError(/UNIQUE/i.test(msg) ? 'Un projet porte déjà ce nom.' : msg);
          notify(msg, 'error');
        }
      }}>
        <Field label="Nom" error={error}>{id => <input id={id} value={name} onChange={e => setName(e.target.value)} required maxLength={120} autoFocus />}</Field>
        <Field label="Description" hint="Facultatif.">{id => <textarea id={id} rows={3} value={description} onChange={e => setDescription(e.target.value)} />}</Field>
        <div className="dialog__actions">
          <Button variant="ghost" onClick={onClose}>Annuler</Button>
          <Button variant="primary" type="submit" disabled={!name.trim()}>Créer le projet</Button>
        </div>
      </form>
    </Dialog>
  );
}

function ProjectDetail({ project, onBack, onChanged }: { project: Project; onBack(): void; onChanged(): void }) {
  const { db, notify, setView, openConversation, openItem } = useApp();
  const [roots, setRoots] = useState<WorkspaceRoot[]>([]);
  const [notes, setNotes] = useState<ProjectNote[]>([]);
  const [convs, setConvs] = useState<Conversation[]>([]);
  const [tasks, setTasks] = useState<AgentTaskRecord[]>([]);
  const [note, setNote] = useState('');
  const [repo, setRepo] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const model: ModelRef | null = project.defaultProviderId && project.defaultModelId ? { providerId: project.defaultProviderId, modelId: project.defaultModelId } : null;

  const load = useCallback(async () => {
    const [r, n, c, t] = await Promise.all([workspaces.list().catch(() => []), db.notes.list(project.id), db.conversations.list(undefined, { projectId: project.id }), db.agentTasks.list({ projectId: project.id, limit: 20 })]);
    setRoots(r);
    setNotes(n);
    setConvs(c);
    setTasks(t);
  }, [db, project.id]);
  useEffect(() => void load(), [load]);

  const run = async (fn: () => Promise<unknown>) => {
    try {
      await fn();
      onChanged();
      await load();
    } catch (e) {
      notify(e instanceof Error ? e.message : String(e), 'error');
    }
  };

  const linkFolder = async (value: string) => {
    if (value === '__open') {
      const root = await workspaces.pick().catch(e => (notify(String(e instanceof Error ? e.message : e), 'error'), null));
      if (root) await run(() => db.projects.update(project.id, { workspaceRef: root.id }));
      return;
    }
    await run(() => db.projects.update(project.id, { workspaceRef: value || null }));
  };

  const folder = roots.find(r => r.id === project.workspaceRef);
  return (
    <div className="page" aria-labelledby="project-title">
      <button type="button" className="textlink page__back" onClick={onBack}><ArrowLeft size={14} aria-hidden="true" />Tous les projets</button>
      <header className="page__head">
        <div>
          <h1 id="project-title" className="page__title">{project.name}</h1>
          <p className="page__subtitle">{project.description || 'Aucune description.'}</p>
        </div>
        <div className="page__actions">
          <select value={project.status} aria-label="Statut du projet" onChange={e => void run(() => db.projects.update(project.id, { status: e.target.value as ProjectStatus }))}>
            {(Object.keys(STATUS) as ProjectStatus[]).map(s => <option key={s} value={s}>{STATUS[s].label}</option>)}
          </select>
          {folder && <Button variant="primary" onClick={() => setView('workspace')}><FolderOpen size={15} aria-hidden="true" />Ouvrir l’espace de développement</Button>}
        </div>
      </header>

      <div className="detail-grid">
        <section className="panel" aria-label="Réglages du projet">
          <header className="panel__head"><h2>Réglages</h2></header>
          <div className="panel__body form">
            <Field label="Dossier local" hint={folder ? folder.root : 'Le dossier ouvert dans l’espace de développement pour ce projet.'}>
              {id => (
                <select id={id} value={project.workspaceRef ?? ''} onChange={e => void linkFolder(e.target.value)}>
                  <option value="">Aucun dossier</option>
                  {roots.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
                  <option value="__open">Ouvrir un autre dossier…</option>
                </select>
              )}
            </Field>
            <div className="field">
              <span className="field__label">Modèle par défaut</span>
              <ModelPicker value={model} onChange={m => void run(() => db.projects.update(project.id, { defaultProviderId: m.providerId, defaultModelId: m.modelId }))} placeholder="Choisir un modèle" />
              <span className="field__hint">Proposé à l’agent et aux nouvelles conversations du projet.</span>
            </div>
            <div className="field">
              <span className="field__label">Dépôts GitHub</span>
              {project.repositories.length > 0 && (
                <ul className="manual__list">
                  {project.repositories.map(r => (
                    <li key={r}><GitBranch size={12} aria-hidden="true" /><button type="button" className="link" onClick={() => openItem('github', r)} title="Ouvrir dans GitHub Center"><code>{r}</code></button><button type="button" aria-label={`Retirer ${r}`} onClick={() => void run(() => db.projects.setRepository(project.id, r, false))}>×</button></li>
                  ))}
                </ul>
              )}
              <form className="row" onSubmit={e => { e.preventDefault(); if (repo.trim()) void run(() => db.projects.setRepository(project.id, repo.trim(), true)).then(() => setRepo('')); }}>
                <input value={repo} onChange={e => setRepo(e.target.value)} placeholder="proprietaire/depot" aria-label="Dépôt GitHub à associer" spellCheck={false} style={{ flex: 1, width: 'auto' }} />
                <Button size="sm" type="submit" disabled={!/^[\w.-]+\/[\w.-]+$/.test(repo.trim())}>Associer</Button>
              </form>
            </div>
            <footer className="row">
              {confirmDelete ? (
                <>
                  <span className="pcard__warn">Supprimer le projet, ses notes et ses tâches ? Les conversations sont conservées.</span>
                  <Button size="sm" variant="ghost" onClick={() => setConfirmDelete(false)}>Annuler</Button>
                  <Button size="sm" variant="danger" onClick={() => void db.projects.delete(project.id).then(() => { onChanged(); onBack(); })}>Supprimer</Button>
                </>
              ) : (
                <Button size="sm" variant="ghost" onClick={() => setConfirmDelete(true)}><Trash2 size={13} aria-hidden="true" />Supprimer le projet</Button>
              )}
            </footer>
          </div>
        </section>

        <section className="panel" aria-label="Notes">
          <header className="panel__head"><h2>Notes</h2></header>
          <div className="panel__body">
            <form className="notecompose" onSubmit={e => { e.preventDefault(); void run(() => db.notes.add(project.id, note)).then(() => setNote('')); }}>
              <textarea rows={3} value={note} onChange={e => setNote(e.target.value)} placeholder="Décision, piste, à faire…" aria-label="Nouvelle note" />
              <Button size="sm" type="submit" disabled={!note.trim()}>Ajouter la note</Button>
            </form>
            {notes.length === 0 ? <p className="fine">Aucune note.</p> : (
              <ul className="notes">
                {notes.map(n => (
                  <li key={n.id}>
                    <p>{n.content}</p>
                    <span className="row-item__meta">{relativeTime(n.updatedAt)}</span>
                    <button type="button" className="iconbtn iconbtn--sm" aria-label="Supprimer la note" onClick={() => void run(() => db.notes.delete(n.id))}><Trash2 size={13} /></button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        <section className="panel" aria-label="Tâches de l’agent">
          <header className="panel__head"><h2>Tâches de l’agent</h2></header>
          <div className="panel__body">
            {tasks.length === 0 ? <p className="fine">Aucune tâche lancée pour ce projet.</p> : (
              <ul className="rows">
                {tasks.map(t => (
                  <li key={t.id} className="row-item">
                    <span className="row-item__main"><span className="row-item__title">{t.title}</span><span className="row-item__meta">{t.providerName}, {t.modelId}, {relativeTime(t.createdAt)}</span></span>
                    <Badge tone={STATUS_LABEL[t.status].tone} size="sm" dot>{STATUS_LABEL[t.status].label}</Badge>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        <section className="panel" aria-label="Conversations du projet">
          <header className="panel__head"><h2>Conversations</h2></header>
          <div className="panel__body">
            {convs.length === 0 ? <p className="fine">Aucune conversation rattachée. Rattachez-en depuis les paramètres d’une conversation.</p> : (
              <ul className="rows">
                {convs.map(c => (
                  <li key={c.id}><button type="button" className="row-item row-item--button" onClick={() => openConversation(c.id)}><span className="row-item__main"><span className="row-item__title">{c.title}</span><span className="row-item__meta">{relativeTime(c.updatedAt)}</span></span></button></li>
                ))}
              </ul>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}

export function ProjectsView() {
  const { db, focus } = useApp();
  const [projects, setProjects] = useState<Project[] | null>(null);
  const [roots, setRoots] = useState<WorkspaceRoot[]>([]);
  const [selected, setSelected] = useState<string | null>(focus?.view === 'projects' ? focus.id : null);
  useEffect(() => {
    if (focus?.view === 'projects') setSelected(focus.id);
  }, [focus]);
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    const [p, r] = await Promise.all([db.projects.list(WS), workspaces.list().catch(() => [])]);
    setProjects(p);
    setRoots(r);
  }, [db]);
  useEffect(() => void load(), [load]);

  const current = projects?.find(p => p.id === selected);
  if (current) return <ProjectDetail project={current} onBack={() => setSelected(null)} onChanged={() => void load()} />;

  return (
    <div className="page" aria-labelledby="projects-title">
      <header className="page__head">
        <div>
          <h1 id="projects-title" className="page__title">Projets</h1>
          <p className="page__subtitle">Regroupez un dossier local, des dépôts GitHub, un modèle par défaut, des notes et les tâches de l’agent.</p>
        </div>
        <div className="page__actions">
          <Button variant="primary" onClick={() => setCreating(true)}><Plus size={15} aria-hidden="true" />Nouveau projet</Button>
        </div>
      </header>
      {projects === null ? (
        <div className="skeleton-list" aria-busy="true">{[0, 1, 2].map(i => <span key={i} />)}</div>
      ) : projects.length === 0 ? (
        <div className="page__empty">
          <EmptyState icon={<FolderKanban size={24} strokeWidth={1.6} />} title="Aucun projet" description="Créez un projet pour relier un dossier de code, ses dépôts et vos conversations." action={<Button variant="primary" onClick={() => setCreating(true)}>Nouveau projet</Button>} />
        </div>
      ) : (
        <div className="pcards">
          {projects.map(p => {
            const folder = roots.find(r => r.id === p.workspaceRef);
            return (
              <button key={p.id} type="button" className="pcard pcard--button" onClick={() => setSelected(p.id)}>
                <div className="pcard__head">
                  <span className="projectmark" aria-hidden="true"><FolderKanban size={18} /></span>
                  <div className="pcard__title"><h3>{p.name}</h3><span className="pcard__host">{folder ? folder.root : 'Aucun dossier lié'}</span></div>
                  <Badge tone={STATUS[p.status].tone} size="sm" dot>{STATUS[p.status].label}</Badge>
                </div>
                {p.description && <p className="pcard__desc">{p.description}</p>}
                <dl className="pcard__facts">
                  <div><dt>Dépôts</dt><dd>{p.repositories.length}</dd></div>
                  <div><dt>Modèle</dt><dd className="mono-cell">{p.defaultModelId ?? '—'}</dd></div>
                  <div><dt>Mis à jour</dt><dd>{relativeTime(p.updatedAt)}</dd></div>
                </dl>
              </button>
            );
          })}
        </div>
      )}
      {creating && <CreateProject onClose={() => setCreating(false)} onCreated={id => { setCreating(false); void load().then(() => setSelected(id)); }} />}
    </div>
  );
}
