# Développement

## Commandes

| Commande | Effet |
|---|---|
| `pnpm install` | dépendances |
| `pnpm typecheck` | TypeScript strict sur tous les paquets |
| `pnpm test` | tests Vitest (adaptateurs, base, moteur de chat, thèmes, intégrité des composants) |
| `pnpm dev:desktop` | application complète (Vite :1420 + Tauri) |
| `cargo test` (dans `apps/desktop/src-tauri`) | tests natifs, dont un test de bout en bout du transport contre un serveur local |
| `cargo test -- --ignored` | test du vrai trousseau OS (écrit puis supprime une entrée factice) |

`pnpm dev` seul ouvre l’interface dans un navigateur, qui affiche un message : la base, le trousseau et le réseau n’existent que dans l’application Tauri.

## Conventions

- TypeScript strict (`noUncheckedIndexedAccess`, `verbatimModuleSyntax`).
- Paquets internes consommés en source (`exports: ./src/index.ts`), pas d’étape de build.
- Toute donnée externe passe par les gardes de `@cookcode/shared` (`isObject`, `str`, `posInt`…).
- Textes d’interface en français, phrases normales, verbes d’action sur les boutons.
- Commits explicites ; pas de secret, jamais (`.gitignore` couvre `.env*` et les clés de signature).

## Linux

Dépendances : `webkit2gtk-4.1`, `libsoup-3.0`, `gtk3`, `dbus`, et un service Secret Service actif (GNOME Keyring ou KWallet) pour stocker les clés.
