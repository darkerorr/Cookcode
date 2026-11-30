import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Conversation, Project, StoredMessage } from '@cookcode/database';
import { ERROR_KIND_LABELS, type GenerationParams, type ProviderErrorKind } from '@cookcode/shared';
import { useApp } from '../state/store';
import { Button, Dialog, Empty, Field, Icon, ProviderMark, relativeTime } from '../components/ui';
import { ModelPicker, useModelLookup, type ModelRef } from '../components/ModelPicker';
import { Markdown } from '../components/Markdown';
import { Menu } from '../components/menu';
import { saveExport } from '../lib/native';
import { exportConversation, exportFileName, type ExportFormat } from '@cookcode/chat-engine';
import { Download } from 'lucide-react';
import { Welcome } from './Welcome';

const LAST_MODEL_KEY = 'chat.lastModel';

function useConversations(mode: Conversation['mode']) {
  const { db, chat } = useApp();
  const [list, setList] = useState<Conversation[]>([]);
  const [search, setSearch] = useState('');
  const [projectId, setProjectId] = useState('');
  const [projects, setProjects] = useState<Project[]>([]);
  const reload = useCallback(async () => {
    setList((await db.conversations.list(search, projectId ? { projectId } : {})).filter(c => c.mode === mode));
  }, [db, search, mode, projectId]);
  useEffect(() => void reload(), [reload]);
  useEffect(() => void db.projects.list('ws_default').then(setProjects), [db]);
  useEffect(() => chat.subscribe(e => e.type === 'conversation' && void reload()), [chat, reload]);
  return { list, search, setSearch, reload, projectId, setProjectId, projects };
}

/** Live messages of one conversation: DB state merged with streaming events. */
export function useMessages(conversationId: string | null) {
  const { db, chat } = useApp();
  const [messages, setMessages] = useState<StoredMessage[]>([]);
  const reload = useCallback(async () => {
    setMessages(conversationId ? await db.messages.list(conversationId) : []);
  }, [db, conversationId]);
  useEffect(() => void reload(), [reload]);
  useEffect(
    () =>
      chat.subscribe(e => {
        if (e.type === 'conversation' && e.conversationId === conversationId) void reload();
        if (e.type === 'message' && e.message.conversationId === conversationId) {
          setMessages(prev => {
            const i = prev.findIndex(m => m.id === e.message.id);
            if (i === -1) return [...prev, e.message].sort((a, b) => a.seq - b.seq);
            const next = prev.slice();
            next[i] = e.message;
            return next;
          });
        }
      }),
    [chat, conversationId, reload],
  );
  return { messages, reload };
}

export function ConversationList({
  mode,
  activeId,
  onSelect,
  onNew,
}: {
  mode: Conversation['mode'];
  activeId: string | null;
  onSelect(id: string | null): void;
  onNew(): void;
}) {
  const { db, notify } = useApp();
  const { list, search, setSearch, reload, projectId, setProjectId, projects } = useConversations(mode);
  const projectName = new Map(projects.map(p => [p.id, p.name]));
  const [renaming, setRenaming] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  return (
    <aside className="column glass" aria-label="Conversations">
      <div className="column__head">
        <h2>{mode === 'chat' ? 'Conversations' : 'Comparaisons'}</h2>
        <Button size="sm" variant="primary" onClick={onNew}><Icon name="plus" size={16} />Nouvelle</Button>
      </div>
      <label className="search">
        <Icon name="search" size={16} />
        <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Titre ou contenu" aria-label="Rechercher dans les conversations" />
      </label>
      {projects.length > 0 && (
        <select className="convlist__project" value={projectId} onChange={e => setProjectId(e.target.value)} aria-label="Filtrer par projet">
          <option value="">Tous les projets</option>
          {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      )}
      <ul className="convlist">
        {list.map(c => (
          <li key={c.id} className={c.id === activeId ? 'is-active' : ''}>
            {renaming === c.id ? (
              <input
                className="convlist__rename"
                defaultValue={c.title}
                autoFocus
                aria-label="Nouveau titre"
                onKeyDown={e => {
                  if (e.key === 'Enter') e.currentTarget.blur();
                  if (e.key === 'Escape') setRenaming(null);
                }}
                onBlur={async e => {
                  await db.conversations.update(c.id, { title: e.currentTarget.value });
                  setRenaming(null);
                  await reload();
                }}
              />
            ) : (
              <button type="button" className="convlist__item" onClick={() => onSelect(c.id)} onDoubleClick={() => setRenaming(c.id)}>
                <span className="convlist__title">{c.pinned && <Icon name="pin" size={13} />}{c.title}</span>
                <span className="convlist__time">{c.projectId && projectName.has(c.projectId) && <span className="convlist__proj">{projectName.get(c.projectId)}</span>}{relativeTime(c.updatedAt)}</span>
              </button>
            )}
            {confirmDelete === c.id ? (
              <span className="convlist__confirm">
                <Button size="sm" variant="danger" onClick={async () => {
                  await db.conversations.delete(c.id);
                  setConfirmDelete(null);
                  if (activeId === c.id) onSelect(null);
                  await reload();
                  notify('Conversation supprimée.');
                }}>Supprimer</Button>
                <Button size="sm" variant="ghost" onClick={() => setConfirmDelete(null)}>Annuler</Button>
              </span>
            ) : (
              <span className="convlist__actions">
                <button type="button" aria-label={c.pinned ? 'Désépingler' : 'Épingler'} title={c.pinned ? 'Désépingler' : 'Épingler'} onClick={async () => { await db.conversations.update(c.id, { pinned: !c.pinned }); await reload(); }}><Icon name="pin" size={14} /></button>
                <button type="button" aria-label="Renommer" title="Renommer" onClick={() => setRenaming(c.id)}><Icon name="edit" size={14} /></button>
                <button type="button" aria-label="Supprimer" title="Supprimer" onClick={() => setConfirmDelete(c.id)}><Icon name="trash" size={14} /></button>
              </span>
            )}
          </li>
        ))}
        {list.length === 0 && <li className="convlist__empty">{search || projectId ? 'Aucun résultat.' : 'Aucune conversation pour le moment.'}</li>}
      </ul>
    </aside>
  );
}

function errorLabel(kind: string): string {
  return ERROR_KIND_LABELS[kind as ProviderErrorKind] ?? ERROR_KIND_LABELS.unknown;
}

export function MessageView({
  message,
  onRegenerate,
  onEdit,
  running,
  onStop,
}: {
  message: StoredMessage;
  onRegenerate?: () => void;
  onEdit?: (text: string) => void;
  running: boolean;
  onStop?: () => void;
}) {
  const { provider } = useModelLookup();
  const [copied, setCopied] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(message.content);
  const p = message.providerId ? provider(message.providerId) : undefined;

  if (message.role === 'user') {
    return (
      <article className="msg msg--user">
        {editing ? (
          <div className="msg__edit">
            <textarea value={draft} onChange={e => setDraft(e.target.value)} rows={Math.min(10, draft.split('\n').length + 1)} aria-label="Modifier le message" autoFocus />
            <div className="row">
              <Button size="sm" variant="primary" onClick={() => { setEditing(false); onEdit?.(draft); }} disabled={!draft.trim()}>Renvoyer</Button>
              <Button size="sm" variant="ghost" onClick={() => { setEditing(false); setDraft(message.content); }}>Annuler</Button>
            </div>
          </div>
        ) : (
          <>
            <div className="msg__bubble">{message.content}</div>
            {onEdit && (
              <div className="msg__tools">
                <button type="button" onClick={() => setEditing(true)} title="Modifier et renvoyer"><Icon name="edit" size={14} />Modifier</button>
              </div>
            )}
          </>
        )}
      </article>
    );
  }

  return (
    <article className={`msg msg--assistant msg--${message.status}`} aria-busy={running}>
      <header className="msg__head">
        {p ? <ProviderMark provider={p} modelId={message.modelId} size={20} /> : <span className="mark mark--ghost" />}
        <span className="msg__model">{message.modelId ?? 'Modèle'}</span>
        <span className="msg__provider">{message.providerName}</span>
        {message.usage && (message.usage.inputTokens || message.usage.outputTokens) ? (
          <span className="msg__usage" title="Tokens rapportés par le fournisseur">
            {message.usage.inputTokens ?? '?'} entrée / {message.usage.outputTokens ?? '?'} sortie
          </span>
        ) : null}
      </header>
      {message.reasoning && (
        <details className="msg__reasoning" open={running && !message.content}>
          <summary>Raisonnement</summary>
          <div className="msg__reasoning-text">{message.reasoning}</div>
        </details>
      )}
      {message.content ? <Markdown text={message.content} /> : running ? <div className="typing" aria-label="Génération en cours"><span /><span /><span /></div> : null}
      {message.status === 'error' && message.error && (
        <div className="msg__error" role="alert">
          <strong>{errorLabel(message.error.kind)}</strong>
          <span>{message.error.message}</span>
        </div>
      )}
      {message.status === 'cancelled' && <p className="msg__note">Génération arrêtée.</p>}
      {message.finishReason === 'length' && <p className="msg__note">Réponse tronquée : limite de tokens atteinte.</p>}
      {message.finishReason === 'content_filter' && <p className="msg__note">Réponse interrompue par le filtre du fournisseur.</p>}
      <div className="msg__tools">
        {running ? (
          <button type="button" onClick={onStop}><Icon name="stop" size={14} />Arrêter</button>
        ) : (
          <>
            {message.content && (
              <button type="button" onClick={() => void navigator.clipboard.writeText(message.content).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); })}>
                <Icon name={copied ? 'check' : 'copy'} size={14} />{copied ? 'Copié' : 'Copier'}
              </button>
            )}
            {onRegenerate && <button type="button" onClick={onRegenerate}><Icon name="refresh" size={14} />Régénérer</button>}
          </>
        )}
      </div>
    </article>
  );
}

export function Composer({ disabled, busy, onSend, onStop, placeholder }: { disabled?: boolean; busy: boolean; onSend(text: string): void; onStop(): void; placeholder: string }) {
  const [text, setText] = useState('');
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 260)}px`;
  }, [text]);
  const send = () => {
    if (!text.trim() || disabled || busy) return;
    onSend(text);
    setText('');
  };
  return (
    <div className="composer glass">
      <textarea
        ref={ref}
        value={text}
        rows={1}
        onChange={e => setText(e.target.value)}
        placeholder={placeholder}
        aria-label="Message"
        disabled={disabled}
        onKeyDown={e => {
          if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            send();
          }
        }}
      />
      {busy ? (
        <Button variant="secondary" onClick={onStop} aria-label="Arrêter la génération"><Icon name="stop" size={16} />Arrêter</Button>
      ) : (
        <Button variant="primary" onClick={send} disabled={disabled || !text.trim()} aria-label="Envoyer"><Icon name="send" size={16} />Envoyer</Button>
      )}
    </div>
  );
}

function SettingsDialog({ conversation, onClose, onSaved }: { conversation: Conversation; onClose(): void; onSaved(): void }) {
  const { db } = useApp();
  const [system, setSystem] = useState(conversation.systemPrompt ?? '');
  const [projectId, setProjectId] = useState(conversation.projectId ?? '');
  const [projects, setProjects] = useState<Project[]>([]);
  useEffect(() => void db.projects.list(conversation.workspaceId).then(setProjects), [db, conversation.workspaceId]);
  const [params, setParams] = useState<GenerationParams>(conversation.params);
  const num = (v: string) => (v.trim() === '' ? undefined : Number(v));
  const valid =
    (params.temperature === undefined || (params.temperature >= 0 && params.temperature <= 2)) &&
    (params.topP === undefined || (params.topP > 0 && params.topP <= 1)) &&
    (params.maxTokens === undefined || (Number.isInteger(params.maxTokens) && params.maxTokens > 0));
  return (
    <Dialog title="Paramètres de la conversation" onClose={onClose}>
      <Field label="Projet" hint="Rattache la conversation à un projet (visible dans la fiche du projet).">
        {id => (
          <select id={id} value={projectId} onChange={e => setProjectId(e.target.value)}>
            <option value="">Aucun projet</option>
            {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        )}
      </Field>
      <Field label="Instructions système" hint="Envoyées en tête de chaque requête de cette conversation.">
        {id => <textarea id={id} rows={4} value={system} onChange={e => setSystem(e.target.value)} />}
      </Field>
      <div className="grid3">
        <Field label="Température" hint="0 à 2. Vide : valeur du fournisseur.">
          {id => <input id={id} type="number" min={0} max={2} step={0.1} value={params.temperature ?? ''} onChange={e => setParams(p => ({ ...p, temperature: num(e.target.value) }))} />}
        </Field>
        <Field label="Top P" hint="0 à 1. Vide : valeur du fournisseur.">
          {id => <input id={id} type="number" min={0} max={1} step={0.05} value={params.topP ?? ''} onChange={e => setParams(p => ({ ...p, topP: num(e.target.value) }))} />}
        </Field>
        <Field label="Tokens max" hint="Longueur maximale de la réponse.">
          {id => <input id={id} type="number" min={1} step={1} value={params.maxTokens ?? ''} onChange={e => setParams(p => ({ ...p, maxTokens: num(e.target.value) }))} />}
        </Field>
      </div>
      <div className="dialog__actions">
        <Button variant="ghost" onClick={onClose}>Annuler</Button>
        <Button
          variant="primary"
          disabled={!valid}
          onClick={async () => {
            const clean = Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined && !Number.isNaN(v)));
            await db.conversations.update(conversation.id, { systemPrompt: system, params: clean, projectId });
            onSaved();
            onClose();
          }}
        >
          Enregistrer
        </Button>
      </div>
    </Dialog>
  );
}

export function ChatView() {
  const { db, chat, providers, notify, pendingConversation, openConversation } = useApp();
  const { entry, provider } = useModelLookup();
  const [activeId, setActiveId] = useState<string | null>(pendingConversation);
  // Consume a conversation opened from elsewhere (dashboard) once.
  useEffect(() => {
    if (pendingConversation) {
      setActiveId(pendingConversation);
      openConversation(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingConversation]);
  const [conversation, setConversation] = useState<Conversation | null>(null);
  const [model, setModel] = useState<ModelRef | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const exportAs = async (format: ExportFormat) => {
    if (!conversation) return;
    try {
      const path = await saveExport(exportFileName(conversation, format), format, exportConversation(conversation, messages, format));
      if (path) notify(`Conversation exportée : ${path}`, 'success');
    } catch (e) {
      notify(e instanceof Error ? e.message : String((e as { message?: string })?.message ?? e), 'error');
    }
  };
  const { messages } = useMessages(activeId);
  const scrollRef = useRef<HTMLDivElement>(null);
  const stick = useRef(true);

  useEffect(() => {
    void db.settings.get<ModelRef | null>(LAST_MODEL_KEY, null).then(m => setModel(cur => cur ?? m));
  }, [db]);

  const loadConversation = useCallback(async () => {
    const c = activeId ? (await db.conversations.get(activeId)) ?? null : null;
    setConversation(c);
    if (c?.defaultProviderId && c.defaultModelId) setModel({ providerId: c.defaultProviderId, modelId: c.defaultModelId });
  }, [db, activeId]);
  useEffect(() => void loadConversation(), [loadConversation]);
  useEffect(() => chat.subscribe(e => e.type === 'conversation' && e.conversationId === activeId && void loadConversation()), [chat, activeId, loadConversation]);

  useEffect(() => {
    const el = scrollRef.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [messages]);

  const running = messages.filter(m => m.status === 'streaming' && chat.isRunning(m.id));
  const target = useMemo(() => {
    if (!model) return null;
    const p = provider(model.providerId);
    if (!p) return null;
    const e = entry(model);
    return { provider: p, modelId: model.modelId, ...(e && { model: e }) };
  }, [model, provider, entry]);

  const chooseModel = async (ref: ModelRef) => {
    setModel(ref);
    await db.settings.set(LAST_MODEL_KEY, ref);
    if (conversation) await db.conversations.update(conversation.id, { defaultProviderId: ref.providerId, defaultModelId: ref.modelId });
  };

  const run = async (fn: () => Promise<unknown>) => {
    try {
      await fn();
    } catch (e) {
      notify(e instanceof Error ? e.message : String(e), 'error');
    }
  };

  const send = (text: string) =>
    run(async () => {
      if (!target) throw new Error('Choisissez un modèle avant d’envoyer un message.');
      let id = activeId;
      if (!id) {
        const c = await db.conversations.create({ defaultProviderId: target.provider.id, defaultModelId: target.modelId });
        id = c.id;
        setActiveId(id);
      }
      stick.current = true;
      await chat.send(id, text, target);
    });

  if (providers.length === 0) return <Welcome />;

  return (
    <div className="split">
      <ConversationList mode="chat" activeId={activeId} onSelect={setActiveId} onNew={() => setActiveId(null)} />
      <section className="pane glass" aria-label="Conversation">
        <header className="pane__head">
          <h1 className="pane__title">{conversation?.title ?? 'Nouvelle conversation'}</h1>
          <ModelPicker value={model} onChange={m => void chooseModel(m)} />
          {conversation && (
            <>
              <Button variant="ghost" size="sm" onClick={() => setShowSettings(true)} aria-label="Paramètres de la conversation" title="Paramètres">
                <Icon name="sliders" />
              </Button>
              <Menu
                label="Exporter la conversation"
                trigger={<Download size={16} aria-hidden="true" />}
                items={[
                  { label: 'Exporter en Markdown', onSelect: () => void exportAs('markdown'), disabled: messages.length === 0 },
                  { label: 'Exporter en JSON', onSelect: () => void exportAs('json'), disabled: messages.length === 0 },
                ]}
              />
            </>
          )}
        </header>
        <div
          className="thread"
          ref={scrollRef}
          onScroll={e => {
            const el = e.currentTarget;
            stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
          }}
        >
          {messages.length === 0 ? (
            <Empty title={model ? 'Posez votre première question' : 'Choisissez un modèle'}>
              {model
                ? 'Vos messages restent sur cette machine. Seul le fournisseur du modèle choisi reçoit la conversation.'
                : 'Le sélecteur en haut liste les modèles découverts chez vos fournisseurs.'}
            </Empty>
          ) : (
            messages.map((m, i) => {
              const isLastAssistant = m.role === 'assistant' && i === messages.length - 1;
              return (
                <MessageView
                  key={m.id}
                  message={m}
                  running={m.status === 'streaming' && chat.isRunning(m.id)}
                  onStop={() => chat.cancel(m.id)}
                  {...(isLastAssistant && target && activeId && { onRegenerate: () => void run(() => chat.regenerate(activeId, m.id, target)) })}
                  {...(m.role === 'user' && target && activeId && running.length === 0 && { onEdit: (t: string) => void run(() => chat.editAndResend(activeId, m.id, t, target)) })}
                />
              );
            })
          )}
        </div>
        <Composer
          busy={running.length > 0}
          disabled={!target}
          onSend={text => void send(text)}
          onStop={() => running.forEach(m => chat.cancel(m.id))}
          placeholder={target ? `Écrire à ${entry(model!)?.displayName ?? model!.modelId}…  (Maj+Entrée : nouvelle ligne)` : 'Choisissez un modèle pour commencer'}
        />
      </section>
      {showSettings && conversation && <SettingsDialog conversation={conversation} onClose={() => setShowSettings(false)} onSaved={() => void loadConversation()} />}
    </div>
  );
}
