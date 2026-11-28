import { useEffect, useMemo, useState } from 'react';
import { BarChart3 } from 'lucide-react';
import type { ModelUsage, ProviderUsage, UsageSummary } from '@cookcode/database';
import { EmptyState } from '@cookcode/ui-arc';
import { useApp, favKey } from '../state/store';
import { ProviderMark } from '../components/ui';

const DAY = 86_400_000;
const RANGES = [
  { id: 7, label: '7 jours' },
  { id: 30, label: '30 jours' },
  { id: 90, label: '90 jours' },
] as const;

const fmt = (n: number) => n.toLocaleString('fr-FR');

export function AnalyticsView() {
  const { db, catalog, providers, setView } = useApp();
  const [range, setRange] = useState<7 | 30 | 90>(30);
  const [summary, setSummary] = useState<UsageSummary | null>(null);
  const [byProvider, setByProvider] = useState<ProviderUsage[]>([]);
  const [byModel, setByModel] = useState<ModelUsage[]>([]);
  const [days, setDays] = useState<Array<{ day: string; requests: number; errors: number }>>([]);

  useEffect(() => {
    const since = new Date(Date.now() - range * DAY).toISOString();
    void Promise.all([db.usage.summary(since), db.usage.byProvider(since), db.usage.byModel(since), db.usage.byDay(range)]).then(([s, p, m, d]) => {
      setSummary(s);
      setByProvider(p);
      setByModel(m);
      setDays(d);
    });
  }, [db, range]);

  // Cost estimate: only for models whose provider publishes a price AND whose requests reported tokens.
  const estimate = useMemo(() => {
    const prices = new Map(catalog.map(e => [favKey(e.providerId, e.modelId), e.pricing]));
    let total = 0;
    let covered = 0;
    for (const m of byModel) {
      const price = m.providerId ? prices.get(favKey(m.providerId, m.modelId)) : undefined;
      if (!price || m.requestsWithTokens === 0) continue;
      if (price.inputPerMTok === undefined && price.outputPerMTok === undefined) continue;
      total += (m.inputTokens / 1e6) * (price.inputPerMTok ?? 0) + (m.outputTokens / 1e6) * (price.outputPerMTok ?? 0);
      covered += m.requestsWithTokens;
    }
    return { total, covered };
  }, [byModel, catalog]);

  const max = Math.max(1, ...days.map(d => d.requests));
  const errorRate = summary && summary.requests ? (summary.errors / summary.requests) * 100 : 0;

  return (
    <div className="page" aria-labelledby="analytics-title">
      <header className="page__head">
        <div>
          <h1 id="analytics-title" className="page__title">Statistiques</h1>
          <p className="page__subtitle">Calculées localement à partir des requêtes envoyées par CookCode. Les fournisseurs ne communiquent aucune facture ici.</p>
        </div>
        <div className="segmented" role="radiogroup" aria-label="Période">
          {RANGES.map(r => (
            <button key={r.id} type="button" role="radio" aria-checked={range === r.id} className={range === r.id ? 'is-on' : ''} onClick={() => setRange(r.id)}>{r.label}</button>
          ))}
        </div>
      </header>

      {summary && summary.requests === 0 ? (
        <div className="page__empty">
          <EmptyState
            icon={<BarChart3 size={24} strokeWidth={1.6} />}
            title="Aucune requête sur la période"
            description="Les statistiques apparaissent dès que vous envoyez des messages, comparez des modèles ou lancez l’agent."
            action={<button type="button" className="btn btn--primary btn--md" onClick={() => setView(providers.length ? 'chat' : 'providers')}>{providers.length ? 'Ouvrir le chat' : 'Ajouter un fournisseur'}</button>}
          />
        </div>
      ) : (
        <>
          <div className="stats">
            <section className="statcard"><h2 className="statcard__label">Requêtes</h2><p className="statcard__value">{summary ? fmt(summary.requests) : '—'}</p><p className="statcard__detail">Chat, comparaison et agent</p><footer className="statcard__foot"><span className="statcard__source">Mesuré localement</span></footer></section>
            <section className="statcard"><h2 className="statcard__label">Taux d’erreur</h2><p className="statcard__value">{summary ? `${errorRate.toFixed(1)} %` : '—'}</p><p className="statcard__detail">{summary ? `${fmt(summary.errors)} requête${summary.errors > 1 ? 's' : ''} en erreur` : ''}</p><footer className="statcard__foot"><span className="statcard__source">Mesuré localement</span></footer></section>
            <section className="statcard"><h2 className="statcard__label">Durée moyenne</h2><p className="statcard__value">{summary?.avgLatencyMs !== undefined ? `${(summary.avgLatencyMs / 1000).toFixed(1)} s` : '—'}</p><p className="statcard__detail">Réponse complète, requêtes réussies</p><footer className="statcard__foot"><span className="statcard__source">Mesuré localement</span></footer></section>
            <section className="statcard">
              <h2 className="statcard__label">Tokens</h2>
              <p className="statcard__value">{summary ? fmt(summary.inputTokens + summary.outputTokens) : '—'}</p>
              <p className="statcard__detail">{summary ? `${fmt(summary.requestsWithTokens)} requête${summary.requestsWithTokens > 1 ? 's' : ''} sur ${fmt(summary.requests)} avec un décompte fourni` : ''}</p>
              <footer className="statcard__foot"><span className="statcard__source">Rapporté par les fournisseurs</span></footer>
            </section>
          </div>

          <section className="panel" aria-label="Requêtes par jour">
            <header className="panel__head"><h2>Requêtes par jour</h2><span className="panel__hint">UTC</span></header>
            <div className="panel__body">
              <div className="bars" role="img" aria-label={`Requêtes par jour sur ${range} jours, maximum ${max}`}>
                {days.map(d => (
                  <div key={d.day} className="bars__col" title={`${new Date(`${d.day}T00:00:00Z`).toLocaleDateString('fr-FR')} : ${d.requests} requête(s), ${d.errors} erreur(s)`}>
                    <span className="bars__bar" style={{ height: `${(d.requests / max) * 100}%` }}>
                      {d.errors > 0 && <span className="bars__err" style={{ height: `${(d.errors / Math.max(1, d.requests)) * 100}%` }} />}
                    </span>
                  </div>
                ))}
              </div>
              <div className="bars__legend"><span><i className="bars__key" />Requêtes</span><span><i className="bars__key bars__key--err" />Erreurs</span></div>
            </div>
          </section>

          <div className="home-grid">
            <section className="panel" aria-label="Par fournisseur">
              <header className="panel__head"><h2>Par fournisseur</h2></header>
              <div className="panel__body">
                <table className="datatable">
                  <thead><tr><th scope="col">Fournisseur</th><th scope="col" className="num">Requêtes</th><th scope="col" className="num">Erreurs</th><th scope="col" className="num">Durée moy.</th></tr></thead>
                  <tbody>
                    {byProvider.map(p => {
                      const prov = providers.find(x => x.id === p.providerId);
                      return (
                        <tr key={`${p.providerId}-${p.providerName}`}>
                          <td><span className="cellmark">{prov && <ProviderMark provider={prov} size={20} />}{p.providerName}</span></td>
                          <td className="num">{fmt(p.requests)}</td>
                          <td className="num">{p.errors}</td>
                          <td className="num">{p.avgLatencyMs !== undefined ? `${(p.avgLatencyMs / 1000).toFixed(1)} s` : '—'}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
            <section className="panel" aria-label="Estimation de coût">
              <header className="panel__head"><h2>Estimation de coût</h2></header>
              <div className="panel__body">
                {estimate.covered === 0 ? (
                  <p className="fine">Indisponible : aucune requête ne combine un décompte de tokens fourni et un prix publié par le fournisseur.</p>
                ) : (
                  <>
                    <p className="statcard__value">≈ ${estimate.total < 0.01 ? estimate.total.toFixed(4) : estimate.total.toFixed(2)}</p>
                    <p className="fine">Estimation sur {fmt(estimate.covered)} requête{estimate.covered > 1 ? 's' : ''}, d’après les prix publiés dans les listes de modèles. Ce n’est pas une facture : consultez la console de chaque fournisseur pour le montant réel.</p>
                  </>
                )}
              </div>
            </section>
          </div>

          <section className="panel" aria-label="Par modèle">
            <header className="panel__head"><h2>Par modèle</h2></header>
            <div className="panel__body">
              <table className="datatable">
                <thead><tr><th scope="col">Modèle</th><th scope="col">Fournisseur</th><th scope="col" className="num">Requêtes</th><th scope="col" className="num">Erreurs</th><th scope="col" className="num">Tokens entrée</th><th scope="col" className="num">Tokens sortie</th></tr></thead>
                <tbody>
                  {byModel.map(m => (
                    <tr key={`${m.providerId}-${m.modelId}`}>
                      <td><code>{m.modelId}</code></td>
                      <td>{m.providerName}</td>
                      <td className="num">{fmt(m.requests)}</td>
                      <td className="num">{m.errors}</td>
                      <td className="num">{m.requestsWithTokens ? fmt(m.inputTokens) : '—'}</td>
                      <td className="num">{m.requestsWithTokens ? fmt(m.outputTokens) : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
