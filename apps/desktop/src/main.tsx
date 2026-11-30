import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/geist';
import '@fontsource-variable/space-grotesk';
import '@fontsource-variable/fraunces';
import '@fontsource-variable/jetbrains-mono';
import '@fontsource/chakra-petch/500.css';
import '@fontsource/chakra-petch/700.css';
import '@cookcode/ui-arc/tokens.css';
import './styles/app.css';
import './styles/github.css';
import './styles/workspace.css';
import './styles/highlight.css';
import type { Database } from '@cookcode/database';
import { AppProvider, bootDatabase } from './state/store';
import { App } from './App';
import { GithubProvider } from './state/github';
import { AgentProvider } from './state/agent';
import { UiProvider } from './state/ui';
import { inDesktopRuntime } from './lib/native';

function Boot() {
  const [db, setDb] = useState<Database | null>(null);
  const [error, setError] = useState<string | null>(null);
  const desktop = inDesktopRuntime();
  useEffect(() => {
    if (!desktop) return;
    bootDatabase().then(setDb, e => setError(e instanceof Error ? e.message : String(e)));
  }, [desktop]);

  if (!desktop) {
    return (
      <div className="boot">
        <h1>CookCode s’exécute dans l’application de bureau</h1>
        <p>Cette page est l’interface de l’application. Lancez <code>pnpm dev:desktop</code> pour l’ouvrir avec sa couche native (base locale, trousseau, réseau).</p>
      </div>
    );
  }
  if (error) {
    return (
      <div className="boot" role="alert">
        <h1>La base de données locale n’a pas pu être ouverte</h1>
        <p>{error}</p>
      </div>
    );
  }
  if (!db) return <div className="boot" aria-busy="true"><span className="spinner" /></div>;
  return (
    <AppProvider db={db}>
      <UiProvider>
      <GithubProvider>
        <AgentProvider>
          <App />
        </AgentProvider>
      </GithubProvider>
      </UiProvider>
    </AppProvider>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Boot />
  </StrictMode>,
);
