# Base de données locale

Fichier : `<app_data_dir>/cookcode.db` (SQLite, WAL, `foreign_keys = ON`). Ouvert par Rust (`db.rs`), schéma et requêtes dans `packages/database`.

## Tables

| Table | Contenu | Relations |
|---|---|---|
| `providers` | configuration, `secret_ref` (nom d’entrée du trousseau, jamais la clé) | — |
| `models` | modèles découverts ou saisis ; `missing_since` si disparus | → providers (cascade) |
| `model_metadata` | alias, notes, identité personnalisée (indépendants des synchros) | → providers (cascade) |
| `favorites` | favoris | → providers (cascade) |
| `sync_history` | 50 dernières synchros par fournisseur | → providers (cascade) |
| `conversations` | titre, mode chat/compare, instructions système, paramètres | fournisseur par défaut → `SET NULL` |
| `messages` | contenu, raisonnement, statut, erreur, usage, `compare_group` ; fournisseur/modèle **copiés** pour rester lisibles après suppression | → conversations (cascade) |
| `attachments` | prévu pour les pièces jointes (non utilisé en V1) | → messages (cascade) |
| `themes` | thèmes personnalisés (base + surcharges) | — |
| `user_settings` | préférences JSON par clé | — |
| `schema_migrations` | versions appliquées | — |

Contraintes `CHECK` sur les énumérations, la validité JSON et les URL ; index sur noms de modèles, historique, conversations récentes, groupes de comparaison.

## Version 2

| Table | Contenu |
|---|---|
| `workspaces` | espaces isolés ; `ws_default` (« Personnel ») créé par la migration |
| `projects`, `project_repositories` | projets d’un espace et dépôts GitHub associés |
| `github_accounts` | compte GitHub connecté ; `secret_ref` seulement |
| `repository_favorites` | dépôts favoris par compte |
| `activity_events` | journal local daté, avec source et contexte (5000 derniers) |
| `usage_events` | une ligne par requête IA : latence mesurée, tokens **seulement** s’ils viennent du fournisseur |

`conversations` reçoit `workspace_id` (défaut `ws_default`) et `project_id`. SQLite ne permettant pas d’ajouter une clé étrangère à une table existante, un déclencheur supprime les conversations d’un espace supprimé.

## Version 3

| Changement | Contenu |
|---|---|
| `projects` | + `workspace_ref` (dossier local autorisé, id du registre Rust), `default_provider_id`, `default_model_id` |
| `project_notes` | notes datées d’un projet |
| `agent_tasks` | tâches de l’agent de code : invite, modèle, dossier, projet, état (`queued` … `cancelled`), résumé, erreur |
| `agent_events` | journal ordonné d’une tâche (plan, lectures, propositions, décisions, commandes) ; la sortie brute des commandes n’y est pas recopiée |

Au démarrage, les tâches restées actives sont marquées `failed` (« interrompue »). Voir `docs/WORKSPACE.md`.

## Migrations

`packages/database/src/migrations.ts`. Chaque migration et sa ligne de suivi s’exécutent dans **une seule transaction**, et les appels concurrents à `migrate` sont sérialisés (régression observée au démarrage avec le mode strict de React, couverte par un test). Ne jamais modifier une migration publiée : en ajouter une. Une base issue d’une version plus récente est refusée.

## Tests

`packages/database/src/database.test.ts` exécute migrations et dépôts sur `node:sqlite` (même moteur SQLite) : idempotence, rollback, contraintes, cascades, diff de synchronisation, recherche avec échappement `LIKE`, reprise après crash.
