import { ChatView } from './views/ChatView';
import { CompareView } from './views/CompareView';
import { ModelsView } from './views/ModelsView';
import { ProvidersView } from './views/ProvidersView';
import { AppearanceView } from './views/AppearanceView';
import { PrivacyView } from './views/PrivacyView';
import { GithubView } from './views/github/GithubView';
import { useApp, type ViewId } from './state/store';
import { Icon, type IconName } from './components/ui';

const NAV: Array<{ id: ViewId; label: string; icon: IconName }> = [
  { id: 'chat', label: 'Chat', icon: 'chat' },
  { id: 'compare', label: 'Comparer', icon: 'compare' },
  { id: 'models', label: 'Modèles', icon: 'models' },
  { id: 'providers', label: 'Fournisseurs', icon: 'providers' },
  { id: 'github', label: 'GitHub', icon: 'github' },
  { id: 'appearance', label: 'Apparence', icon: 'appearance' },
  { id: 'privacy', label: 'Données', icon: 'privacy' },
];

export function App() {
  const { view, setView, toasts, dismissToast } = useApp();
  return (
    <div className="shell">
      <nav className="rail glass" aria-label="Navigation principale">
        <img className="rail__logo" src="/cookcode-mark.svg" alt="CookCode" width={34} height={34} />
        {NAV.map(n => (
          <button key={n.id} type="button" className={`rail__item ${view === n.id ? 'is-active' : ''}`} aria-current={view === n.id ? 'page' : undefined} onClick={() => setView(n.id)}>
            <Icon name={n.icon} size={20} />
            <span>{n.label}</span>
          </button>
        ))}
      </nav>
      <main className="stage">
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
          <div key={t.id} className={`toast toast--${t.tone} glass`}>
            <span>{t.text}</span>
            <button type="button" onClick={() => dismissToast(t.id)} aria-label="Fermer la notification"><Icon name="close" size={14} /></button>
          </div>
        ))}
      </div>
    </div>
  );
}
