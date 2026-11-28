import { useEffect, useMemo, useState } from 'react';
import { Activity as ActivityIcon } from 'lucide-react';
import type { ActivityEvent, ActivitySource } from '@cookcode/database';
import { EmptyState } from '@cookcode/ui-arc';
import { useApp } from '../state/store';

const SOURCES: Array<{ id: ActivitySource | 'all'; label: string }> = [
  { id: 'all', label: 'Tout' },
  { id: 'ai', label: 'IA et agent' },
  { id: 'provider', label: 'Fournisseurs' },
  { id: 'github', label: 'GitHub' },
  { id: 'local', label: 'Local' },
];

const SOURCE_LABEL: Record<ActivitySource, string> = { ai: 'IA', provider: 'Fournisseur', github: 'GitHub', local: 'Local' };

export function ActivityView() {
  const { db } = useApp();
  const [source, setSource] = useState<ActivitySource | 'all'>('all');
  const [events, setEvents] = useState<ActivityEvent[] | null>(null);

  useEffect(() => {
    setEvents(null);
    void db.activity.list({ ...(source !== 'all' && { source }), limit: 300 }).then(setEvents);
  }, [db, source]);

  const groups = useMemo(() => {
    const out: Array<{ day: string; items: ActivityEvent[] }> = [];
    for (const e of events ?? []) {
      const day = new Date(e.createdAt).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
      const last = out[out.length - 1];
      if (last?.day === day) last.items.push(e);
      else out.push({ day, items: [e] });
    }
    return out;
  }, [events]);

  return (
    <div className="page" aria-labelledby="activity-title">
      <header className="page__head">
        <div>
          <h1 id="activity-title" className="page__title">Activité</h1>
          <p className="page__subtitle">Journal local daté : connexions, synchronisations, tâches de l’agent, projets. Les 5000 derniers événements sont conservés.</p>
        </div>
        <div className="segmented" role="radiogroup" aria-label="Source">
          {SOURCES.map(s => (
            <button key={s.id} type="button" role="radio" aria-checked={source === s.id} className={source === s.id ? 'is-on' : ''} onClick={() => setSource(s.id)}>{s.label}</button>
          ))}
        </div>
      </header>
      {events === null ? (
        <div className="skeleton-list" aria-busy="true">{[0, 1, 2, 3].map(i => <span key={i} />)}</div>
      ) : events.length === 0 ? (
        <div className="page__empty">
          <EmptyState icon={<ActivityIcon size={24} strokeWidth={1.6} />} title="Aucun événement" description={source === 'all' ? 'L’activité apparaît au fil de votre utilisation : rien n’est reconstitué après coup.' : 'Aucun événement pour cette source.'} />
        </div>
      ) : (
        <div className="activity">
          {groups.map(g => (
            <section key={g.day} className="activity__day" aria-label={g.day}>
              <h2>{g.day}</h2>
              <ol className="timeline">
                {g.items.map(e => (
                  <li key={e.id}>
                    <span className={`timeline__dot timeline__dot--${e.source}`} aria-hidden="true" />
                    <span className="timeline__title">
                      {e.title}
                      {e.detail && <span className="row-item__meta"> {e.detail}</span>}
                    </span>
                    <span className="activity__meta">
                      <span className="chip">{SOURCE_LABEL[e.source]}</span>
                      <time className="timeline__time" dateTime={e.createdAt}>{new Date(e.createdAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</time>
                    </span>
                  </li>
                ))}
              </ol>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
