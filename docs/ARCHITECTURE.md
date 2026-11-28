# Architecture

## Principes

1. **Aucun serveur propriétaire.** L’application parle directement aux API des fournisseurs.
2. **Les secrets ne touchent pas le JavaScript.** Après saisie, une clé part dans le trousseau OS ; la couche Rust l’ajoute aux requêtes.
3. **Les données inconnues restent inconnues.** `Support = 'yes' | 'no' | 'unknown'`, champs optionnels, disponibilité distinguant *listé* et *vérifié*.
4. **Logique métier en TypeScript pur et testable**, la couche native ne fait que ce qui exige des privilèges (trousseau, réseau, SQLite).

## Vue d’ensemble

```
┌──────────────────────── Webview (React) ────────────────────────┐
│ views/ ─ state/store ─┬─ @cookcode/chat-engine (ChatService)     │
│                       ├─ @cookcode/model-registry (sync, catalog) │
│                       ├─ @cookcode/providers (adapters, presets)  │
│                       ├─ @cookcode/database (repositories)        │
│                       └─ @cookcode/theme-engine                   │
│ lib/native.ts : Transport + SqlExecutor + secureStore (invoke)    │
└────────────────────────────┬─────────────────────────────────────┘
                             │ IPC Tauri (commands + Channel)
┌────────────────────────────┴──────── Rust (src-tauri) ──────────┐
│ secrets.rs  liaisons fournisseur → URL + clé (trousseau OS)      │
│ net.rs      HTTP (reqwest/rustls), injection d’auth, streaming   │
│ db.rs       rusqlite, transactions                               │
│ urlcheck.rs règles d’URL (miroir de packages/shared/src/url.ts)  │
│ workspace.rs dossiers autorisés, lecture/écriture confinées      │
│ exec.rs     commandes sans shell confirmées, Git lecture seule   │
└──────────────────────────────────────────────────────────────────┘
```

Paquets ajoutés : `@cookcode/github` (client REST GitHub sur le même transport natif ; le jeton est lié à `api.github.com`), `@cookcode/ui-arc` (Arc UI MIT), `@cookcode/code-execution` (interface `WorkspaceAccess`, diff, double de test en mémoire) et `@cookcode/code-agent` (agent de code par protocole d’actions ; voir `docs/WORKSPACE.md`). Voir `docs/AUDIT.md` pour la cartographie complète des modules.

Dépendances entre paquets (aucun cycle) :

```
shared ← providers ← model-registry → database → shared
             ↑             ↑
         chat-engine ──────┘ (+ database)
github → providers, shared
code-agent → code-execution, providers
theme-engine, ui-effects, ui-arc : autonomes
```

## Flux principaux

**Ajout d’un fournisseur** — `providers/factory` valide nom, URL, en-têtes → `provider_bind` (Rust) enregistre la clé dans le trousseau et lie l’URL → insertion SQLite → synchronisation `setup`. Si la liaison échoue, rien n’est créé.

**Synchronisation** — `model-registry/sync` appelle `adapter.listModels`, puis `ModelRepository.applySync` (transaction unique : upsert, marquage `missing_since` des modèles disparus, conservation du statut *vérifié*) et consigne le résultat dans `sync_history`. Un échec ne modifie pas le catalogue.

**Message** — `ChatService.send` persiste le message utilisateur, crée une réponse `streaming`, construit le contexte (`buildContext` : instructions système + derniers tours qui tiennent dans la fenêtre), consomme `adapter.streamMessage`, émet des événements pour l’UI et écrit en base au plus toutes les 250 ms. Succès → modèle `verified` ; 404/403 → `unavailable`. Au démarrage, les messages restés `streaming` sont marqués interrompus.

**Comparaison** — même prompt mono-tour envoyé en parallèle ; un `compare_group` relie les réponses ; chaque cible a son propre `AbortController` et délai.

## Choix techniques

| Choix | Raison |
|---|---|
| pnpm workspaces sans Turborepo | Taille du projet ; pas d’étape de build pour les paquets internes (consommés en source TS). |
| SQLite côté Rust (rusqlite) plutôt que `tauri-plugin-sql` | Transactions réelles sur une connexion unique ; le plugin utilise un pool qui rend `BEGIN/COMMIT` peu fiables. |
| Schéma et requêtes en TypeScript | Testables sur un vrai moteur SQLite via `node:sqlite`, sans compiler Rust. |
| Transport injectable | Mêmes adaptateurs en test (`MockTransport`) et en production (`nativeTransport`). |
| Liaison clé ↔ URL dans un fichier géré par Rust | Le webview n’a pas d’accès fichiers ; modifier l’URL d’une clé exige de la ressaisir. |
| `react-markdown` sans `rehype-raw` | Pas de HTML brut provenant des modèles. |
