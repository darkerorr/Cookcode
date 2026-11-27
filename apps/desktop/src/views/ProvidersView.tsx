import { useEffect, useState } from 'react';
import { PROVIDER_PRESETS, createProviderConfig, listAdapters, providerFromPreset, type ConnectionTestResult, type ProviderPreset } from '@cookcode/providers';
import { ERROR_KIND_LABELS, ProviderError, validateBaseUrl, type AuthScheme, type ProtocolId, type ProviderConfig } from '@cookcode/shared';
import type { StoredProvider, SyncRecord } from '@cookcode/database';
import { useApp } from '../state/store';
import { secureStore } from '../lib/native';
import { BrandMark } from '../components/brand';
import { Button, Dialog, Empty, Field, Icon, ProviderMark, relativeTime } from '../components/ui';
import { Menu } from '../components/menu';
import { Badge, EmptyState } from '@cookcode/ui-arc';
import { Ellipsis, PlugZap } from 'lucide-react';
import { openExternal } from '../lib/native';

const AUTH_LABELS: Record<AuthScheme, string> = {
  bearer: 'En-tête Authorization: Bearer',
  'x-api-key': 'En-tête x-api-key',
  'x-goog-api-key': 'En-tête x-goog-api-key',
  none: 'Aucune (serveur local)',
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

  const pick = (p: ProviderPreset | 'custom') => {
    setPreset(p);
    setTest(null);
    setError(undefined);
    if (p === 'custom') {
      setName(''); setBaseUrl(''); setAuth('bearer'); setProtocol('openai-compatible'); setDiscovery('auto');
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
      : createProviderConfig({ name, protocol, baseUrl, authScheme: auth, extraHeaders: parseHeaders(), discovery: { mode: discovery } });
    // keep the same id across "test" and "save" so the binding is reused
    return draftId ? { ...base, id: draftId } : base;
  };

  const urlCheck = baseUrl ? validateBaseUrl(baseUrl) : null;
  const needsKey = auth !== 'none';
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
        <div className="presets">
          {PROVIDER_PRESETS.map(p => (
            <button key={p.id} type="button" className="preset" onClick={() => pick(p)}>
              <BrandMark presetId={p.id} name={p.name} size={36} />
              <span className="preset__name">{p.name}</span>
              <span className="preset__meta">{p.local ? 'Local' : p.protocol === 'openai-compatible' ? 'Compatible OpenAI' : p.protocol === 'anthropic' ? 'API Messages' : 'API Gemini'}</span>
            </button>
          ))}
          <button type="button" className="preset preset--custom" onClick={() => pick('custom')}>
            <span className="preset__plus"><Icon name="plus" /></span>
            <span className="preset__name">Personnalisé</span>
            <span className="preset__meta">Toute URL compatible</span>
          </button>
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

const PROTOCOL_LABEL: Record<string, string> = {
  'openai-compatible': 'Compatible OpenAI',
  anthropic: 'API Messages',
  gemini: 'API Gemini',
};

function hostOf(url: string): string {
  try {
    const u = new URL(url);
    return u.host + (u.pathname === '/' ? '' : u.pathname);
  } catch {
    return url;
  }
}

function ProviderCard({ provider }: { provider: StoredProvider }) {
  const { db, bindings, models, syncing, syncProvider, testProvider, removeProvider, addManualModel, removeModel, notify } = useApp();
  const [history, setHistory] = useState<SyncRecord[]>([]);
  const [showHistory, setShowHistory] = useState(false);
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [testing, setTesting] = useState(false);
  const [test, setTest] = useState<ConnectionTestResult | null>(null);
  const [manualId, setManualId] = useState('');
  const binding = bindings[provider.id];
  const own = models.filter(m => m.providerId === provider.id);
  const active = own.filter(m => !m.missingSince);
  const verified = active.filter(m => m.availability === 'verified').length;
  const isSyncing = syncing.has(provider.id);

  useEffect(() => {
    void db.syncHistory.list(provider.id, 10).then(setHistory);
  }, [db, provider.id, isSyncing]);

  const last = history[0];
  const lastSuccess = history.find(h => h.status === 'success');
  const keyMissing = provider.authScheme !== 'none' && !binding?.hasSecret;
  const status = isSyncing
    ? { tone: 'info' as const, label: 'Synchronisation…' }
    : keyMissing
      ? { tone: 'danger' as const, label: 'Clé manquante' }
      : last?.status === 'failed'
        ? { tone: 'warning' as const, label: 'Dernière synchro en échec' }
        : { tone: 'success' as const, label: provider.authScheme === 'none' ? 'Serveur local' : 'Connecté' };

  const runTest = async () => {
    setTesting(true);
    try {
      setTest(await testProvider(provider));
    } finally {
      setTesting(false);
    }
  };

  return (
    <article className={`pcard ${isSyncing ? 'is-busy' : ''}`} aria-label={provider.name}>
      <header className="pcard__head">
        <ProviderMark provider={provider} size={40} />
        <div className="pcard__title">
          <h3>{provider.name}</h3>
          <span className="pcard__host" title={provider.baseUrl}>{hostOf(provider.baseUrl)}</span>
        </div>
        <Badge tone={status.tone} size="sm" dot>{status.label}</Badge>
        <Menu
          label={`Actions pour ${provider.name}`}
          trigger={<Ellipsis size={17} aria-hidden="true" />}
          items={[
            { label: 'Tester la connexion', onSelect: () => void runTest(), disabled: testing },
            { label: 'Modifier', onSelect: () => setEditing(true) },
            { label: showHistory ? 'Masquer l’historique' : 'Historique des synchronisations', onSelect: () => setShowHistory(v => !v) },
            { label: 'Supprimer', danger: true, onSelect: () => setConfirmDelete(true) },
          ]}
        />
      </header>

      <dl className="pcard__facts">
        <div><dt>Modèles</dt><dd>{active.length}{verified > 0 && <span className="pcard__sub"> dont {verified} vérifié{verified > 1 ? 's' : ''}</span>}</dd></div>
        <div><dt>Protocole</dt><dd>{PROTOCOL_LABEL[provider.protocol] ?? provider.protocol}</dd></div>
        <div><dt>{provider.discovery.mode === 'auto' ? 'Synchronisé' : 'Modèles'}</dt><dd>{provider.discovery.mode === 'auto' ? relativeTime(lastSuccess?.finishedAt) : 'Liste manuelle'}</dd></div>
        <div><dt>Clé</dt><dd>{provider.authScheme === 'none' ? 'Aucune requise' : binding?.hasSecret ? 'Trousseau système' : 'Absente'}</dd></div>
      </dl>

      {last?.status === 'failed' && !isSyncing && (
        <p className="notice notice--bad" role="status"><strong>Échec de la dernière synchronisation</strong><span>{last.errorMessage}</span></p>
      )}
      {test && <TestResult result={test} />}
      {testing && <p className="pcard__inline"><span className="spinner spinner--xs" aria-hidden="true" />Test de connexion en cours…</p>}

      {provider.discovery.mode === 'manual' && (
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
      )}

      {showHistory && (
        <ol className="history">
          {history.length === 0 && <li>Aucune synchronisation enregistrée.</li>}
          {history.map(h => (
            <li key={h.id} className={h.status}>
              <span>{new Date(h.startedAt).toLocaleString('fr-FR')}</span>
              <span>{h.trigger === 'auto' ? 'automatique' : h.trigger === 'setup' ? 'à l’ajout' : 'manuelle'}</span>
              <span>{h.status === 'success' ? `${h.modelCount} modèles (+${h.addedCount} / −${h.removedCount})` : `Échec : ${h.errorMessage ?? h.errorKind}`}</span>
            </li>
          ))}
        </ol>
      )}

      <footer className="pcard__foot">
        {confirmDelete ? (
          <>
            <span className="pcard__warn">Supprimer ce fournisseur, ses modèles et retirer sa clé du trousseau ?</span>
            <Button size="sm" variant="ghost" onClick={() => setConfirmDelete(false)}>Annuler</Button>
            <Button size="sm" variant="danger" onClick={() => void removeProvider(provider.id)}>Supprimer</Button>
          </>
        ) : (
          <>
            <span className="spacer" />
            {provider.discovery.mode === 'auto' && (
              <Button size="sm" variant="secondary" busy={isSyncing} onClick={() => void syncProvider(provider.id, 'manual')}><Icon name="refresh" size={14} />Synchroniser</Button>
            )}
          </>
        )}
      </footer>
      {editing && <EditProviderDialog provider={provider} onClose={() => setEditing(false)} />}
    </article>
  );
}

export function ProvidersView() {
  const { providers } = useApp();
  const [adding, setAdding] = useState(false);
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
        <div className="pcards">{providers.map(p => <ProviderCard key={p.id} provider={p} />)}</div>
      )}
      {adding && <AddProviderDialog onClose={() => setAdding(false)} />}
    </div>
  );
}
