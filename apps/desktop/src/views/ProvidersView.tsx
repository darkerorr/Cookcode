import { useEffect, useMemo, useState } from 'react';
import { PROVIDER_PRESETS, createProviderConfig, listAdapters, previewEndpoints, providerFromPreset, type ConnectionTestResult, type ProviderPreset } from '@cookcode/providers';
import { ERROR_KIND_LABELS, ProviderError, validateBaseUrl, type AuthScheme, type ProtocolId, type ProviderConfig } from '@cookcode/shared';
import type { ActivityEvent, ModelUsage, ProviderUsage, StoredProvider, SyncRecord } from '@cookcode/database';
import { useApp } from '../state/store';
import { secureStore } from '../lib/native';
import { BrandMark } from '../components/brand';
import { Button, Dialog, Empty, Field, Icon, ProviderMark, relativeTime } from '../components/ui';
import { Menu } from '../components/menu';
import { Badge, EmptyState, type BadgeTone } from '@cookcode/ui-arc';
import { ArrowLeft, ChevronRight, Ellipsis, PlugZap, Search } from 'lucide-react';
import { openExternal } from '../lib/native';

const AUTH_LABELS: Record<AuthScheme, string> = {
  bearer: 'En-tête Authorization: Bearer',
  'x-api-key': 'En-tête x-api-key',
  'x-goog-api-key': 'En-tête x-goog-api-key',
  none: 'Aucune (serveur local)',
};

const PROTOCOL_LABEL: Record<string, string> = {
  'openai-compatible': 'Compatible OpenAI',
  anthropic: 'API Messages (Anthropic)',
  gemini: 'API Gemini',
};

function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

function TestResult({ result }: { result: ConnectionTestResult }) {
  return (
    <div className={`notice ${result.ok ? 'notice--ok' : 'notice--bad'}`} role="status">
      <strong>{result.ok ? 'Connexion réussie' : ERROR_KIND_LABELS[result.error?.kind ?? 'unknown']}</strong>
      <span>{result.detail}{result.ok && result.latencyMs > 0 ? ` (${result.latencyMs} ms)` : ''}</span>
    </div>
  );
}

function AddProviderDialog({ onClose }: { onClose(): void }) {
  const { addProvider, testProvider, providers } = useApp();
  const [preset, setPreset] = useState<ProviderPreset | 'custom' | null>(null);
  const [name, setName] = useState('');
  const [baseUrl, setBaseUrl] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [protocol, setProtocol] = useState<ProtocolId>('openai-compatible');
  const [auth, setAuth] = useState<AuthScheme>('bearer');
  const [discovery, setDiscovery] = useState<'auto' | 'manual'>('auto');
  const [headers, setHeaders] = useState('');
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState<'test' | 'save' | null>(null);
  const [test, setTest] = useState<ConnectionTestResult | null>(null);
  const [draftId, setDraftId] = useState<string | null>(null);
  const [modelsPath, setModelsPath] = useState('');
  const [presetQuery, setPresetQuery] = useState('');

  const pick = (p: ProviderPreset | 'custom') => {
    setPreset(p);
    setTest(null);
    setError(undefined);
    if (p === 'custom') {
      setName(''); setBaseUrl(''); setAuth('bearer'); setProtocol('openai-compatible'); setDiscovery('auto'); setModelsPath('');
    } else {
      setName(p.name); setBaseUrl(p.baseUrl); setAuth(p.authScheme); setProtocol(p.protocol); setDiscovery(p.discovery.mode);
    }
  };

  const parseHeaders = (): Record<string, string> => {
    const out: Record<string, string> = {};
    for (const line of headers.split('\n')) {
      if (!line.trim()) continue;
      const i = line.indexOf(':');
      if (i < 1) throw new ProviderError({ kind: 'config', message: `En-tête invalide : « ${line.trim()} » (format Nom: valeur).` });
      out[line.slice(0, i).trim()] = line.slice(i + 1).trim();
    }
    return out;
  };

  const build = (): ProviderConfig => {
    const base = preset && preset !== 'custom'
      ? providerFromPreset(preset, { name, baseUrl, discovery: { mode: discovery } })
      : createProviderConfig({ name, protocol, baseUrl, authScheme: auth, extraHeaders: parseHeaders(), discovery: { mode: discovery, ...(modelsPath.trim() && { path: modelsPath.trim().replace(/^\/+/, '') }) } });
    // keep the same id across "test" and "save" so the binding is reused
    return draftId ? { ...base, id: draftId } : base;
  };

  const urlCheck = baseUrl ? validateBaseUrl(baseUrl) : null;
  const needsKey = auth !== 'none';
  const endpoints = preset === 'custom' && urlCheck?.ok ? previewEndpoints(protocol, urlCheck.url, modelsPath.trim().replace(/^\/+/, '') || undefined) : null;
  const q = presetQuery.trim().toLowerCase();
  const shown = PROVIDER_PRESETS.filter(p => !q || p.name.toLowerCase().includes(q) || p.id.includes(q));
  const groups: Array<[string, ProviderPreset[]]> = [
    ['Services en ligne', shown.filter(p => !p.local)],
    ['Sur votre machine ou votre réseau', shown.filter(p => p.local)],
  ];
  const duplicate = preset && preset !== 'custom' && urlCheck?.ok && providers.some(p => p.presetId === preset.id && p.baseUrl === urlCheck.url);

  const runTest = async () => {
    setError(undefined);
    setBusy('test');
    try {
      const config = build();
      setDraftId(config.id);
      await secureStore.bind(config.id, config.baseUrl, config.authScheme, needsKey ? apiKey : undefined);
      setTest(await testProvider(config));
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  const save = async () => {
    setError(undefined);
    setBusy('save');
    try {
      const config = build();
      await addProvider(config, needsKey ? apiKey : undefined);
      onClose();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  const cancel = () => {
    // a binding created by "test" for a provider that was never saved is removed
    if (draftId && !providers.some(p => p.id === draftId)) void secureStore.unbind(draftId).catch(() => undefined);
    onClose();
  };

  return (
    <Dialog title={preset ? (preset === 'custom' ? 'Fournisseur personnalisé' : `Connecter ${preset.name}`) : 'Ajouter un fournisseur'} onClose={cancel} wide>
      {!preset ? (
        <div className="presetpicker">
          <label className="presetpicker__search">
            <Search size={15} aria-hidden="true" />
            <input value={presetQuery} onChange={e => setPresetQuery(e.target.value)} placeholder="Rechercher un fournisseur" aria-label="Rechercher un fournisseur" autoFocus />
          </label>
          {groups.map(([label, list]) => list.length > 0 && (
            <section key={label} aria-label={label}>
              <h3 className="presetpicker__group">{label}</h3>
              <div className="presets">
                {list.map(p => (
                  <button key={p.id} type="button" className="preset" onClick={() => pick(p)}>
                    <BrandMark presetId={p.id} name={p.name} size={36} />
                    <span className="preset__name">{p.name}</span>
                    <span className="preset__meta">{PROTOCOL_LABEL[p.protocol]}</span>
                  </button>
                ))}
              </div>
            </section>
          ))}
          <section aria-label="Autre service">
            <h3 className="presetpicker__group">Autre service</h3>
            <div className="presets">
              <button type="button" className="preset preset--custom" onClick={() => pick('custom')}>
                <span className="preset__plus"><Icon name="plus" /></span>
                <span className="preset__name">Personnalisé</span>
                <span className="preset__meta">Toute API compatible OpenAI, Anthropic ou Gemini</span>
              </button>
            </div>
          </section>
          {shown.length === 0 && <p className="fine">Aucun fournisseur préconfiguré ne correspond. Utilisez « Personnalisé » avec l’URL de son API.</p>}
        </div>
      ) : (
        <form className="form" onSubmit={e => { e.preventDefault(); void save(); }}>
          {preset !== 'custom' && preset.note && <p className="notice">{preset.note}</p>}
          <div className="grid2">
            <Field label="Nom affiché">{id => <input id={id} value={name} onChange={e => setName(e.target.value)} required maxLength={120} />}</Field>
            <Field label="URL de base" error={urlCheck && !urlCheck.ok ? urlCheck.reason : undefined} hint={urlCheck?.ok && urlCheck.local ? 'Serveur local : les requêtes ne quittent pas votre réseau.' : undefined}>
              {id => <input id={id} value={baseUrl} onChange={e => { setBaseUrl(e.target.value); setTest(null); }} required spellCheck={false} inputMode="url" />}
            </Field>
          </div>
          {preset === 'custom' && (
            <div className="grid2">
              <Field label="Protocole">
                {id => (
                  <select id={id} value={protocol} onChange={e => setProtocol(e.target.value as ProtocolId)}>
                    {listAdapters().map(a => <option key={a.protocol} value={a.protocol}>{a.label}</option>)}
                  </select>
                )}
              </Field>
              <Field label="Authentification">
                {id => (
                  <select id={id} value={auth} onChange={e => setAuth(e.target.value as AuthScheme)}>
                    {(Object.keys(AUTH_LABELS) as AuthScheme[]).map(a => <option key={a} value={a}>{AUTH_LABELS[a]}</option>)}
                  </select>
                )}
              </Field>
            </div>
          )}
          {needsKey && (
            <Field
              label="Clé API"
              hint={
                <>
                  Stockée dans le trousseau de votre système, jamais dans la base de CookCode.
                  {preset !== 'custom' && preset.keyUrl && (
                    <> <button type="button" className="link" onClick={() => void openExternal(preset.keyUrl!)}>Obtenir une clé<Icon name="external" size={12} /></button></>
                  )}
                </>
              }
            >
              {id => <input id={id} type="password" value={apiKey} onChange={e => { setApiKey(e.target.value); setTest(null); }} autoComplete="off" spellCheck={false} placeholder={preset !== 'custom' && preset.keyHint ? `${preset.keyHint}…` : ''} required />}
            </Field>
          )}
          <div className="grid2">
            <Field label="Découverte des modèles" hint={discovery === 'manual' ? 'Vous ajouterez les identifiants de modèles vous-même.' : 'CookCode interroge la liste des modèles du fournisseur.'}>
              {id => (
                <select id={id} value={discovery} onChange={e => setDiscovery(e.target.value as 'auto' | 'manual')}>
                  <option value="auto">Automatique</option>
                  <option value="manual">Manuelle</option>
                </select>
              )}
            </Field>
            {preset === 'custom' && (
              <Field label="En-têtes supplémentaires" hint="Un par ligne, format Nom: valeur. Jamais de clé ici.">
                {id => <textarea id={id} rows={2} value={headers} onChange={e => setHeaders(e.target.value)} spellCheck={false} />}
              </Field>
            )}
          </div>
          {preset === 'custom' && discovery === 'auto' && (
            <Field label="Chemin de la liste des modèles" hint="Facultatif. Laisser vide pour le chemin standard du protocole (models).">
              {id => <input id={id} value={modelsPath} onChange={e => { setModelsPath(e.target.value); setTest(null); }} placeholder="models" spellCheck={false} />}
            </Field>
          )}
          {endpoints && (
            <div className="endpoints" aria-label="Adresses appelées">
              <p className="field__label">Adresses que CookCode appellera</p>
              <dl>
                {discovery === 'auto' && <div><dt>GET</dt><dd><code>{endpoints.models}</code><span>liste des modèles, test de connexion</span></dd></div>}
                <div><dt>POST</dt><dd><code>{endpoints.chat.replace('{model}', '<modèle>')}</code><span>chaque message</span></dd></div>
              </dl>
              <p className="fine">La clé n’est envoyée qu’à cette URL de base ({AUTH_LABELS[auth]}). Les redirections sont refusées.</p>
            </div>
          )}
          {duplicate && <p className="notice">Ce fournisseur est déjà configuré avec cette URL. Vous pouvez tout de même ajouter une seconde clé.</p>}
          {test && <TestResult result={test} />}
          {error && <p className="notice notice--bad" role="alert">{error}</p>}
          <div className="dialog__actions">
            <Button variant="ghost" onClick={() => setPreset(null)}>Retour</Button>
            <Button onClick={() => void runTest()} busy={busy === 'test'} disabled={!urlCheck?.ok || (needsKey && !apiKey.trim()) || !name.trim()}>Tester la connexion</Button>
            <Button variant="primary" type="submit" busy={busy === 'save'} disabled={!urlCheck?.ok || (needsKey && !apiKey.trim()) || !name.trim()}>Enregistrer</Button>
          </div>
        </form>
      )}
    </Dialog>
  );
}

function EditProviderDialog({ provider, onClose }: { provider: StoredProvider; onClose(): void }) {
  const { updateProvider } = useApp();
  const [name, setName] = useState(provider.name);
  const [baseUrl, setBaseUrl] = useState(provider.baseUrl);
  const [apiKey, setApiKey] = useState('');
  const [autoSync, setAutoSync] = useState(provider.autoSync);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const url = validateBaseUrl(baseUrl);
  const urlChanged = url.ok && url.url !== provider.baseUrl;
  const needsKey = provider.authScheme !== 'none';
  return (
    <Dialog title={`Modifier ${provider.name}`} onClose={onClose}>
      <form className="form" onSubmit={async e => {
        e.preventDefault();
        if (!url.ok) return;
        setBusy(true);
        setError(undefined);
        try {
          await updateProvider({ ...provider, name: name.trim() || provider.name, baseUrl: url.url, autoSync }, apiKey || undefined);
          onClose();
        } catch (err) {
          setError(errorMessage(err));
        } finally {
          setBusy(false);
        }
      }}>
        <Field label="Nom affiché">{id => <input id={id} value={name} onChange={e => setName(e.target.value)} maxLength={120} />}</Field>
        <Field label="URL de base" error={url.ok ? undefined : url.reason}>{id => <input id={id} value={baseUrl} onChange={e => setBaseUrl(e.target.value)} spellCheck={false} />}</Field>
        {needsKey && (
          <Field label={urlChanged ? 'Clé API (obligatoire : l’URL change)' : 'Nouvelle clé API (facultatif)'} hint="Laisser vide pour conserver la clé actuelle.">
            {id => <input id={id} type="password" value={apiKey} onChange={e => setApiKey(e.target.value)} autoComplete="off" required={urlChanged} />}
          </Field>
        )}
        <label className="check"><input type="checkbox" checked={autoSync} onChange={e => setAutoSync(e.target.checked)} />Synchroniser automatiquement les modèles (au plus une fois par jour)</label>
        {error && <p className="notice notice--bad" role="alert">{error}</p>}
        <div className="dialog__actions">
          <Button variant="ghost" onClick={onClose}>Annuler</Button>
          <Button variant="primary" type="submit" busy={busy} disabled={!url.ok}>Enregistrer</Button>
        </div>
      </form>
    </Dialog>
  );
}


function hostOf(url: string): string {
  try {
    const u = new URL(url);
    return u.host + (u.pathname === '/' ? '' : u.pathname);
  } catch {
    return url;
  }
}

type Tone = 'info' | 'danger' | 'warning' | 'success';

/** Shared state of one provider: sync history, status and actions. */
function useProvider(provider: StoredProvider, historyLimit = 10) {
  const { db, bindings, models, syncing, testProvider } = useApp();
  const [history, setHistory] = useState<SyncRecord[]>([]);
  const [testing, setTesting] = useState(false);
  const [test, setTest] = useState<ConnectionTestResult | null>(null);
  const binding = bindings[provider.id];
  const own = models.filter(m => m.providerId === provider.id);
  const active = own.filter(m => !m.missingSince);
  const verified = active.filter(m => m.availability === 'verified').length;
  const isSyncing = syncing.has(provider.id);

  useEffect(() => {
    void db.syncHistory.list(provider.id, historyLimit).then(setHistory);
  }, [db, provider.id, isSyncing, historyLimit]);

  const last = history[0];
  const lastSuccess = history.find(h => h.status === 'success');
  const keyMissing = provider.authScheme !== 'none' && !binding?.hasSecret;
  const status: { tone: Tone; label: string } = isSyncing
    ? { tone: 'info', label: 'Synchronisation…' }
    : keyMissing
      ? { tone: 'danger', label: 'Clé manquante' }
      : last?.status === 'failed'
        ? { tone: 'warning', label: 'Dernière synchro en échec' }
        : { tone: 'success', label: provider.authScheme === 'none' ? 'Serveur local' : 'Connecté' };

  const runTest = async () => {
    setTesting(true);
    try {
      setTest(await testProvider(provider));
    } finally {
      setTesting(false);
    }
  };
  return { binding, own, active, verified, isSyncing, history, last, lastSuccess, status, runTest, testing, test };
}

function ManualModels({ provider }: { provider: StoredProvider }) {
  const { models, addManualModel, removeModel, notify } = useApp();
  const [manualId, setManualId] = useState('');
  const own = models.filter(m => m.providerId === provider.id);
  return (
    <div className="manual">
      <form className="row" onSubmit={async e => {
        e.preventDefault();
        try {
          await addManualModel(provider.id, manualId);
          setManualId('');
        } catch (err) {
          notify(errorMessage(err), 'error');
        }
      }}>
        <input value={manualId} onChange={e => setManualId(e.target.value)} placeholder="Identifiant du modèle, tel que documenté par le fournisseur" aria-label="Identifiant du modèle" spellCheck={false} />
        <Button type="submit" size="sm" disabled={!manualId.trim()}>Ajouter</Button>
      </form>
      {own.length > 0 && (
        <ul className="manual__list">
          {own.map(m => (
            <li key={m.modelId}><code>{m.modelId}</code><button type="button" aria-label={`Retirer ${m.modelId}`} onClick={() => void removeModel(provider.id, m.modelId)}><Icon name="close" size={12} /></button></li>
          ))}
        </ul>
      )}
    </div>
  );
}

function ProviderCard({ provider, onOpen }: { provider: StoredProvider; onOpen(): void }) {
  const { syncProvider } = useApp();
  const st = useProvider(provider);
  const [editing, setEditing] = useState(false);

  return (
    <article className={`pcard ${st.isSyncing ? 'is-busy' : ''}`} aria-label={provider.name}>
      <header className="pcard__head">
        <ProviderMark provider={provider} size={40} />
        <button type="button" className="pcard__title pcard__open" onClick={onOpen} aria-label={`Ouvrir la fiche de ${provider.name}`}>
          <h3>{provider.name}</h3>
          <span className="pcard__host" title={provider.baseUrl}>{hostOf(provider.baseUrl)}</span>
        </button>
        <Badge tone={st.status.tone} size="sm" dot>{st.status.label}</Badge>
        <Menu
          label={`Actions pour ${provider.name}`}
          trigger={<Ellipsis size={17} aria-hidden="true" />}
          items={[
            { label: 'Ouvrir la fiche', onSelect: onOpen },
            { label: 'Tester la connexion', onSelect: () => void st.runTest(), disabled: st.testing },
            { label: 'Modifier', onSelect: () => setEditing(true) },
          ]}
        />
      </header>

      <dl className="pcard__facts">
        <div><dt>Modèles</dt><dd>{st.active.length}{st.verified > 0 && <span className="pcard__sub"> dont {st.verified} vérifié{st.verified > 1 ? 's' : ''}</span>}</dd></div>
        <div><dt>Protocole</dt><dd>{PROTOCOL_LABEL[provider.protocol] ?? provider.protocol}</dd></div>
        <div><dt>{provider.discovery.mode === 'auto' ? 'Synchronisé' : 'Modèles'}</dt><dd>{provider.discovery.mode === 'auto' ? relativeTime(st.lastSuccess?.finishedAt) : 'Liste manuelle'}</dd></div>
        <div><dt>Clé</dt><dd>{provider.authScheme === 'none' ? 'Aucune requise' : st.binding?.hasSecret ? 'Trousseau système' : 'Absente'}</dd></div>
      </dl>

      {st.last?.status === 'failed' && !st.isSyncing && (
        <p className="notice notice--bad" role="status"><strong>Échec de la dernière synchronisation</strong><span>{st.last.errorMessage}</span></p>
      )}
      {st.test && <TestResult result={st.test} />}
      {st.testing && <p className="pcard__inline"><span className="spinner spinner--xs" aria-hidden="true" />Test de connexion en cours…</p>}
      {provider.discovery.mode === 'manual' && st.own.length === 0 && <ManualModels provider={provider} />}

      <footer className="pcard__foot">
        <Button size="sm" variant="ghost" onClick={onOpen}>Détails<ChevronRight size={14} aria-hidden="true" /></Button>
        <span className="spacer" />
        {provider.discovery.mode === 'auto' && (
          <Button size="sm" variant="secondary" busy={st.isSyncing} onClick={() => void syncProvider(provider.id, 'manual')}><Icon name="refresh" size={14} />Synchroniser</Button>
        )}
      </footer>
      {editing && <EditProviderDialog provider={provider} onClose={() => setEditing(false)} />}
    </article>
  );
}

const AVAILABILITY: Record<string, { label: string; tone: BadgeTone }> = {
  verified: { label: 'Vérifié', tone: 'success' },
  listed: { label: 'Listé', tone: 'neutral' },
  restricted: { label: 'Restreint', tone: 'warning' },
  unavailable: { label: 'Indisponible', tone: 'danger' },
};

const DAY = 86_400_000;

function ProviderDetail({ provider, onBack }: { provider: StoredProvider; onBack(): void }) {
  const { db, syncProvider, removeProvider, setView } = useApp();
  const st = useProvider(provider, 50);
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [usage, setUsage] = useState<{ provider?: ProviderUsage; models: ModelUsage[] } | null>(null);
  const [events, setEvents] = useState<ActivityEvent[]>([]);
  const [filter, setFilter] = useState('');
  const preset = PROVIDER_PRESETS.find(p => p.id === provider.presetId);
  const endpoints = useMemo(() => previewEndpoints(provider.protocol, provider.baseUrl, provider.discovery.path), [provider]);

  useEffect(() => {
    const since = new Date(Date.now() - 30 * DAY).toISOString();
    void Promise.all([db.usage.byProvider(since), db.usage.byModel(since)]).then(([p, m]) => {
      const mine = p.find(x => x.providerId === provider.id);
      setUsage({ ...(mine && { provider: mine }), models: m.filter(x => x.providerId === provider.id) });
    });
    void db.activity.list({ source: 'provider', limit: 500 }).then(all => setEvents(all.filter(e => e.refType === 'provider' && e.refId === provider.id).slice(0, 20)));
  }, [db, provider.id, st.isSyncing]);

  const fq = filter.trim().toLowerCase();
  const list = [...st.own]
    .filter(m => !fq || m.modelId.toLowerCase().includes(fq) || m.displayName.toLowerCase().includes(fq))
    .sort((a, b) => Number(!!a.missingSince) - Number(!!b.missingSince) || a.displayName.localeCompare(b.displayName));
  const usedModels = new Map((usage?.models ?? []).map(m => [m.modelId, m]));

  return (
    <div className="page" aria-labelledby="provider-title">
      <button type="button" className="textlink page__back" onClick={onBack}><ArrowLeft size={14} aria-hidden="true" />Tous les fournisseurs</button>
      <header className="page__head">
        <div className="detailhead">
          <ProviderMark provider={provider} size={48} />
          <div>
            <h1 id="provider-title" className="page__title">{provider.name}</h1>
            <p className="page__subtitle"><Badge tone={st.status.tone} size="sm" dot>{st.status.label}</Badge> <span className="mono-inline">{provider.baseUrl}</span></p>
          </div>
        </div>
        <div className="page__actions">
          <Button variant="ghost" onClick={() => void st.runTest()} busy={st.testing}>Tester</Button>
          <Button variant="ghost" onClick={() => setEditing(true)}>Modifier</Button>
          {provider.discovery.mode === 'auto' && (
            <Button variant="secondary" busy={st.isSyncing} onClick={() => void syncProvider(provider.id, 'manual')}><Icon name="refresh" size={14} />Synchroniser</Button>
          )}
        </div>
      </header>
      {st.test && <TestResult result={st.test} />}
      {st.last?.status === 'failed' && !st.isSyncing && (
        <p className="notice notice--bad" role="status"><strong>Échec de la dernière synchronisation</strong><span>{st.last.errorMessage}</span></p>
      )}

      <div className="detail-grid">
        <section className="panel" aria-label="Configuration">
          <header className="panel__head"><h2>Configuration</h2></header>
          <div className="panel__body">
            <dl className="kv">
              <div><dt>Protocole</dt><dd>{PROTOCOL_LABEL[provider.protocol] ?? provider.protocol}</dd></div>
              <div><dt>Authentification</dt><dd>{AUTH_LABELS[provider.authScheme]}</dd></div>
              <div><dt>Clé</dt><dd>{provider.authScheme === 'none' ? 'Aucune requise' : st.binding?.hasSecret ? 'Dans le trousseau du système, liée à cette URL' : 'Absente : modifiez le fournisseur pour la saisir'}</dd></div>
              <div><dt>Modèles</dt><dd>{provider.discovery.mode === 'auto' ? `Découverte automatique${provider.autoSync ? ', synchronisée au plus une fois par jour' : ''}` : 'Liste saisie manuellement'}</dd></div>
              {provider.discovery.mode === 'auto' && <div><dt>Liste</dt><dd><code>GET {endpoints.models}</code></dd></div>}
              <div><dt>Messages</dt><dd><code>POST {endpoints.chat.replace('{model}', '<modèle>')}</code></dd></div>
              {Object.keys(provider.extraHeaders ?? {}).length > 0 && <div><dt>En-têtes</dt><dd>{Object.keys(provider.extraHeaders ?? {}).join(', ')}</dd></div>}
              <div><dt>Ajouté</dt><dd>{new Date(provider.createdAt).toLocaleDateString('fr-FR')}</dd></div>
            </dl>
            {preset && (
              <p className="row">
                <button type="button" className="link" onClick={() => void openExternal(preset.docsUrl)}>Documentation<Icon name="external" size={12} /></button>
                {preset.keyUrl && <button type="button" className="link" onClick={() => void openExternal(preset.keyUrl!)}>Gérer les clés<Icon name="external" size={12} /></button>}
              </p>
            )}
          </div>
        </section>

        <section className="panel" aria-label="Utilisation sur 30 jours">
          <header className="panel__head"><h2>Utilisation, 30 jours</h2><span className="panel__hint">Mesuré localement</span></header>
          <div className="panel__body">
            {!usage ? <p className="fine">Chargement…</p> : !usage.provider ? <p className="fine">Aucune requête envoyée à ce fournisseur sur la période.</p> : (
              <dl className="kv">
                <div><dt>Requêtes</dt><dd>{usage.provider.requests.toLocaleString('fr-FR')}</dd></div>
                <div><dt>Erreurs</dt><dd>{usage.provider.errors}</dd></div>
                <div><dt>Durée moyenne</dt><dd>{usage.provider.avgLatencyMs !== undefined ? `${(usage.provider.avgLatencyMs / 1000).toFixed(1)} s` : '—'}</dd></div>
                <div><dt>Modèles utilisés</dt><dd>{usage.models.length}</dd></div>
              </dl>
            )}
          </div>
        </section>
      </div>

      <section className="panel" aria-label="Modèles">
        <header className="panel__head">
          <h2>Modèles <span className="count">{st.active.length}</span></h2>
          {st.own.length > 8 && <input className="panel__filter" value={filter} onChange={e => setFilter(e.target.value)} placeholder="Filtrer" aria-label="Filtrer les modèles" />}
        </header>
        <div className="panel__body">
          {provider.discovery.mode === 'manual' && <ManualModels provider={provider} />}
          {list.length === 0 ? (
            <p className="fine">{st.own.length === 0 ? (provider.discovery.mode === 'auto' ? 'Aucun modèle : lancez une synchronisation.' : 'Ajoutez les identifiants documentés par le fournisseur.') : 'Aucun modèle ne correspond.'}</p>
          ) : (
            <div className="tablewrap">
              <table className="datatable">
                <thead><tr><th scope="col">Modèle</th><th scope="col">État</th><th scope="col" className="num">Contexte</th><th scope="col" className="num">Requêtes (30 j)</th></tr></thead>
                <tbody>
                  {list.slice(0, 300).map(m => {
                    const a = AVAILABILITY[m.availability] ?? AVAILABILITY.listed!;
                    const u = usedModels.get(m.modelId);
                    return (
                      <tr key={m.modelId} className={m.missingSince ? 'is-dim' : ''}>
                        <td><span className="cellstack"><span>{m.displayName}</span><code>{m.modelId}</code></span></td>
                        <td>{m.missingSince ? <span className="fine">Plus listé depuis {new Date(m.missingSince).toLocaleDateString('fr-FR')}</span> : <Badge tone={a.tone} size="sm">{a.label}</Badge>}</td>
                        <td className="num">{m.contextWindow ? m.contextWindow.toLocaleString('fr-FR') : '—'}</td>
                        <td className="num">{u ? u.requests : '—'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {list.length > 300 && <p className="fine">300 premiers modèles affichés ; filtrez ou ouvrez le catalogue.</p>}
            </div>
          )}
          {st.own.length > 0 && <p className="row"><button type="button" className="link" onClick={() => setView('models')}>Ouvrir le catalogue des modèles</button></p>}
        </div>
      </section>

      <div className="detail-grid">
        <section className="panel" aria-label="Synchronisations">
          <header className="panel__head"><h2>Synchronisations</h2></header>
          <div className="panel__body">
            {st.history.length === 0 ? <p className="fine">Aucune synchronisation enregistrée.</p> : (
              <ol className="history">
                {st.history.map(h => (
                  <li key={h.id} className={h.status}>
                    <span>{new Date(h.startedAt).toLocaleString('fr-FR')}</span>
                    <span>{h.trigger === 'auto' ? 'automatique' : h.trigger === 'setup' ? 'à l’ajout' : 'manuelle'}</span>
                    <span>{h.status === 'success' ? `${h.modelCount} modèles (+${h.addedCount} / −${h.removedCount})` : `Échec : ${h.errorMessage ?? h.errorKind}`}</span>
                  </li>
                ))}
              </ol>
            )}
          </div>
        </section>
        <section className="panel" aria-label="Activité">
          <header className="panel__head"><h2>Activité</h2></header>
          <div className="panel__body">
            {events.length === 0 ? <p className="fine">Aucun événement enregistré pour ce fournisseur.</p> : (
              <ol className="timeline">
                {events.map(e => (
                  <li key={e.id}>
                    <span className={`timeline__dot timeline__dot--${e.source}`} aria-hidden="true" />
                    <span className="timeline__title">{e.title}{e.detail && <span className="row-item__meta"> {e.detail}</span>}</span>
                    <time className="timeline__time" dateTime={e.createdAt}>{relativeTime(e.createdAt)}</time>
                  </li>
                ))}
              </ol>
            )}
          </div>
        </section>
      </div>

      <section className="panel panel--danger" aria-label="Supprimer">
        <div className="panel__body row">
          {confirmDelete ? (
            <>
              <span className="pcard__warn">Supprimer ce fournisseur, ses modèles et retirer sa clé du trousseau ? L’historique des conversations est conservé.</span>
              <span className="spacer" />
              <Button size="sm" variant="ghost" onClick={() => setConfirmDelete(false)}>Annuler</Button>
              <Button size="sm" variant="danger" onClick={() => void removeProvider(provider.id).then(onBack)}>Supprimer</Button>
            </>
          ) : (
            <>
              <span className="fine">Retire le fournisseur, ses modèles et sa clé du trousseau.</span>
              <span className="spacer" />
              <Button size="sm" variant="ghost" onClick={() => setConfirmDelete(true)}>Supprimer le fournisseur</Button>
            </>
          )}
        </div>
      </section>
      {editing && <EditProviderDialog provider={provider} onClose={() => setEditing(false)} />}
    </div>
  );
}

export function ProvidersView() {
  const { providers, focus } = useApp();
  const [adding, setAdding] = useState(false);
  const [selected, setSelected] = useState<string | null>(focus?.view === 'providers' ? focus.id : null);
  useEffect(() => {
    if (focus?.view === 'providers') setSelected(focus.id);
  }, [focus]);
  const current = providers.find(p => p.id === selected);
  if (current) return <ProviderDetail key={current.id} provider={current} onBack={() => setSelected(null)} />;
  return (
    <div className="page" aria-labelledby="providers-title">
      <header className="page__head">
        <div>
          <h1 id="providers-title" className="page__title">Fournisseurs</h1>
          <p className="page__subtitle">Vos clés restent dans le trousseau du système. Les requêtes partent directement de cette machine.</p>
        </div>
        <div className="page__actions">
          <Button variant="primary" onClick={() => setAdding(true)}><Icon name="plus" size={16} />Ajouter un fournisseur</Button>
        </div>
      </header>
      {providers.length === 0 ? (
        <div className="page__empty">
          <EmptyState
            icon={<PlugZap size={24} strokeWidth={1.6} />}
            title="Aucun fournisseur connecté"
            description="Choisissez un service préconfiguré ou indiquez l’URL de n’importe quelle API compatible."
            action={<Button variant="primary" onClick={() => setAdding(true)}>Ajouter un fournisseur</Button>}
          />
        </div>
      ) : (
        <div className="pcards">{providers.map(p => <ProviderCard key={p.id} provider={p} onOpen={() => setSelected(p.id)} />)}</div>
      )}
      {adding && <AddProviderDialog onClose={() => setAdding(false)} />}
    </div>
  );
}
