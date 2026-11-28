# Feuille de route

Phases de la directive « écosystème développeur ». « Fait » = implémenté **et** testé ou vérifié dans l’application.

| Phase | Contenu | État |
|---|---|---|
| 0 — Audit | état du dépôt, licences, architecture | fait (`docs/AUDIT.md`) |
| 1 — Fondations | monorepo, Tauri, SQLite, trousseau, thèmes, navigation, tests | fait |
| 2 — AI Studio | fournisseurs, découverte, catalogue, conversations, streaming, comparaison | fait, y compris le rattachement d’une conversation à un projet ; reste export des conversations, pièces jointes (#5), validation réelle par fournisseur (#3) |
| 3 — GitHub Center | connexion, dépôts, commits, branches, PR, issues, releases, contributeurs, Actions | **en cours** : implémenté et testé (client + interface + erreur 401 réelle) ; reste validation avec un vrai jeton, recherche GitHub globale, statistiques de contribution |
| 4 — AI Code Intelligence | espace de développement, agent de code, analyse de commits/PR | **en cours** : espace de développement (explorateur, éditeur, diff, commandes, Git lecture seule) et agent avec approbations faits (`docs/WORKSPACE.md`) ; reste recherche plein texte, panneau Problèmes, analyse de commits/PR |
| 5 — Project Hub, Team Hub | espaces, projets, tâches, contributeurs | Project Hub fait (dossier, modèle par défaut, dépôts, notes, tâches, conversations) ; Team Hub non commencé (aucune fonction réseau d’équipe) |
| 6 — Analytics, Activity | statistiques, journal | fait (vues Statistiques et Activité sur données locales réelles) |
| 7 — Customization Studio | thèmes, personnalisation | fait en grande partie (vue Apparence) ; reste organisation des panneaux et barre latérale |
| 8 — Site web | landing, docs, téléchargements, Vercel | fait ; reste déploiement (#1), changelog, guides GitHub/fournisseurs |
| 9 — Stabilisation | audit, tests UI (#4), releases signées (#2) | CI en place (bloquée par la facturation du compte GitHub) |

## Transverse
- Internationalisation : extraire les chaînes françaises vers des catalogues.
- Licence du projet : à choisir par le propriétaire.
