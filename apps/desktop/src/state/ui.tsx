import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { useApp, type ViewId } from './store';

/** Interface preferences (Customization Studio). Stored in the local settings table. */
export interface UiPrefs {
  /** `manual`: the collapse button decides. `auto`: collapsed below 1200 px wide. */
  sidebar: 'manual' | 'auto';
  /** Views hidden from the sidebar (still reachable with Ctrl/⌘ K). */
  hiddenViews: ViewId[];
  /** View shown at startup; `last` restores the previous session's view. */
  startView: ViewId | 'last';
  editorFontSize: number;
  editorWrap: boolean;
}

export const DEFAULT_UI: UiPrefs = { sidebar: 'manual', hiddenViews: [], startView: 'home', editorFontSize: 13, editorWrap: false };

const KEY = 'ui.prefs';
const LAST_VIEW = 'ui.lastView';
/** Settings written by the workspace panels (Splitter + panel toggles). */
export const LAYOUT_KEYS = ['layout.explorer', 'layout.agent', 'layout.bottom', 'workspace.panels'];

interface UiCtx {
  ui: UiPrefs;
  setUi(patch: Partial<UiPrefs>): void;
  resetLayout(): Promise<void>;
}

const Ctx = createContext<UiCtx | null>(null);

function sanitize(raw: Partial<UiPrefs> | null): UiPrefs {
  const p = { ...DEFAULT_UI, ...(raw ?? {}) };
  return {
    sidebar: p.sidebar === 'auto' ? 'auto' : 'manual',
    hiddenViews: Array.isArray(p.hiddenViews) ? p.hiddenViews.filter(v => typeof v === 'string' && v !== 'home' && v !== 'appearance') : [],
    startView: typeof p.startView === 'string' ? p.startView : 'home',
    editorFontSize: Math.min(20, Math.max(11, Number(p.editorFontSize) || 13)),
    editorWrap: !!p.editorWrap,
  };
}

export function UiProvider({ children }: { children: ReactNode }) {
  const { db, view, setView } = useApp();
  const [ui, setState] = useState<UiPrefs>(DEFAULT_UI);
  const booted = useRef(false);

  useEffect(() => {
    void Promise.all([db.settings.get<Partial<UiPrefs> | null>(KEY, null), db.settings.get<ViewId | null>(LAST_VIEW, null)]).then(([raw, last]) => {
      const prefs = sanitize(raw);
      setState(prefs);
      const start = prefs.startView === 'last' ? last : prefs.startView;
      if (start && start !== 'home') setView(start);
      booted.current = true;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db]);

  useEffect(() => {
    if (booted.current) void db.settings.set(LAST_VIEW, view);
  }, [db, view]);

  const setUi = useCallback(
    (patch: Partial<UiPrefs>) =>
      setState(cur => {
        const next = sanitize({ ...cur, ...patch });
        void db.settings.set(KEY, next);
        return next;
      }),
    [db],
  );

  const resetLayout = useCallback(async () => {
    for (const k of LAYOUT_KEYS) await db.settings.delete(k);
  }, [db]);

  return <Ctx.Provider value={{ ui, setUi, resetLayout }}>{children}</Ctx.Provider>;
}

export function useUi(): UiCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error('useUi outside UiProvider');
  return c;
}
