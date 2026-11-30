const STEPS = [
  ['01', 'Ouvrez un dossier', 'Choisi dans le sélecteur de votre système : CookCode n’accède à rien d’autre. Explorateur, statut Git, éditeur avec coloration et recherche dans le dossier.'],
  ['02', 'Décrivez la tâche', 'L’agent planifie, lit les fichiers utiles et les envoie au modèle que vous avez choisi, chez le fournisseur de votre choix.'],
  ['03', 'Relisez les modifications', 'Chaque changement proposé s’affiche en diff côte à côte. Les commandes proposées sont montrées en clair avant toute exécution.'],
  ['04', 'Validez, ou non', 'Rien n’est écrit ni exécuté sans votre accord, confirmé dans une fenêtre native que la page ne peut pas valider à votre place.'],
] as const;

const GUARANTEES = [
  ['Pas de shell', 'Un programme et ses arguments, jamais d’interpréteur ni de sudo. Environnement réduit, délai maximal, arrêt à tout moment.'],
  ['Confiné au dossier', 'Chemins vérifiés côté natif, liens symboliques sortants refusés, .git jamais modifié, Git en lecture seule.'],
  ['Traçable', 'Chaque tâche garde son plan, ses lectures, ses propositions et vos décisions. L’onglet Problèmes reprend les erreurs de vos commandes.'],
] as const;

const HUB = [
  ['Projets', 'Un dossier, des dépôts GitHub, un modèle par défaut, des notes, les tâches de l’agent et les conversations liées.'],
  ['GitHub', 'Dépôts, commits et diffs, pull requests, issues, branches, releases et Actions, avec un jeton en lecture seule.'],
  ['Statistiques', 'Requêtes, erreurs et durées mesurées sur votre machine. Une estimation de coût seulement si le fournisseur publie ses prix.'],
] as const;

export function Workspace() {
  return (
    <section id="developpement" className="panel" aria-labelledby="workspace-title">
      <div className="mx-auto max-w-[1400px]">
        <div className="flex flex-wrap items-end justify-between gap-10">
          <div>
            <span className="chip">Espace de développement</span>
            <h2 id="workspace-title" className="mt-5 max-w-[720px] text-[clamp(34px,3.9vw,58px)] font-medium leading-none tracking-[-0.04em]">
              Un agent de code qui demande avant d’agir
            </h2>
          </div>
          <p className="max-w-[380px] text-[15px] leading-relaxed text-sage">
            Ouvrez un projet, confiez une tâche au modèle de votre choix et gardez la main sur chaque fichier modifié et chaque commande lancée.
          </p>
        </div>

        <ol className="mt-[54px] grid gap-[14px] md:grid-cols-2 xl:grid-cols-4">
          {STEPS.map(([n, title, body]) => (
            <li key={n} className="rounded-[18px] border border-rule p-6">
              <span className="mono text-[11px] text-sage2">{n}</span>
              <h3 className="mt-6 text-[22px] font-medium leading-tight tracking-[-0.02em]">{title}</h3>
              <p className="mt-3 text-[14px] leading-relaxed text-sage">{body}</p>
            </li>
          ))}
        </ol>

        <div className="mt-[60px] grid gap-10 border-t border-rule pt-[30px] md:grid-cols-3">
          {GUARANTEES.map(([title, body]) => (
            <div key={title}>
              <h3 className="mono text-[11px] text-sage2">[{title}]</h3>
              <p className="mt-3 text-[15px] leading-relaxed">{body}</p>
            </div>
          ))}
        </div>

        <div className="mt-[60px] grid gap-10 border-t border-rule pt-[30px] md:grid-cols-3">
          {HUB.map(([title, body]) => (
            <div key={title}>
              <h3 className="text-[20px] font-medium tracking-[-0.02em]">{title}</h3>
              <p className="mt-2 text-[14px] leading-relaxed text-sage">{body}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
