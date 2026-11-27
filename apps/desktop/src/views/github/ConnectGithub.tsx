import { useState } from 'react';
import { KeyRound, ShieldCheck } from 'lucide-react';
import { useGithub } from '../../state/github';
import { useApp } from '../../state/store';
import { Button, Field, Icon } from '../../components/ui';
import { openExternal } from '../../lib/native';

/** Read-only permissions CookCode needs, as named on GitHub's fine-grained token page. */
const PERMISSIONS = [
  { name: 'Metadata', level: 'Lecture', why: 'lister les dépôts et leurs informations (imposé par GitHub)' },
  { name: 'Contents', level: 'Lecture', why: 'commits, branches, releases, fichiers modifiés' },
  { name: 'Pull requests', level: 'Lecture', why: 'liste et état des pull requests' },
  { name: 'Issues', level: 'Lecture', why: 'liste et état des issues' },
  { name: 'Actions', level: 'Lecture (facultatif)', why: 'exécutions des workflows GitHub Actions' },
];

const NEW_TOKEN_URL = 'https://github.com/settings/personal-access-tokens/new';

export function ConnectGithub() {
  const { connect } = useGithub();
  const { notify } = useApp();
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  const submit = async () => {
    setBusy(true);
    setError(undefined);
    try {
      const acc = await connect(token);
      setToken('');
      notify(`Connecté à GitHub en tant que @${acc.login}.`, 'success');
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page" aria-labelledby="gh-connect-title">
      <header className="page__head">
        <div>
          <h1 className="page__title" id="gh-connect-title">GitHub</h1>
          <p className="page__subtitle">Explorez vos dépôts, commits, pull requests et issues avec un accès en lecture seule.</p>
        </div>
      </header>
      <div className="ghconnect">
        <div className="ghconnect__intro">
          <span className="ghconnect__icon" aria-hidden="true"><Icon name="github" size={28} /></span>
          <h2>Connecter votre compte GitHub</h2>
          <p>
            CookCode lit vos dépôts, commits, pull requests, issues, releases et contributeurs grâce à l’API officielle de GitHub.
            Il ne modifie rien sur GitHub : l’accès demandé est en lecture seule.
          </p>
        </div>

        <ol className="ghconnect__steps">
          <li>
            <strong>Créez un jeton à accès fin</strong> (fine-grained personal access token) sur GitHub, limité aux dépôts de votre choix.
            <button type="button" className="link" onClick={() => void openExternal(NEW_TOKEN_URL)}>
              Ouvrir la page de création<span aria-hidden="true"> ↗</span>
            </button>
          </li>
          <li>
            <strong>Accordez uniquement ces permissions de dépôt :</strong>
            <table className="perms">
              <thead>
                <tr><th scope="col">Permission</th><th scope="col">Niveau</th><th scope="col">Utilisée pour</th></tr>
              </thead>
              <tbody>
                {PERMISSIONS.map(p => (
                  <tr key={p.name}><td>{p.name}</td><td>{p.level}</td><td>{p.why}</td></tr>
                ))}
              </tbody>
            </table>
          </li>
          <li><strong>Collez le jeton ci-dessous.</strong> CookCode vérifie qu’il fonctionne avant de l’enregistrer.</li>
        </ol>

        <form className="form ghconnect__form" onSubmit={e => { e.preventDefault(); void submit(); }}>
          <Field label="Jeton d’accès GitHub" error={error} hint={<span className="row"><KeyRound size={14} aria-hidden="true" />Stocké dans le trousseau du système, utilisé uniquement vers api.github.com.</span>}>
            {id => (
              <input id={id} type="password" value={token} onChange={e => setToken(e.target.value)} autoComplete="off" spellCheck={false} placeholder="github_pat_…" required />
            )}
          </Field>
          <div className="row">
            <Button variant="primary" type="submit" busy={busy} disabled={!token.trim()}>Connecter GitHub</Button>
          </div>
        </form>

        <p className="fine row"><ShieldCheck size={14} aria-hidden="true" />Les contenus venant de GitHub sont affichés comme du texte : CookCode n’exécute jamais de code issu d’un dépôt.</p>
      </div>
    </div>
  );
}
