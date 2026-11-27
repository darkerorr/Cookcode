import { useEffect, useState } from 'react';
import { useApp } from '../state/store';
import { getAppInfo, type AppInfo } from '../lib/native';
import { ProviderMark } from '../components/ui';

export function PrivacyView() {
  const { providers } = useApp();
  const [info, setInfo] = useState<AppInfo | null>(null);
  useEffect(() => void getAppInfo().then(setInfo).catch(() => setInfo(null)), []);
  return (
    <div className="page prose" aria-labelledby="privacy-title">
      <header className="page__head">
        <div>
          <h1 id="privacy-title" className="page__title">Données et sécurité</h1>
          <p className="page__subtitle">Ce qui reste sur cette machine, où sont vos clés et à qui partent vos messages.</p>
        </div>
      </header>
      <div className="prose__body">
        <h2>Ce qui reste sur cette machine</h2>
        <p>
          Conversations, catalogue de modèles, favoris et préférences sont enregistrés dans une base SQLite locale
          {info?.dataDir ? <> : <code>{info.dataDir}</code></> : '.'} CookCode n’a pas de serveur, pas de compte et n’envoie aucune télémétrie.
        </p>
        <h2>Vos clés API</h2>
        <p>
          Chaque clé est stockée dans le trousseau de votre système (Trousseau macOS, Gestionnaire d’identification Windows, Secret Service sous Linux),
          jamais dans la base de données ni dans les fichiers de l’application. L’interface ne la relit jamais : c’est la couche native qui l’ajoute aux requêtes,
          et uniquement vers l’adresse du fournisseur à laquelle elle est liée. Changer cette adresse exige de saisir la clé à nouveau.
        </p>
        <h2>Où partent vos messages</h2>
        <p>Un message n’est envoyé qu’au fournisseur du modèle que vous choisissez, directement depuis votre ordinateur :</p>
        {providers.length === 0 ? (
          <p className="fine">Aucun fournisseur configuré : rien ne quitte cette machine.</p>
        ) : (
          <ul className="destinations">
            {providers.map(p => (
              <li key={p.id}><ProviderMark provider={p} size={22} /><span>{p.name}</span><code>{p.baseUrl}</code></li>
            ))}
          </ul>
        )}
        <p className="fine">Chaque fournisseur applique sa propre politique de conservation des données : consultez-la avant d’envoyer des informations sensibles.</p>
        <h2>Contenu affiché</h2>
        <p>
          Les réponses des modèles sont affichées en Markdown sans HTML brut, les images distantes ne sont pas chargées et les liens s’ouvrent dans votre navigateur.
          L’interface ne peut joindre aucun site directement : toute requête réseau passe par la couche native.
        </p>
        {info && <p className="fine">CookCode {info.version} ({info.platform})</p>}
      </div>
    </div>
  );
}
