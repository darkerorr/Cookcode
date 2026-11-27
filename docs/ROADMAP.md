# Feuille de route

État au 27 novembre 2026. « Fait » signifie implémenté **et** couvert par des tests ou vérifié dans l’application.

## Phase 1 — Fondations : faite
Monorepo pnpm, TypeScript strict, types partagés, SQLite + migrations, couche native sécurisée (trousseau, liaisons clé↔URL, transport HTTP), moteur de thèmes.

## Phase 2 — Fournisseurs : faite
Interface d’adaptateur, protocoles OpenAI-compatible / Anthropic / Gemini, 16 préréglages, fournisseurs personnalisés, découverte et normalisation, synchronisation manuelle et automatique (24 h), historique, catalogue.

## Phase 3 — Application : faite, à éprouver
Navigation, conversations (streaming, arrêt, régénération, édition, paramètres, recherche, épinglage), gestion des fournisseurs et modèles, comparaison multi-modèles.
*Reste à faire* : essais réels avec chaque fournisseur (nécessite des clés), tests d’interface automatisés.

## Phase 4 — Design avancé : en grande partie faite
11 thèmes + personnalisés, réglages fins, DepthText / OrbitImages / ElectricBorder intégrés.
*Reste* : métadonnées de modèles éditables (alias, notes — table prête), identité visuelle personnalisée par image, logos officiels sous réserve des chartes des fournisseurs.

## Phase 5 — Site vitrine : à faire
React + Vite + Tailwind + Motion sur Vercel ; LogoLoop, DepthText, OrbitImages, ElectricBorder ; pages Accueil, Fonctionnalités, Fournisseurs, Modèles, Thèmes, Documentation, FAQ, Téléchargements, À propos.

## Phase 6 — Qualité et publication : commencée
Fait : CI (typecheck, tests TS et Rust, build). À faire : updater signé, workflow de release, tests d’interface (Playwright / WebDriver Tauri), audit d’accessibilité, profilage des animations.

## Ensuite
Pièces jointes (selon capacités du modèle), adaptateur Cohere natif, appels d’outils, export/import des conversations, raccourcis clavier, recherche plein texte (FTS5).
