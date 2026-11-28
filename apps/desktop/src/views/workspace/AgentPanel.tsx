import { useEffect, useMemo, useState } from 'react';
import { Bot, Check, CircleStop, FileSearch, FolderTree, ListChecks, MessageCircleQuestion, Play, SquareTerminal, X } from 'lucide-react';
import type { AgentEvent, CommandRequest, Proposal, TaskStatus } from '@cookcode/code-agent';
import type { AgentTaskRecord } from '@cookcode/database';
import { Badge, EmptyState } from '@cookcode/ui-arc';
import { useApp } from '../../state/store';
import { useAgents } from '../../state/agent';
import { ModelPicker, useModelLookup, type ModelRef } from '../../components/ModelPicker';
import { Markdown } from '../../components/Markdown';
import { ProviderMark, relativeTime } from '../../components/ui';

export const STATUS_LABEL: Record<TaskStatus, { label: string; tone: 'neutral' | 'info' | 'warning' | 'success' | 'danger' }> = {
  queued: { label: 'En attente', tone: 'neutral' },
  planning: { label: 'Planification', tone: 'info' },
  running: { label: 'En cours', tone: 'info' },
  waiting_approval: { label: 'Approbation requise', tone: 'warning' },
  completed: { label: 'Terminée', tone: 'success' },
  failed: { label: 'Échec', tone: 'danger' },
  cancelled: { label: 'Annulée', tone: 'neutral' },
};

function ProposalCard({ proposal, result, pending, onReview, onDecide }: { proposal: Proposal; result?: AgentEvent; pending: boolean; onReview(path: string): void; onDecide(approve: boolean, feedback?: string): void }) {
  const [feedback, setFeedback] = useState('');
  const totals = proposal.changes.reduce((a, c) => ({ add: a.add + c.added, del: a.del + c.removed }), { add: 0, del: 0 });
  const decision = result?.type === 'proposal_result' ? result : null;
  return (
    <div className={`agentcard ${pending ? 'is-pending' : ''}`}>
      <p className="agentcard__title"><ListChecks size={15} aria-hidden="true" />{proposal.summary}</p>
      <ul className="agentcard__files">
        {proposal.changes.map(c => (
          <li key={c.path}>
            <button type="button" className="agentcard__file" onClick={() => onReview(c.path)} title="Voir le diff dans l’éditeur">
              <span className={`agentcard__action agentcard__action--${c.action}`}>{c.action === 'create' ? '+' : c.action === 'delete' ? '−' : '~'}</span>
              <code>{c.path}</code>
              <span className="agentcard__stat"><span className="add">+{c.added}</span> <span className="del">−{c.removed}</span></span>
            </button>
          </li>
        ))}
      </ul>
      <p className="fine">{proposal.changes.length} fichier{proposal.changes.length > 1 ? 's' : ''}, +{totals.add} / −{totals.del} lignes. Cliquez un fichier pour relire le diff.</p>
      {pending ? (
        <div className="agentcard__decide">
          <input value={feedback} onChange={e => setFeedback(e.target.value)} placeholder="Commentaire en cas de refus (facultatif)" aria-label="Commentaire pour l’agent" />
          <div className="row">
            <button type="button" className="btn btn--sm btn--ghost" onClick={() => onDecide(false, feedback.trim() || undefined)}><X size={13} aria-hidden="true" />Refuser</button>
            <button type="button" className="btn btn--sm btn--primary" onClick={() => onDecide(true)}><Check size={13} aria-hidden="true" />Appliquer</button>
          </div>
          <p className="fine">« Appliquer » ouvre une confirmation du système avant toute écriture.</p>
        </div>
      ) : decision ? (
        <Badge tone={decision.decision === 'applied' ? 'success' : decision.decision === 'rejected' ? 'neutral' : 'danger'} size="sm" dot>
          {decision.decision === 'applied' ? 'Appliquées' : decision.decision === 'rejected' ? 'Refusées' : `Échec : ${decision.message ?? ''}`}
        </Badge>
      ) : null}
    </div>
  );
}

function CommandCard({ command, output, result, pending, onDecide }: { command: CommandRequest; output: string; result?: AgentEvent; pending: boolean; onDecide(approve: boolean, feedback?: string): void }) {
  const r = result?.type === 'command_result' ? result : null;
  return (
    <div className={`agentcard ${pending ? 'is-pending' : ''}`}>
      <p className="agentcard__title"><SquareTerminal size={15} aria-hidden="true" />Commande proposée</p>
      <code className="agentcard__cmd">{[command.program, ...command.args].join(' ')}</code>
      {command.reason && <p className="fine">{command.reason}</p>}
      {pending ? (
        <div className="row">
          <button type="button" className="btn btn--sm btn--ghost" onClick={() => onDecide(false)}><X size={13} aria-hidden="true" />Refuser</button>
          <button type="button" className="btn btn--sm btn--primary" onClick={() => onDecide(true)}><Play size={13} aria-hidden="true" />Exécuter</button>
        </div>
      ) : r ? (
        <Badge tone={r.decision === 'ran' ? (r.result?.code === 0 ? 'success' : 'warning') : r.decision === 'rejected' ? 'neutral' : 'danger'} size="sm" dot>
          {r.decision === 'ran' ? `Code de sortie ${r.result?.code ?? '—'}` : r.decision === 'rejected' ? 'Refusée' : `Échec : ${r.message ?? ''}`}
        </Badge>
      ) : null}
      {(output || r?.result?.output) && <pre className="agentcard__out">{(output || r?.result?.output || '').slice(-6000)}</pre>}
    </div>
  );
}

/** Renders a task's events (live or from the journal). */
export function TaskTimeline({
  record,
  events,
  interactive,
  onReview,
}: {
  record: AgentTaskRecord;
  events: AgentEvent[];
  interactive: boolean;
  onReview(proposal: Proposal, path: string): void;
}) {
  const { decide, answer, cancel } = useAgents();
  const [reply, setReply] = useState('');
  const status = record.status;
  const results = useMemo(() => {
    const m = new Map<string, AgentEvent>();
    for (const e of events) if (e.type === 'proposal_result' || e.type === 'command_result') m.set(e.id, e);
    return m;
  }, [events]);
  const outputs = useMemo(() => {
    const m = new Map<string, string>();
    for (const e of events) if (e.type === 'command_output') m.set(e.id, (m.get(e.id) ?? '') + e.data);
    return m;
  }, [events]);
  const pendingQuestion = interactive && status === 'waiting_approval' && events.at(-1)?.type === 'question';
  const running = interactive && !['completed', 'failed', 'cancelled'].includes(status);

  return (
    <div className="timeline-agent">
      <header className="timeline-agent__head">
        <div>
          <p className="timeline-agent__title">{record.title}</p>
          <p className="fine">{record.providerName}, <code>{record.modelId}</code>, {relativeTime(record.createdAt)}</p>
        </div>
        <Badge tone={STATUS_LABEL[status].tone} size="sm" dot>{STATUS_LABEL[status].label}</Badge>
        {running && (
          <button type="button" className="btn btn--sm btn--ghost" onClick={() => cancel(record.id)}><CircleStop size={13} aria-hidden="true" />Annuler</button>
        )}
      </header>
      <p className="timeline-agent__prompt">{record.prompt}</p>
      <ol className="timeline-agent__events">
        {events.map((e, i) => {
          switch (e.type) {
            case 'model':
              return e.text ? <li key={i} className="tev tev--model"><Markdown text={e.text} /></li> : null;
            case 'plan':
              return (
                <li key={i} className="tev">
                  <p className="tev__label"><ListChecks size={14} aria-hidden="true" />Plan</p>
                  <ol className="tev__plan">{e.steps.map((s, j) => <li key={j}>{s}</li>)}</ol>
                </li>
              );
            case 'listed':
              return <li key={i} className="tev tev--quiet"><FolderTree size={13} aria-hidden="true" />Dossier lu : <code>{e.path || '.'}</code> ({e.entries.length} éléments)</li>;
            case 'read':
              return (
                <li key={i} className="tev tev--quiet">
                  <FileSearch size={13} aria-hidden="true" />Fichiers envoyés au modèle : {e.paths.map(p => <code key={p}>{p}</code>)}
                  {e.failed.length > 0 && <span className="bad"> ({e.failed.length} illisible{e.failed.length > 1 ? 's' : ''})</span>}
                </li>
              );
            case 'proposal': {
              const pending = interactive && status === 'waiting_approval' && !results.has(e.proposal.id);
              return (
                <li key={i} className="tev">
                  <ProposalCard proposal={e.proposal} {...(results.get(e.proposal.id) && { result: results.get(e.proposal.id)! })} pending={pending} onReview={path => onReview(e.proposal, path)} onDecide={(ok, fb) => decide(record.id, e.proposal.id, ok, fb)} />
                </li>
              );
            }
            case 'command': {
              const pending = interactive && status === 'waiting_approval' && !results.has(e.command.id);
              return (
                <li key={i} className="tev">
                  <CommandCard command={e.command} output={outputs.get(e.command.id) ?? ''} {...(results.get(e.command.id) && { result: results.get(e.command.id)! })} pending={pending} onDecide={(ok, fb) => decide(record.id, e.command.id, ok, fb)} />
                </li>
              );
            }
            case 'question':
              return <li key={i} className="tev"><p className="tev__label"><MessageCircleQuestion size={14} aria-hidden="true" />Question de l’agent</p><p>{e.text}</p></li>;
            case 'answer':
              return <li key={i} className="tev tev--quiet">Votre réponse : {e.text}</li>;
            case 'protocol_error':
              return <li key={i} className="tev tev--quiet">Réponse du modèle inexploitable, il est relancé ({e.error}).</li>;
            case 'done':
              return <li key={i} className="tev tev--done"><p className="tev__label"><Check size={14} aria-hidden="true" />Terminé</p>{e.summary && <Markdown text={e.summary} />}</li>;
            case 'error':
              return <li key={i} className="tev"><p className="notice notice--bad" role="alert"><strong>Échec</strong><span>{e.message}</span></p></li>;
            default:
              return null;
          }
        })}
        {(status === 'planning' || status === 'running') && interactive && <li className="tev tev--quiet"><span className="spinner spinner--xs" aria-hidden="true" />Le modèle travaille…</li>}
        {!interactive && record.error && !events.some(e => e.type === 'error') && <li className="tev"><p className="notice notice--bad"><strong>Échec</strong><span>{record.error}</span></p></li>}
      </ol>
      {pendingQuestion && (
        <form className="agentcard__decide" onSubmit={ev => { ev.preventDefault(); if (reply.trim()) { answer(record.id, reply.trim()); setReply(''); } }}>
          <input value={reply} onChange={ev => setReply(ev.target.value)} placeholder="Votre réponse à l’agent" aria-label="Réponse à l’agent" autoFocus />
          <button type="submit" className="btn btn--sm btn--primary" disabled={!reply.trim()}>Répondre</button>
        </form>
      )}
    </div>
  );
}

export function AgentPanel({
  workspaceId,
  workspaceName,
  projectId,
  defaultModel,
  onReview,
}: {
  workspaceId: string;
  workspaceName: string;
  projectId?: string;
  defaultModel?: ModelRef | null;
  onReview(proposal: Proposal, path: string): void;
}) {
  const { db, notify, providers } = useApp();
  const { live, start } = useAgents();
  const { provider: providerById } = useModelLookup();
  const [model, setModel] = useState<ModelRef | null>(defaultModel ?? null);
  const [prompt, setPrompt] = useState('');
  const [history, setHistory] = useState<AgentTaskRecord[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [stored, setStored] = useState<AgentEvent[]>([]);
  const [starting, setStarting] = useState(false);

  useEffect(() => {
    if (defaultModel) setModel(defaultModel);
  }, [defaultModel]);

  const liveHere = Object.values(live).filter(t => t.record.workspaceRef === workspaceId);
  useEffect(() => {
    void db.agentTasks.list({ workspaceRef: workspaceId, limit: 30 }).then(setHistory);
  }, [db, workspaceId, liveHere.length, liveHere.map(t => t.record.status).join()]);

  const current = selected ? (live[selected] ?? null) : null;
  useEffect(() => {
    if (!selected || live[selected]) return;
    void db.agentTasks.events(selected).then(evs => setStored(evs.map(e => e.payload as AgentEvent)));
  }, [db, selected, live]);

  const launch = async () => {
    const p = model ? providerById(model.providerId) : undefined;
    if (!p || !model || !prompt.trim()) return;
    setStarting(true);
    try {
      const id = await start({ workspaceId, workspaceName, provider: p, modelId: model.modelId, prompt: prompt.trim(), ...(projectId && { projectId }) });
      setSelected(id);
      setPrompt('');
    } catch (e) {
      notify(e instanceof Error ? e.message : String(e), 'error');
    } finally {
      setStarting(false);
    }
  };

  const record = current?.record ?? history.find(h => h.id === selected) ?? null;

  return (
    <section className="agentpanel" aria-label="Agent de code">
      <header className="agentpanel__head">
        <Bot size={16} aria-hidden="true" />
        <h2>Agent</h2>
        {selected && <button type="button" className="textlink" onClick={() => setSelected(null)}>Nouvelle tâche</button>}
      </header>
      {!record ? (
        <div className="agentpanel__body">
          {providers.length === 0 ? (
            <EmptyState icon={<Bot size={22} strokeWidth={1.6} />} title="Aucun fournisseur" description="Ajoutez un fournisseur d’IA pour confier des tâches à l’agent." />
          ) : (
            <form className="agentcompose" onSubmit={e => { e.preventDefault(); void launch(); }}>
              <ModelPicker value={model} onChange={setModel} placeholder="Modèle de l’agent" />
              <textarea value={prompt} onChange={e => setPrompt(e.target.value)} rows={5} placeholder="Décrivez la tâche : corriger un bug, ajouter un test, refactoriser un module…" aria-label="Tâche pour l’agent" onKeyDown={e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); void launch(); } }} />
              <button type="submit" className="btn btn--primary" disabled={!model || !prompt.trim() || starting}><Play size={14} aria-hidden="true" />Lancer la tâche</button>
              <p className="fine">L’agent lit les fichiers nécessaires et les envoie au fournisseur choisi. Il propose des modifications et des commandes : rien n’est écrit ni exécuté sans votre accord.</p>
            </form>
          )}
          {history.length > 0 && (
            <div className="taskhistory">
              <h3>Tâches de ce projet</h3>
              <ul>
                {history.map(t => {
                  const st = live[t.id]?.record.status ?? t.status;
                  const p = t.providerId ? providerById(t.providerId) : undefined;
                  return (
                    <li key={t.id}>
                      <button type="button" className="row-item row-item--button" onClick={() => setSelected(t.id)}>
                        {p ? <ProviderMark provider={p} modelId={t.modelId} size={20} /> : null}
                        <span className="row-item__main">
                          <span className="row-item__title">{t.title}</span>
                          <span className="row-item__meta">{relativeTime(t.createdAt)}</span>
                        </span>
                        <Badge tone={STATUS_LABEL[st].tone} size="sm" dot>{STATUS_LABEL[st].label}</Badge>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </div>
      ) : (
        <div className="agentpanel__body">
          <TaskTimeline record={record} events={current?.events ?? stored} interactive={!!current?.agent} onReview={onReview} />
        </div>
      )}
    </section>
  );
}
