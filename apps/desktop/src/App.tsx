import { useEffect, useState, type ReactNode } from 'react';
import { Boxes, Columns2, GitBranch, House, MessageSquare, Palette, PanelLeftClose, PanelLeftOpen, PlugZap, ShieldCheck } from 'lucide-react';
import { HomeView } from './views/HomeView';
import { ChatView } from './views/ChatView';
import { CompareView } from './views/CompareView';
import { ModelsView } from './views/ModelsView';
import { ProvidersView } from './views/ProvidersView';
import { AppearanceView } from './views/AppearanceView';
import { PrivacyView } from './views/PrivacyView';
import { GithubView } from './views/github/GithubView';
import { useApp, type ViewId } from './state/store';
import { useGithub } from './state/github';
import { Icon } from './components/ui';

interface NavItem {
  id: ViewId;
  label: string;
  icon: ReactNode;
}

const ICON = { size: 17, strokeWidth: 1.8, 'aria-hidden': true } as const;

const SECTIONS: Array<{ title?: string; items: NavItem[] }> = [
  { items: [{ id: 'home', label: 'Vue d’ensemble', icon: <House {...ICON} /> }] },
  {
    title: 'Studio IA',
    items: [
      { id: 'chat', label: 'Chat', icon: <MessageSquare {...ICON} /> },
      { id: 'compare', label: 'Comparer', icon: <Columns2 {...ICON} /> },
      { id: 'models', label: 'Modèles', icon: <Boxes {...ICON} /> },
    ],
  },
  {
    title: 'Connexions',
    items: [
      { id: 'providers', label: 'Fournisseurs', icon: <PlugZap {...ICON} /> },
      { id: 'github', label: 'GitHub', icon: <GitBranch {...ICON} /> },
    ],
  },
  {
    title: 'Préférences',
    items: [
      { id: 'appearance', label: 'Apparence', icon: <Palette {...ICON} /> },
      { id: 'privacy', label: 'Données et sécurité', icon: <ShieldCheck {...ICON} /> },
    ],
  },
];

const COLLAPSE_KEY = 'ui.sidebarCollapsed';

function Sidebar() {
  const { view, setView, providers, models, db } = useApp();
  const { account } = useGithub();
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    void db.settings.get<boolean>(COLLAPSE_KEY, false).then(setCollapsed);
  }, [db]);
  const toggle = () => {
    setCollapsed(c => {
      void db.settings.set(COLLAPSE_KEY, !c);
      return !c;
    });
  };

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
      <div className="sidebar__sections">
        {SECTIONS.map((section, i) => (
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
        {view === 'chat' && <ChatView />}
        {view === 'compare' && <CompareView />}
        {view === 'models' && <ModelsView />}
        {view === 'providers' && <ProvidersView />}
        {view === 'github' && <GithubView />}
        {view === 'appearance' && <AppearanceView />}
        {view === 'privacy' && <PrivacyView />}
      </main>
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
