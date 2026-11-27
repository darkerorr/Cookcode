# Développement

## Commandes

| Commande | Effet |
|---|---|
| `pnpm install` | dépendances |
| `pnpm typecheck` | TypeScript strict sur tous les paquets |
| `pnpm test` | tests Vitest (adaptateurs, base, moteur de chat, thèmes, intégrité des composants) |
| `pnpm dev:desktop` | application complète (Vite :1420 + Tauri) |
| `pnpm dev:website` | site vitrine (Vite :5180) |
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

## Site vitrine

`apps/website` est un site statique. L’histoire d’ouverture (`src/story/`) est pilotée par une boucle `requestAnimationFrame` unique (`engine.ts`) ; la vidéo n’est jamais lue en position libre : elle est jouée une fois au chargement, chaque image est mise en cache en JPEG (`frames.ts`) puis dessinée dans un canvas selon la position de défilement.

Les visuels (île, rochers, station, vidéo) sont des résultats Higgsfield chargés depuis `images.higgs.ai` et CloudFront (`src/lib/assets.ts`). Les textes et chiffres affichés viennent du produit réel : préréglages (`@cookcode/providers`), thèmes (`@cookcode/theme-engine`), releases (API publique GitHub).

### Déploiement Vercel

Projet Vercel avec *Root Directory* `apps/website` ; `vercel.json` installe le monorepo depuis la racine, construit avec `pnpm build` et publie `dist/`. Aucun backend ni variable d’environnement.
