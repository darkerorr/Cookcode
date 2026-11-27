# Feuille de route

Phases de la directive « écosystème développeur ». « Fait » = implémenté **et** testé ou vérifié dans l’application.

| Phase | Contenu | État |
|---|---|---|
| 0 — Audit | état du dépôt, licences, architecture | fait (`docs/AUDIT.md`) |
| 1 — Fondations | monorepo, Tauri, SQLite, trousseau, thèmes, navigation, tests | fait |
| 2 — AI Studio | fournisseurs, découverte, catalogue, conversations, streaming, comparaison | fait ; reste export des conversations, organisation par projet, pièces jointes (#5), validation réelle par fournisseur (#3) |
| 3 — GitHub Center | connexion, dépôts, commits, branches, PR, issues, releases, contributeurs, Actions | **en cours** : implémenté et testé (client + interface + erreur 401 réelle) ; reste validation avec un vrai jeton, recherche GitHub globale, statistiques de contribution |
| 4 — AI Code Intelligence | analyse de commits/PR, recommandations, provenance | non commencé |
| 5 — Project Hub, Team Hub | espaces, projets, tâches, contributeurs | schéma et dépôts faits ; interfaces non commencées |
| 6 — Analytics, Activity | statistiques, journal | journaux alimentés (usage IA, activité) ; interfaces non commencées |
| 7 — Customization Studio | thèmes, personnalisation | fait en grande partie (vue Apparence) ; reste organisation des panneaux et barre latérale |
| 8 — Site web | landing, docs, téléchargements, Vercel | fait ; reste déploiement (#1), changelog, guides GitHub/fournisseurs |
| 9 — Stabilisation | audit, tests UI (#4), releases signées (#2) | CI en place (bloquée par la facturation du compte GitHub) |

## Transverse
- Internationalisation : extraire les chaînes françaises vers des catalogues.
- Licence du projet : à choisir par le propriétaire.
