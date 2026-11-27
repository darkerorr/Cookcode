import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { ArrowRight, Boxes, CheckCircle2, Circle, GitBranch, MessageSquare, PlugZap, Activity as ActivityIcon, Columns2, Search } from 'lucide-react';
import type { ActivityEvent, Conversation, ProviderUsage, UsageSummary } from '@cookcode/database';
import { Badge, EmptyState } from '@cookcode/ui-arc';
import { useApp } from '../state/store';
import { useGithub } from '../state/github';
import { ProviderMark, relativeTime } from '../components/ui';
import { BrandMark } from '../components/brand';

const DAY = 24 * 3600 * 1000;

interface Stat {
  label: string;
  value: ReactNode;
  detail: ReactNode;
  source: string;
  action?: { label: string; onClick(): void };
}

function StatCard({ stat }: { stat: Stat }) {
  return (
    <section className="statcard" aria-label={stat.label}>
      <h2 className="statcard__label">{stat.label}</h2>
      <p className="statcard__value">{stat.value}</p>
      <p className="statcard__detail">{stat.detail}</p>
      <footer className="statcard__foot">
        <span className="statcard__source">{stat.source}</span>
        {stat.action && (
          <button type="button" className="textlink" onClick={stat.action.onClick}>
            {stat.action.label}
            <ArrowRight size={13} aria-hidden="true" />
          </button>
        )}
      </footer>
    </section>
  );
}

function Panel({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="panel" aria-label={title}>
      <header className="panel__head">
        <h2>{title}</h2>
        {action}
      </header>
      <div className="panel__body">{children}</div>
    </section>
  );
}

export function HomeView() {
  const { db, providers, bindings, models, syncing, setView, openConversation, syncProvider } = useApp();
  const { account } = useGithub();
  const [usage, setUsage] = useState<UsageSummary | null>(null);
  const [everUsed, setEverUsed] = useState(false);
  const [usageByProvider, setUsageByProvider] = useState<ProviderUsage[]>([]);
  const [conversations, setConversations] = useState<Conversation[] | null>(null);
  const [activity, setActivity] = useState<ActivityEvent[] | null>(null);
  const [lastSync, setLastSync] = useState<Record<string, string | undefined>>({});

  useEffect(() => {
    const since = new Date(Date.now() - 30 * DAY).toISOString();
    void (async () => {
      const [u, all, up, conv, act] = await Promise.all([
        db.usage.summary(since),
        db.usage.summary(),
        db.usage.byProvider(since),
        db.conversations.list(),
        db.activity.list({ limit: 8 }),
      ]);
      setUsage(u);
      setEverUsed(all.requests > 0);
      setUsageByProvider(up);
      setConversations(conv.slice(0, 6));
      setActivity(act);
      const entries = await Promise.all(providers.map(async p => [p.id, await db.syncHistory.lastSuccess(p.id)] as const));
      setLastSync(Object.fromEntries(entries));
    })();
  }, [db, providers, models]);

  const modelStats = useMemo(() => {
    const live = models.filter(m => !m.missingSince);
    return { total: live.length, verified: live.filter(m => m.availability === 'verified').length };
  }, [models]);

  const keyed = providers.filter(p => p.authScheme === 'none' || bindings[p.id]?.hasSecret).length;

  const stats: Stat[] = [
    {
      label: 'Fournisseurs',
      value: providers.length,
      detail: providers.length ? `${keyed} prêt${keyed > 1 ? 's' : ''} à l’emploi${providers.length - keyed ? `, ${providers.length - keyed} sans clé` : ''}` : 'Aucun fournisseur connecté',
      source: 'Configuration locale',
      action: { label: providers.length ? 'Gérer' : 'Ajouter', onClick: () => setView('providers') },
    },
    {
      label: 'Modèles disponibles',
      value: modelStats.total,
      detail: modelStats.total ? `${modelStats.verified} vérifié${modelStats.verified > 1 ? 's' : ''} par une réponse réelle` : 'Synchronisez un fournisseur pour découvrir ses modèles',
      source: 'Listes des fournisseurs',
      action: { label: 'Explorer', onClick: () => setView('models') },
    },
    {
      label: 'Requêtes IA, 30 jours',
      value: usage ? usage.requests : '—',
      detail: !usage
        ? 'Chargement…'
        : usage.requests === 0
          ? 'Aucune requête envoyée sur la période'
          : [
              `${Math.round((usage.errors / usage.requests) * 100)} % d’erreurs`,
              usage.avgLatencyMs !== undefined ? `réponse complète en ${(usage.avgLatencyMs / 1000).toFixed(1)} s en moyenne` : null,
            ]
              .filter(Boolean)
              .join(', '),
      source: 'Mesuré localement',
    },
    {
      label: 'GitHub',
      value: account ? `@${account.login}` : 'Non connecté',
      detail: account ? `Connecté ${relativeTime(account.connectedAt)}, accès en lecture seule` : 'Dépôts, commits, pull requests et issues',
      source: account ? 'API GitHub' : 'Aucun compte',
      action: { label: account ? 'Ouvrir' : 'Connecter', onClick: () => setView('github') },
    },
  ];

  const steps = [
    { done: providers.length > 0, label: 'Connecter un fournisseur', action: () => setView('providers') },
    { done: modelStats.total > 0, label: 'Découvrir ses modèles', action: () => setView('providers') },
    { done: everUsed, label: 'Envoyer un premier message', action: () => openConversation(null) },
    { done: !!account, label: 'Connecter GitHub', action: () => setView('github') },
  ];
  const stepsLeft = steps.filter(s => !s.done).length;

  return (
    <div className="page" aria-labelledby="home-title">
      <header className="page__head">
        <div>
          <h1 id="home-title" className="page__title">Vue d’ensemble</h1>
          <p className="page__subtitle">Espace de travail Personnel</p>
        </div>
        <div className="page__actions">
          <button type="button" className="btn btn--secondary btn--md" onClick={() => setView('compare')}>
            <Columns2 size={16} aria-hidden="true" />
            Comparer des modèles
          </button>
          <button type="button" className="btn btn--primary btn--md" onClick={() => openConversation(null)}>
            <MessageSquare size={16} aria-hidden="true" />
            Nouvelle conversation
          </button>
        </div>
      </header>

      <div className="stats">
        {stats.map(s => (
          <StatCard key={s.label} stat={s} />
        ))}
      </div>

      <div className="home-grid">
        <Panel
          title="Fournisseurs"
          action={
            providers.length > 0 && (
              <button type="button" className="textlink" onClick={() => setView('providers')}>
                Tout voir <ArrowRight size={13} aria-hidden="true" />
              </button>
            )
          }
        >
          {providers.length === 0 ? (
            <EmptyState
              icon={<PlugZap size={22} strokeWidth={1.6} />}
              title="Aucun fournisseur connecté"
              description="Ajoutez OpenRouter, OpenAI, Anthropic ou un serveur local pour commencer."
              action={<button type="button" className="btn btn--primary btn--md" onClick={() => setView('providers')}>Ajouter un fournisseur</button>}
            />
          ) : (
            <ul className="rows">
              {providers.map(p => {
                const count = models.filter(m => m.providerId === p.id && !m.missingSince).length;
                const use = usageByProvider.find(u => u.providerId === p.id);
                const keyOk = p.authScheme === 'none' || bindings[p.id]?.hasSecret;
                return (
                  <li key={p.id} className="row-item">
                    <ProviderMark provider={p} size={32} />
                    <div className="row-item__main">
                      <span className="row-item__title">{p.name}</span>
                      <span className="row-item__meta">
                        {count} modèle{count > 1 ? 's' : ''}
                        {p.discovery.mode === 'auto' && `, synchronisé ${relativeTime(lastSync[p.id])}`}
                        {use && `, ${use.requests} requête${use.requests > 1 ? 's' : ''} sur 30 jours`}
                      </span>
                    </div>
                    {syncing.has(p.id) ? (
                      <Badge tone="info" size="sm" dot>Synchronisation</Badge>
                    ) : keyOk ? (
                      <Badge tone="success" size="sm" dot>{p.authScheme === 'none' ? 'Local' : 'Connecté'}</Badge>
                    ) : (
                      <Badge tone="danger" size="sm" dot>Clé manquante</Badge>
                    )}
                    {p.discovery.mode === 'auto' && (
                      <button type="button" className="iconbtn" aria-label={`Synchroniser ${p.name}`} data-tooltip="Synchroniser" disabled={syncing.has(p.id)} onClick={() => void syncProvider(p.id, 'manual')}>
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2.3 5.7M20 5v6h-6" /></svg>
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>

        <Panel
          title="Conversations récentes"
          action={
            (conversations?.length ?? 0) > 0 && (
              <button type="button" className="textlink" onClick={() => openConversation(null)}>
                Ouvrir le chat <ArrowRight size={13} aria-hidden="true" />
              </button>
            )
          }
        >
          {conversations === null ? (
            <div className="skeleton-list" aria-busy="true">{[0, 1, 2].map(i => <span key={i} />)}</div>
          ) : conversations.length === 0 ? (
            <EmptyState icon={<MessageSquare size={22} strokeWidth={1.6} />} title="Aucune conversation" description="Vos conversations restent sur cette machine." />
          ) : (
            <ul className="rows">
              {conversations.map(c => {
                const p = providers.find(x => x.id === c.defaultProviderId);
                return (
                  <li key={c.id}>
                    <button type="button" className="row-item row-item--button" onClick={() => openConversation(c.id)}>
                      {p ? <ProviderMark provider={p} {...(c.defaultModelId && { modelId: c.defaultModelId })} size={24} /> : <BrandMark name="?" size={24} />}
                      <span className="row-item__main">
                        <span className="row-item__title">{c.title}</span>
                        <span className="row-item__meta">{c.defaultModelId ?? 'Sans modèle'}</span>
                      </span>
                      <span className="row-item__time">{relativeTime(c.updatedAt)}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>

        <Panel title="Activité récente">
          {activity === null ? (
            <div className="skeleton-list" aria-busy="true">{[0, 1].map(i => <span key={i} />)}</div>
          ) : activity.length === 0 ? (
            <EmptyState icon={<ActivityIcon size={22} strokeWidth={1.6} />} title="Aucune activité enregistrée" description="Connexions, synchronisations et analyses apparaîtront ici." />
          ) : (
            <ol className="timeline">
              {activity.map(e => (
                <li key={e.id}>
                  <span className={`timeline__dot timeline__dot--${e.source}`} aria-hidden="true" />
                  <span className="timeline__title">{e.title}</span>
                  <time className="timeline__time" dateTime={e.createdAt}>{relativeTime(e.createdAt)}</time>
                </li>
              ))}
            </ol>
          )}
        </Panel>

        {stepsLeft > 0 ? (
          <Panel title="Premiers pas" action={<span className="panel__hint">{steps.length - stepsLeft} sur {steps.length}</span>}>
            <ul className="checklist">
              {steps.map(s => (
                <li key={s.label}>
                  <button type="button" className={`checklist__item ${s.done ? 'is-done' : ''}`} onClick={s.action} disabled={s.done}>
                    {s.done ? <CheckCircle2 size={18} aria-label="Fait" /> : <Circle size={18} aria-label="À faire" />}
                    {s.label}
                  </button>
                </li>
              ))}
            </ul>
          </Panel>
        ) : (
          <Panel title="Raccourcis">
            <div className="shortcuts">
              <button type="button" className="shortcut" onClick={() => setView('models')}><Search size={18} aria-hidden="true" />Explorer les modèles</button>
              <button type="button" className="shortcut" onClick={() => setView('compare')}><Columns2 size={18} aria-hidden="true" />Comparer</button>
              <button type="button" className="shortcut" onClick={() => setView('github')}><GitBranch size={18} aria-hidden="true" />Dépôts GitHub</button>
              <button type="button" className="shortcut" onClick={() => setView('providers')}><Boxes size={18} aria-hidden="true" />Fournisseurs</button>
            </div>
          </Panel>
        )}
      </div>
    </div>
  );
}
