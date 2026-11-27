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

## Migrations

`packages/database/src/migrations.ts`. Chaque migration et sa ligne de suivi s’exécutent dans **une seule transaction**. Ne jamais modifier une migration publiée : en ajouter une. Une base issue d’une version plus récente est refusée.

## Tests

`packages/database/src/database.test.ts` exécute migrations et dépôts sur `node:sqlite` (même moteur SQLite) : idempotence, rollback, contraintes, cascades, diff de synchronisation, recherche avec échappement `LIKE`, reprise après crash.
