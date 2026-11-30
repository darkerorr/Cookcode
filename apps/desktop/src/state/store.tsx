import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { openDatabase, type Database, type StoredModel, type StoredProvider, type StoredTheme, type SyncTrigger } from '@cookcode/database';
import { ChatService } from '@cookcode/chat-engine';
import { isSyncDue, syncProviderModels, type CatalogEntry, type SyncOutcome } from '@cookcode/model-registry';
import { getAdapter, type ConnectionTestResult } from '@cookcode/providers';
import {
  BUILT_IN_THEMES,
  DEFAULT_PREFS,
  applyTheme,
  createCustomTheme,
  getBuiltInTheme,
  resolveTheme,
  sanitizePrefs,
  type AppearancePrefs,
  type ThemeDefinition,
} from '@cookcode/theme-engine';
import { ProviderError, UNKNOWN_CAPABILITIES, type ProviderConfig } from '@cookcode/shared';
import { nativeExecutor, nativeTransport, secureStore, type BindingStatus } from '../lib/native';

export type ViewId = 'home' | 'workspace' | 'chat' | 'compare' | 'models' | 'projects' | 'providers' | 'github' | 'analytics' | 'activity' | 'appearance' | 'privacy';

export interface Toast {
  id: number;
  tone: 'info' | 'success' | 'error';
  text: string;
}

interface AppState {
  db: Database;
  chat: ChatService;
  providers: StoredProvider[];
  bindings: Record<string, BindingStatus>;
  models: StoredModel[];
  favorites: Set<string>;
  catalog: CatalogEntry[];
  syncing: Set<string>;
  prefs: AppearancePrefs;
  themes: ThemeDefinition[];
  customThemes: StoredTheme[];
  view: ViewId;
  toasts: Toast[];
  compareSeed: string[];
  /** Conversation the chat view should open next (set from the dashboard). */
  pendingConversation: string | null;
  openConversation(id: string | null): void;
  /** Item a view should open next (provider, project, model key), set from the palette or the dashboard. */
  focus: { view: ViewId; id: string; seq: number } | null;
  openItem(view: ViewId, id: string): void;
  setCompareSeed(keys: string[]): void;
  setView(v: ViewId): void;
  notify(text: string, tone?: Toast['tone']): void;
  dismissToast(id: number): void;
  addProvider(config: ProviderConfig, apiKey: string | undefined): Promise<void>;
  updateProvider(p: StoredProvider, apiKey?: string): Promise<void>;
  removeProvider(id: string): Promise<void>;
  testProvider(p: ProviderConfig): Promise<ConnectionTestResult>;
  syncProvider(id: string, trigger: SyncTrigger): Promise<SyncOutcome | undefined>;
  addManualModel(providerId: string, modelId: string, displayName?: string): Promise<void>;
  removeModel(providerId: string, modelId: string): Promise<void>;
  toggleFavorite(providerId: string, modelId: string): Promise<void>;
  setPrefs(patch: Partial<AppearancePrefs>): void;
  saveCustomTheme(t: StoredTheme): Promise<void>;
  deleteCustomTheme(id: string): Promise<void>;
  reloadModels(): Promise<void>;
}

const Ctx = createContext<AppState | null>(null);

export function useApp(): AppState {
  const v = useContext(Ctx);
  if (!v) throw new Error('useApp outside AppProvider');
  return v;
}

export const favKey = (providerId: string, modelId: string) => `${providerId}\u0000${modelId}`;

function errorText(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

function useReducedMotionQuery(): boolean {
  const [reduced, setReduced] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => {
    const q = window.matchMedia('(prefers-reduced-motion: reduce)');
    const on = () => setReduced(q.matches);
    q.addEventListener('change', on);
    return () => q.removeEventListener('change', on);
  }, []);
  return reduced;
}

export function AppProvider({ db, children }: { db: Database; children: ReactNode }) {
  const chat = useMemo(() => new ChatService(db, nativeTransport), [db]);
  const [providers, setProviders] = useState<StoredProvider[]>([]);
  const [bindings, setBindings] = useState<Record<string, BindingStatus>>({});
  const [models, setModels] = useState<StoredModel[]>([]);
  const [favorites, setFavorites] = useState<Set<string>>(new Set());
  const [syncing, setSyncing] = useState<Set<string>>(new Set());
  const [prefs, setPrefsState] = useState<AppearancePrefs>(DEFAULT_PREFS);
  const [customThemes, setCustomThemes] = useState<StoredTheme[]>([]);
  const [view, setView] = useState<ViewId>('home');
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [compareSeed, setCompareSeed] = useState<string[]>([]);
  const [pendingConversation, setPendingConversation] = useState<string | null>(null);
  const [focus, setFocus] = useState<{ view: ViewId; id: string; seq: number } | null>(null);
  const toastId = useRef(0);
  const systemReduced = useReducedMotionQuery();

  const notify = useCallback((text: string, tone: Toast['tone'] = 'info') => {
    const id = ++toastId.current;
    setToasts(t => [...t.slice(-3), { id, tone, text }]);
    window.setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), tone === 'error' ? 8000 : 4500);
  }, []);
  const dismissToast = useCallback((id: number) => setToasts(t => t.filter(x => x.id !== id)), []);

  const reloadProviders = useCallback(async () => {
    const list = await db.providers.list();
    setProviders(list);
    const entries = await Promise.all(list.map(async p => [p.id, await secureStore.status(p.id)] as const));
    setBindings(Object.fromEntries(entries));
    return list;
  }, [db]);

  const reloadModels = useCallback(async () => {
    const [m, f] = await Promise.all([db.models.listAll(), db.favorites.list()]);
    setModels(m);
    setFavorites(new Set(f.map(x => favKey(x.providerId, x.modelId))));
  }, [db]);

  const syncProvider = useCallback(
    async (id: string, trigger: SyncTrigger) => {
      const p = await db.providers.get(id);
      if (!p) return undefined;
      setSyncing(s => new Set(s).add(id));
      try {
        const outcome = await syncProviderModels(db, nativeTransport, p, trigger);
        await reloadModels();
        void db.activity.record(
          outcome.ok
            ? { source: 'provider', kind: 'provider.synced', title: `${p.name} : ${outcome.diff.total} modèle(s) synchronisé(s)`, ...(outcome.diff.added || outcome.diff.removed ? { detail: `+${outcome.diff.added} / −${outcome.diff.removed}` } : {}), refType: 'provider', refId: p.id }
            : { source: 'provider', kind: 'provider.sync_failed', title: `${p.name} : échec de synchronisation`, detail: outcome.error.message, refType: 'provider', refId: p.id },
        ).catch(() => undefined);
        if (trigger !== 'auto') {
          if (outcome.ok) {
            const { total, added, removed } = outcome.diff;
            notify(`${p.name} : ${total} modèle(s) listé(s)${added ? `, ${added} nouveau(x)` : ''}${removed ? `, ${removed} retiré(s)` : ''}.`, 'success');
          } else {
            notify(`${p.name} : ${outcome.error.message}`, 'error');
          }
        }
        return outcome;
      } finally {
        setSyncing(s => {
          const n = new Set(s);
          n.delete(id);
          return n;
        });
      }
    },
    [db, notify, reloadModels],
  );

  // Boot: load data, then run due automatic syncs in the background.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [list] = await Promise.all([reloadProviders(), reloadModels()]);
      setPrefsState(sanitizePrefs(await db.settings.get('appearance', DEFAULT_PREFS), DEFAULT_PREFS));
      setCustomThemes(await db.themes.list());
      for (const p of list) {
        if (cancelled) return;
        if (!p.enabled || !p.autoSync || p.discovery.mode !== 'auto') continue;
        if (isSyncDue(await db.syncHistory.lastSuccess(p.id))) void syncProvider(p.id, 'auto');
      }
    })().catch(e => notify(`Chargement impossible : ${errorText(e)}`, 'error'));
    return () => {
      cancelled = true;
    };
  }, [db, notify, reloadModels, reloadProviders, syncProvider]);

  const themes = useMemo<ThemeDefinition[]>(
    () => [
      ...BUILT_IN_THEMES,
      ...customThemes.flatMap(t => {
        const base = getBuiltInTheme(t.baseThemeId);
        return base ? [createCustomTheme(t.id, base, { ...t.overrides as object, name: t.name })] : [];
      }),
    ],
    [customThemes],
  );

  // Apply the active theme to <html>.
  useEffect(() => {
    const theme = themes.find(t => t.id === prefs.themeId) ?? BUILT_IN_THEMES[0]!;
    applyTheme(document.documentElement, resolveTheme(theme, prefs, systemReduced));
  }, [themes, prefs, systemReduced]);

  const setPrefs = useCallback(
    (patch: Partial<AppearancePrefs>) => {
      setPrefsState(prev => {
        const next = { ...prev, ...patch };
        void db.settings.set('appearance', next).catch(e => notify(`Préférences non enregistrées : ${errorText(e)}`, 'error'));
        return next;
      });
    },
    [db, notify],
  );

  const addProvider = useCallback(
    async (config: ProviderConfig, apiKey: string | undefined) => {
      // Bind first: if the key cannot be stored, nothing is created.
      if (config.authScheme !== 'none' && !apiKey?.trim()) {
        throw new ProviderError({ kind: 'config', message: 'La clé API est obligatoire pour ce fournisseur.' });
      }
      await secureStore.bind(config.id, config.baseUrl, config.authScheme, apiKey);
      try {
        await db.providers.insert(config, { secretRef: config.authScheme === 'none' ? null : `provider:${config.id}` });
      } catch (e) {
        await secureStore.unbind(config.id).catch(() => undefined);
        throw e;
      }
      await reloadProviders();
      void db.activity.record({ source: 'provider', kind: 'provider.added', title: `Fournisseur ajouté : ${config.name}`, refType: 'provider', refId: config.id }).catch(() => undefined);
      if (config.discovery.mode === 'auto') await syncProvider(config.id, 'setup');
      else notify(`${config.name} ajouté. Ajoutez maintenant les identifiants de modèles.`, 'success');
    },
    [db, notify, reloadProviders, syncProvider],
  );

  const updateProvider = useCallback(
    async (p: StoredProvider, apiKey?: string) => {
      await secureStore.bind(p.id, p.baseUrl, p.authScheme, apiKey);
      await db.providers.update({ ...p, secretRef: p.authScheme === 'none' ? null : `provider:${p.id}` });
      await reloadProviders();
      notify(`${p.name} mis à jour.`, 'success');
    },
    [db, notify, reloadProviders],
  );

  const removeProvider = useCallback(
    async (id: string) => {
      const p = providers.find(x => x.id === id);
      await secureStore.unbind(id);
      await db.providers.delete(id);
      void db.activity.record({ source: 'provider', kind: 'provider.removed', title: `Fournisseur supprimé : ${p?.name ?? id}` }).catch(() => undefined);
      await Promise.all([reloadProviders(), reloadModels()]);
      notify(`${p?.name ?? 'Fournisseur'} supprimé, clé retirée du trousseau.`, 'success');
    },
    [db, notify, providers, reloadModels, reloadProviders],
  );

  const testProvider = useCallback((p: ProviderConfig) => getAdapter(p.protocol).testConnection({ provider: p, transport: nativeTransport }), []);

  const addManualModel = useCallback(
    async (providerId: string, modelId: string, displayName?: string) => {
      const id = modelId.trim();
      if (!id) throw new ProviderError({ kind: 'config', message: "L'identifiant du modèle est vide." });
      await db.models.addManual({
        providerId,
        modelId: id,
        displayName: displayName?.trim() || id,
        inputModalities: [],
        outputModalities: [],
        capabilities: { ...UNKNOWN_CAPABILITIES },
        availability: 'listed',
        source: 'user',
      });
      await reloadModels();
    },
    [db, reloadModels],
  );

  const removeModel = useCallback(
    async (providerId: string, modelId: string) => {
      await db.models.remove(providerId, modelId);
      await reloadModels();
    },
    [db, reloadModels],
  );

  const toggleFavorite = useCallback(
    async (providerId: string, modelId: string) => {
      const key = favKey(providerId, modelId);
      const next = !favorites.has(key);
      setFavorites(s => {
        const n = new Set(s);
        if (next) n.add(key);
        else n.delete(key);
        return n;
      });
      await db.favorites.set({ providerId, modelId }, next);
    },
    [db, favorites],
  );

  const saveCustomTheme = useCallback(
    async (t: StoredTheme) => {
      await db.themes.save(t);
      setCustomThemes(await db.themes.list());
    },
    [db],
  );
  const deleteCustomTheme = useCallback(
    async (id: string) => {
      await db.themes.delete(id);
      setCustomThemes(await db.themes.list());
      if (prefs.themeId === id) setPrefs({ themeId: DEFAULT_PREFS.themeId });
    },
    [db, prefs.themeId, setPrefs],
  );

  const catalog = useMemo<CatalogEntry[]>(() => {
    const names = new Map(providers.map(p => [p.id, p.name]));
    return models
      .filter(m => names.has(m.providerId))
      .map(m => ({ ...m, providerName: names.get(m.providerId)!, favorite: favorites.has(favKey(m.providerId, m.modelId)) }));
  }, [models, providers, favorites]);

  const value: AppState = {
    db, chat, providers, bindings, models, favorites, catalog, syncing, prefs, themes, customThemes, view, toasts, compareSeed, setCompareSeed, pendingConversation,
    openConversation: (id: string | null) => {
      setPendingConversation(id);
      setView('chat');
    },
    focus,
    openItem: (v: ViewId, id: string) => {
      setFocus(f => ({ view: v, id, seq: (f?.seq ?? 0) + 1 }));
      setView(v);
    },
    setView, notify, dismissToast, addProvider, updateProvider, removeProvider, testProvider, syncProvider,
    addManualModel, removeModel, toggleFavorite, setPrefs, saveCustomTheme, deleteCustomTheme, reloadModels,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

let boot: Promise<Database> | null = null;

/** Opens the database once per app session, even if React runs the boot effect twice (StrictMode). */
export function bootDatabase(): Promise<Database> {
  boot ??= (async () => {
    const db = await openDatabase(nativeExecutor);
    await db.messages.recoverInterrupted();
    await db.agentTasks.recoverInterrupted();
    return db;
  })();
  boot.catch(() => {
    boot = null; // allow a retry after a failure
  });
  return boot;
}
