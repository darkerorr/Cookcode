# CookCode

Application de bureau pour connecter, découvrir, comparer et utiliser les modèles d’IA de nombreux fournisseurs — avec vos propres clés, sans serveur intermédiaire.

> **État : V1 en développement.** Fondations, fournisseurs, catalogue, conversations, comparaison, moteur de thèmes et site vitrine sont implémentés. Les mises à jour signées et les pièces jointes restent à faire — voir [docs/ROADMAP.md](docs/ROADMAP.md).

## Ce que fait CookCode aujourd’hui

- **Vue d’ensemble** : fournisseurs, modèles, requêtes IA mesurées localement, GitHub, conversations et activité récentes ; uniquement des données réelles, états vides sinon.
- **Espace de développement** : ouvrez un dossier de code (sélecteur natif), explorez-le avec le statut Git, éditez avec coloration et numéros de ligne, cherchez dans tout le dossier, comparez avec la dernière version validée, lancez des commandes (leurs erreurs apparaissent dans l’onglet Problèmes) sans shell après confirmation. Un **agent de code** planifie, lit les fichiers, propose des modifications en diff et des commandes : rien n’est écrit ni exécuté sans votre accord (voir [docs/WORKSPACE.md](docs/WORKSPACE.md)).
- **Projets** : dossier local, dépôts GitHub, modèle par défaut, notes, tâches de l’agent et conversations rattachées.
- **Statistiques et Activité** calculées sur vos requêtes et actions réelles ; estimation de coût seulement avec prix publiés et tokens rapportés.
- **Recherche globale** (Ctrl/⌘ K) : vues, actions, conversations, projets, fournisseurs, modèles ; ouvre directement l’élément choisi.
- **Fiches détaillées** des fournisseurs (configuration, adresses appelées, modèles, utilisation, synchronisations) et des modèles (utilisation, même identifiant chez vos autres fournisseurs).
- **Export** des conversations en Markdown ou JSON, à l’emplacement que vous choisissez.
- **Personnalisation** : thèmes, réglages fins, barre latérale (repli automatique, entrées masquées), vue au démarrage, éditeur.
- **Logos officiels** des fournisseurs, issus de leurs pages de marque (voir `packages/brand/README.md`).

- **16 fournisseurs préconfigurés** (OpenRouter, OpenAI, Anthropic, Google Gemini, NVIDIA NIM, Hugging Face, Mistral, DeepSeek, Groq, Together, Cerebras, Fireworks, Perplexity, Cohere, Ollama, LM Studio) et **fournisseurs personnalisés** (toute URL compatible OpenAI, Anthropic ou Gemini).
- **Découverte des modèles** réellement listés pour votre clé, avec historique de synchronisation ; un modèle devient « vérifié » seulement après une vraie réponse.
- **Catalogue** : recherche instantanée, filtres (fournisseur, capacités, favoris, texte, disponibilité), tri, fiche détaillée. Les informations absentes restent « non communiquées » : rien n’est deviné.
- **Conversations** : streaming, arrêt, régénération, modification et renvoi, instructions système, paramètres de génération, Markdown sûr avec coloration syntaxique, historique local avec recherche.
- **Comparaison** de 2 à 4 modèles en parallèle, avec erreurs et délais indépendants.
- **Centre GitHub** : connexion par jeton en lecture seule (trousseau), dépôts avec filtre et favoris, commits avec fichiers et diffs, pull requests, issues, branches, releases, contributeurs, GitHub Actions, quota d’API réel.
- **11 thèmes** (Liquid Glass, Frosted Glass, VisionOS, AMOLED, Minimal Dark/Light, Aurora, Cyberpunk, Neon, Crystal, Obsidian) + thèmes personnalisés, réglages de transparence, flou, arrondis, densité, taille du texte et animations.

## Sécurité en bref

Les clés API vont dans le **trousseau du système** et ne repassent jamais par l’interface : la couche native Rust les injecte dans les requêtes, uniquement vers l’URL à laquelle chaque clé est liée. Détails : [docs/SECURITY.md](docs/SECURITY.md).

## Démarrer

Prérequis : Node ≥ 22.13, pnpm ≥ 10, Rust stable, et les [dépendances système de Tauri 2](https://v2.tauri.app/start/prerequisites/) (sous Linux : webkit2gtk-4.1, libsoup-3, un service Secret Service).

```bash
pnpm install
pnpm check            # typecheck + tests TypeScript
pnpm dev:desktop      # lance l’application (Vite + Tauri)
pnpm dev:website      # lance le site vitrine
cd apps/desktop/src-tauri && cargo test   # tests natifs
```

## Organisation

```
apps/desktop          Application Tauri 2 (React + Rust)
apps/website          Site vitrine (React + Tailwind + Motion, Vercel)
packages/shared       Types du domaine, erreurs, validation d’URL, masquage des secrets
packages/providers    Interface d’adaptateur, protocoles, préréglages fournisseurs
packages/model-registry  Catalogue, identités visuelles, synchronisation
packages/database     Schéma SQLite, migrations, dépôts
packages/chat-engine  Contexte, streaming, annulation, comparaison
packages/theme-engine Thèmes et préférences d’apparence
packages/brand        Logos officiels et registre des marques
packages/github       Client de l’API GitHub
packages/code-execution  Accès aux dossiers de code (interface, diff, double de test)
packages/code-agent   Agent de code par actions validées
packages/ui-effects   Composants React Bits (licence propre, voir ci-dessous)
packages/ui-arc       Composants Arc UI gratuits (MIT)
docs/                 Architecture, sécurité, espace de développement, fournisseurs, base, design, dev, releases
```

## Licences

La licence de CookCode n’a pas encore été choisie par le propriétaire du dépôt.
Les composants de `packages/ui-effects` proviennent de [React Bits](https://reactbits.dev) sous **MIT + Commons Clause** ([texte](packages/ui-effects/LICENSE-REACT-BITS.md)) : ils peuvent être livrés dans CookCode mais ne doivent pas être redistribués ni vendus seuls. OrbitImages a été créé par Dominik Koch.
Les composants de `packages/ui-arc` proviennent d’[Arc UI](https://uiarc.dev) (MIT, © 2026 Elia Kuratli).
