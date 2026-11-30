import { REPO_URL } from '../lib/assets';

const DOCS = [
  { title: 'Démarrer', text: 'Prérequis, installation des dépendances et lancement de l’application.', path: 'blob/main/README.md' },
  { title: 'Architecture', text: 'Les paquets, la couche native et le trajet d’un message.', path: 'blob/main/docs/ARCHITECTURE.md' },
  { title: 'Sécurité', text: 'Trousseau, liaison clé-URL, CSP, limites connues.', path: 'blob/main/docs/SECURITY.md' },
  { title: 'Espace de développement', text: 'Accès aux dossiers, agent de code, commandes et garanties de sécurité.', path: 'blob/main/docs/WORKSPACE.md' },
  { title: 'Fournisseurs', text: 'Protocoles, normalisation des modèles, ajouter un fournisseur.', path: 'blob/main/docs/PROVIDERS.md' },
  { title: 'Design system', text: 'Jetons, thèmes, composants et règles d’interface.', path: 'blob/main/docs/DESIGN_SYSTEM.md' },
  { title: 'Base de données', text: 'Schéma SQLite, migrations et ce qui est enregistré localement.', path: 'blob/main/docs/DATABASE.md' },
  { title: 'Feuille de route', text: 'Ce qui est fait, ce qui reste, dans quel ordre.', path: 'blob/main/docs/ROADMAP.md' },
];

export function Docs() {
  return (
    <section id="docs" className="bg-paper px-[18px] py-24 md:px-[34px]" aria-labelledby="docs-title">
      <div className="mx-auto max-w-[1400px]">
        <span className="chip">Documentation</span>
        <h2 id="docs-title" className="mt-5 max-w-[640px] text-[clamp(34px,3.9vw,58px)] font-medium leading-none tracking-[-0.04em]">
          Tout est écrit, et tout est ouvert
        </h2>
        <ul className="mt-12 grid gap-px overflow-hidden rounded-[12px] border border-rule bg-rule sm:grid-cols-2 lg:grid-cols-3">
          {DOCS.map(d => (
            <li key={d.title} className="bg-white">
              <a href={`${REPO_URL}/${d.path}`} target="_blank" rel="noreferrer noopener" className="group flex h-full flex-col gap-2 p-6 transition-colors hover:bg-paper">
                <span className="flex items-center justify-between text-[19px] font-medium tracking-[-0.02em]">
                  {d.title}
                  <span className="text-moss transition-transform group-hover:translate-x-1" aria-hidden="true">
                    →
                  </span>
                </span>
                <span className="text-[14px] leading-relaxed text-sage">{d.text}</span>
              </a>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
