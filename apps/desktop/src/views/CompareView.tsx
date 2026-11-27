import { useEffect, useMemo, useState } from 'react';
import { ElectricBorder } from '@cookcode/ui-effects';
import { getBuiltInTheme } from '@cookcode/theme-engine';
import type { StoredMessage } from '@cookcode/database';
import { favKey, useApp } from '../state/store';
import { Button, Empty, Icon } from '../components/ui';
import { ModelPicker, refKey, useModelLookup, type ModelRef } from '../components/ModelPicker';
import { Composer, ConversationList, MessageView, useMessages } from './ChatView';
import { Welcome } from './Welcome';

const MAX_TARGETS = 4;

export function CompareView() {
  const { db, chat, providers, compareSeed, setCompareSeed, notify, prefs, themes } = useApp();
  const { entry, provider } = useModelLookup();
  const [activeId, setActiveId] = useState<string | null>(null);
  const [targets, setTargets] = useState<ModelRef[]>([]);
  const [focused, setFocused] = useState<string | null>(null);
  const { messages } = useMessages(activeId);
  const theme = themes.find(t => t.id === prefs.themeId) ?? getBuiltInTheme('liquid-glass')!;

  // Selection coming from the model catalog.
  useEffect(() => {
    if (!compareSeed.length) return;
    setTargets(compareSeed.slice(0, MAX_TARGETS).map(k => {
      const [providerId, modelId] = k.split('\u0000') as [string, string];
      return { providerId, modelId };
    }));
    setActiveId(null);
    setCompareSeed([]);
  }, [compareSeed, setCompareSeed]);

  // Group messages into rounds: one prompt + its parallel answers.
  const rounds = useMemo(() => {
    const out: Array<{ prompt: StoredMessage; answers: StoredMessage[] }> = [];
    for (const m of messages) {
      if (m.role === 'user') out.push({ prompt: m, answers: [] });
      else if (m.role === 'assistant' && out.length) out[out.length - 1]!.answers.push(m);
    }
    return out;
  }, [messages]);

  const running = messages.filter(m => m.status === 'streaming' && chat.isRunning(m.id));
  const resolved = targets.flatMap(t => {
    const p = provider(t.providerId);
    const e = entry(t);
    return p ? [{ provider: p, modelId: t.modelId, ...(e && { model: e }) }] : [];
  });

  const send = async (text: string) => {
    try {
      if (resolved.length < 2) throw new Error('Ajoutez au moins deux modèles à comparer.');
      let id = activeId;
      if (!id) {
        id = (await db.conversations.create({ mode: 'compare' })).id;
        setActiveId(id);
      }
      await chat.compare(id, text, resolved);
    } catch (e) {
      notify(e instanceof Error ? e.message : String(e), 'error');
    }
  };

  if (providers.length === 0) return <Welcome />;

  const answerColumn = (m: StoredMessage) => {
    const key = favKey(m.providerId ?? '', m.modelId ?? '');
    const body = (
      <div className={`compare__answer glass ${focused === key ? 'is-focused' : ''}`} onClick={() => setFocused(key)}>
        <MessageView message={m} running={m.status === 'streaming' && chat.isRunning(m.id)} onStop={() => chat.cancel(m.id)} />
      </div>
    );
    return theme.effects.electric && focused === key && prefs.motion !== 'off' ? (
      <ElectricBorder key={m.id} color={theme.effects.electricColor ?? theme.palette.accent} borderRadius={14} speed={0.6} chaos={0.35} arcs={0.4} intensity={0.6}>
        {body}
      </ElectricBorder>
    ) : (
      <div key={m.id}>{body}</div>
    );
  };

  return (
    <div className="split">
      <ConversationList mode="compare" activeId={activeId} onSelect={setActiveId} onNew={() => setActiveId(null)} />
      <section className="pane glass" aria-label="Comparaison">
        <header className="pane__head pane__head--wrap">
          <h1 className="pane__title">Comparer</h1>
          <div className="compare__targets">
            {targets.map((t, i) => (
              <div className="compare__target" key={refKey(t)}>
                <ModelPicker value={t} exclude={targets.map(refKey)} onChange={r => setTargets(ts => ts.map((x, j) => (j === i ? r : x)))} />
                <Button size="sm" variant="ghost" aria-label="Retirer ce modèle" onClick={() => setTargets(ts => ts.filter((_, j) => j !== i))}><Icon name="close" size={14} /></Button>
              </div>
            ))}
            {targets.length < MAX_TARGETS && (
              <ModelPicker value={null} placeholder="Ajouter un modèle" exclude={targets.map(refKey)} onChange={r => setTargets(ts => [...ts, r])} />
            )}
          </div>
        </header>
        <div className="thread">
          {rounds.length === 0 ? (
            <Empty title="La même question, plusieurs modèles">
              Choisissez de deux à quatre modèles. Chacun reçoit exactement le même message, sans l’historique des autres, et répond dans sa colonne. Les erreurs et délais sont gérés modèle par modèle.
            </Empty>
          ) : (
            rounds.map(r => (
              <div className="round" key={r.prompt.id}>
                <MessageView message={r.prompt} running={false} />
                <div className="compare__grid" style={{ ['--cols' as string]: Math.max(1, r.answers.length) }}>
                  {r.answers.map(answerColumn)}
                </div>
              </div>
            ))
          )}
        </div>
        <Composer
          busy={running.length > 0}
          disabled={resolved.length < 2}
          onSend={t => void send(t)}
          onStop={() => running.forEach(m => chat.cancel(m.id))}
          placeholder={resolved.length < 2 ? 'Ajoutez au moins deux modèles' : `Envoyer à ${resolved.length} modèles…`}
        />
      </section>
    </div>
  );
}
