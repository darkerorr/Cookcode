import { useEffect, useState, type ReactNode } from 'react';
import { Activity, BarChart3, Boxes, Code2, Columns2, FolderKanban, GitBranch, House, MessageSquare, Palette, PanelLeftClose, PanelLeftOpen, PlugZap, Search, ShieldCheck } from 'lucide-react';
import { HomeView } from './views/HomeView';
import { ChatView } from './views/ChatView';
import { CompareView } from './views/CompareView';
import { ModelsView } from './views/ModelsView';
import { ProvidersView } from './views/ProvidersView';
import { AppearanceView } from './views/AppearanceView';
import { PrivacyView } from './views/PrivacyView';
import { GithubView } from './views/github/GithubView';
import { WorkspaceView } from './views/workspace/WorkspaceView';
import { ProjectsView } from './views/ProjectsView';
import { AnalyticsView } from './views/AnalyticsView';
import { ActivityView } from './views/ActivityView';
import { CommandPalette } from './components/CommandPalette';
import { useAgents } from './state/agent';
import { useUi } from './state/ui';
import { useApp, type ViewId } from './state/store';
import { useGithub } from './state/github';
import { Icon } from './components/ui';

interface NavItem {
  id: ViewId;
  label: string;
  icon: ReactNode;
  /** Extra words matched by the command palette. */
  keywords?: string;
}

const ICON = { size: 17, strokeWidth: 1.8, 'aria-hidden': true } as const;

const SECTIONS: Array<{ title?: string; items: NavItem[] }> = [
  { items: [{ id: 'home', label: 'Vue d’ensemble', icon: <House {...ICON} /> }] },
  {
    title: 'Développement',
    items: [
      { id: 'workspace', label: 'Espace de développement', icon: <Code2 {...ICON} /> },
      { id: 'projects', label: 'Projets', icon: <FolderKanban {...ICON} /> },
      { id: 'github', label: 'GitHub', icon: <GitBranch {...ICON} /> },
    ],
  },
  {
    title: 'Studio IA',
    items: [
      { id: 'chat', label: 'Chat', icon: <MessageSquare {...ICON} /> },
      { id: 'compare', label: 'Comparer', icon: <Columns2 {...ICON} /> },
      { id: 'models', label: 'Modèles', icon: <Boxes {...ICON} /> },
    ],
  },
  { title: 'Connexions', items: [{ id: 'providers', label: 'Fournisseurs', icon: <PlugZap {...ICON} /> }] },
  {
    title: 'Suivi',
    items: [
      { id: 'analytics', label: 'Statistiques', icon: <BarChart3 {...ICON} /> },
      { id: 'activity', label: 'Activité', icon: <Activity {...ICON} /> },
    ],
  },
  {
    title: 'Préférences',
    items: [
      { id: 'appearance', label: 'Personnalisation', keywords: 'apparence thème couleurs barre latérale éditeur', icon: <Palette {...ICON} /> },
      { id: 'privacy', label: 'Données et sécurité', icon: <ShieldCheck {...ICON} /> },
    ],
  },
];

export const ALL_VIEWS = SECTIONS.flatMap(s => s.items);

const COLLAPSE_KEY = 'ui.sidebarCollapsed';

function useMediaQuery(query: string): boolean {
  const [match, setMatch] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const on = () => setMatch(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, [query]);
  return match;
}

function Sidebar() {
  const { view, setView, providers, models, db } = useApp();
  const { account } = useGithub();
  const { live } = useAgents();
  const waiting = Object.values(live).filter(t => t.record.status === 'waiting_approval').length;
  const { ui, setUi } = useUi();
  const [manual, setManual] = useState(false);
  const narrow = useMediaQuery('(max-width: 1200px)');
  const collapsed = ui.sidebar === 'auto' ? narrow : manual;

  useEffect(() => {
    void db.settings.get<boolean>(COLLAPSE_KEY, false).then(setManual);
  }, [db]);
  const toggle = () => {
    const next = !collapsed;
    // Using the button takes back manual control of the sidebar.
    if (ui.sidebar === 'auto') setUi({ sidebar: 'manual' });
    setManual(next);
    void db.settings.set(COLLAPSE_KEY, next);
  };
  const hidden = new Set(ui.hiddenViews);

  // Real counts only: providers configured, models currently listed.
  const counts: Partial<Record<ViewId, number>> = {
    providers: providers.length,
    models: models.filter(m => !m.missingSince).length,
  };

  return (
    <nav className={`sidebar chrome ${collapsed ? 'is-collapsed' : ''}`} aria-label="Navigation principale">
      <div className="sidebar__brand">
        <img src="/cookcode-mark.svg" alt="" width={28} height={28} />
        <span className="sidebar__name">CookCode</span>
      </div>
      <button type="button" className="navitem sidebar__search" onClick={() => window.dispatchEvent(new Event('cookcode:palette'))} aria-label="Rechercher (Ctrl+K)" {...(collapsed && { 'data-tooltip': 'Rechercher (Ctrl+K)', 'data-tooltip-side': 'right' })}>
        <Search {...ICON} />
        <span className="navitem__label">Rechercher</span>
        <kbd className="navitem__kbd">Ctrl K</kbd>
      </button>
      <div className="sidebar__sections">
        {SECTIONS.map((section, i) => ({ ...section, items: section.items.filter(item => !hidden.has(item.id) || view === item.id) })).filter(section => section.items.length > 0).map((section, i) => (
          <div className="sidebar__section" key={section.title ?? i}>
            {section.title && <p className="sidebar__heading">{section.title}</p>}
            <ul>
              {section.items.map(item => (
                <li key={item.id}>
                  <button
                    type="button"
                    className={`navitem ${view === item.id ? 'is-active' : ''}`}
                    aria-current={view === item.id ? 'page' : undefined}
                    aria-label={item.label}
                    onClick={() => setView(item.id)}
                    {...(collapsed && { 'data-tooltip': item.label, 'data-tooltip-side': 'right' })}
                  >
                    {item.icon}
                    <span className="navitem__label">{item.label}</span>
                    {counts[item.id] ? <span className="navitem__count">{counts[item.id]}</span> : null}
                    {item.id === 'github' && account && <span className="navitem__dot" aria-label="Connecté" />}
                    {item.id === 'workspace' && waiting > 0 && <span className="navitem__badge" aria-label={`${waiting} tâche(s) en attente d’approbation`}>{waiting}</span>}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <button type="button" className="navitem sidebar__collapse" onClick={toggle} aria-label={collapsed ? 'Déplier la barre latérale' : 'Replier la barre latérale'} aria-pressed={collapsed}>
        {collapsed ? <PanelLeftOpen {...ICON} /> : <PanelLeftClose {...ICON} />}
        <span className="navitem__label">Replier</span>
      </button>
    </nav>
  );
}

export function App() {
  const { view, toasts, dismissToast } = useApp();
  return (
    <div className="shell">
      <Sidebar />
      <main className="stage" id="main">
        {view === 'home' && <HomeView />}
        {view === 'workspace' && <WorkspaceView />}
        {view === 'projects' && <ProjectsView />}
        {view === 'analytics' && <AnalyticsView />}
        {view === 'activity' && <ActivityView />}
        {view === 'chat' && <ChatView />}
        {view === 'compare' && <CompareView />}
        {view === 'models' && <ModelsView />}
        {view === 'providers' && <ProvidersView />}
        {view === 'github' && <GithubView />}
        {view === 'appearance' && <AppearanceView />}
        {view === 'privacy' && <PrivacyView />}
      </main>
      <CommandPalette views={ALL_VIEWS} />
      <div className="toasts" role="status" aria-live="polite">
        {toasts.map(t => (
          <div key={t.id} className={`toast toast--${t.tone}`}>
            <span>{t.text}</span>
            <button type="button" className="iconbtn iconbtn--sm" onClick={() => dismissToast(t.id)} aria-label="Fermer la notification"><Icon name="close" size={14} /></button>
          </div>
        ))}
      </div>
    </div>
  );
}
