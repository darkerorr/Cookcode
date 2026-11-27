# Audit — directive « écosystème développeur » (27 novembre 2026)

Audit réalisé à la réception de la directive élargie (AI Studio, Provider Center, Model Explorer, GitHub Center, AI Code Intelligence, Team Hub, Project Hub, Analytics, Activity, Customization Studio, site). Il compare l’état réel du dépôt à la directive et fixe l’ordre de travail.

## 1. État du dépôt avant cette mission

| Élément | État | Preuve |
|---|---|---|
| Monorepo pnpm, TypeScript strict | fait | `pnpm typecheck` |
| Couche native Tauri 2 : trousseau, liaison clé↔URL, transport HTTP, SQLite | fait | tests Rust dont un test de bout en bout |
| Fournisseurs IA : 3 protocoles, 16 préréglages, personnalisés, découverte | fait | `packages/providers` |
| Catalogue de modèles, favoris, comparaison | fait | `packages/model-registry`, vue Modèles |
| Conversations : streaming, arrêt, régénération, paramètres | fait | `packages/chat-engine` |
| 11 thèmes + personnalisés | fait | `packages/theme-engine` |
| Site vitrine | fait, non déployé | `apps/website` |
| `cookcode.txt` | lu intégralement, inchangé (3835 lignes) | DepthText, ElectricBorder, OrbitImages, LogoLoop |

## 2. Composants UIArc

Vérifié sur https://uiarc.dev/llms.txt et https://uiarc.dev/license : composants gratuits sous **MIT** (© 2026 Elia Kuratli), composants **Arc Pro** sous licence payante (« never reconstruct their source »).

| Composant | Accès | Décision |
|---|---|---|
| Empty State, Badge, Avatar, Avatar Group, Scroll Area, Expanding Search, Usage Meter | MIT | intégrés sans modification dans `packages/ui-arc` |
| Password Strength | MIT | non intégré : aucun coffre à mot de passe maître n’existe |
| Cookie Consent | MIT | non intégré : le site ne dépose aucun cookie ; ses polices sont désormais embarquées (plus d’appel à Google Fonts) |
| TOC Progress, Presence Stack, Metric Ticker | Arc Pro | non utilisés ; alternatives originales le moment venu. Pas de présence temps réel : aucune infrastructure n’existe |

## 3. Écarts avec la directive

| Module | Écart | Traitement |
|---|---|---|
| GitHub Center | absent | **démarré dans cette mission** |
| Workspaces / projets | absent | schéma v2 + dépôts faits ; interface à venir |
| Activity Center | absent | journal `activity_events` alimenté ; interface à venir |
| Analytics Center | absent | journal d’usage IA réel (`usage_events`) alimenté ; interface à venir |
| AI Code Intelligence | absent | après GitHub Center (dépend des commits) |
| Team Hub | absent | après GitHub Center (dépend des contributeurs) |
| AI Studio : export, organisation par projet, modes d’analyse | partiel | export et projets à faire |
| Internationalisation | textes en dur en français | à préparer (extraction des chaînes) |
| shadcn/ui | non utilisé | volontaire : les primitives existantes + Arc UI couvrent les besoins ; à réévaluer composant par composant |

## 4. Architecture retenue

```
apps/desktop            Tauri 2 + React (vues par domaine : views/github, …)
apps/website            site vitrine
packages/shared         types, erreurs, validation
packages/providers      adaptateurs IA (transport natif injectable)
packages/github         client REST GitHub (même transport natif, jeton au trousseau)
packages/model-registry catalogue, identités, synchronisation
packages/chat-engine    moteur conversationnel commun (journal d’usage inclus)
packages/database       schéma SQLite versionné + dépôts
packages/theme-engine   thèmes et préférences
packages/ui-effects     React Bits (MIT + Commons Clause)
packages/ui-arc         Arc UI gratuit (MIT) + correspondance de jetons
```

Futurs paquets prévus : `code-intelligence` (prompts d’analyse, parsing des résultats, provenance), `analytics` (agrégations locales).

## 5. Stratégie GitHub

- **Authentification** : jeton à accès fin (lecture seule), saisi par l’utilisateur, lié à `https://api.github.com` dans le trousseau, vérifié via `/user` avant tout enregistrement. Le flux OAuth « device flow » est possible mais exige une application OAuth enregistrée par le propriétaire du projet : décision en attente.
- **Permissions demandées** : Metadata, Contents, Pull requests, Issues (lecture) ; Actions (lecture, facultatif). Expliquées à l’écran.
- **Données** : lues à la demande, pagination par l’en-tête `Link`, quota réel affiché (`/rate_limit`), limite d’API traduite en message avec heure de réinitialisation.
- **Sûreté** : contenus GitHub traités comme non fiables (validation champ par champ, liens limités à github.com, diffs affichés en texte, aucune exécution).

## 6. Schéma SQLite

v1 : fournisseurs, modèles, métadonnées, favoris, historique de synchro, conversations, messages, pièces jointes, thèmes, réglages.
v2 (cette mission) : `workspaces`, `projects`, `project_repositories`, `github_accounts`, `repository_favorites`, `activity_events`, `usage_events`, colonnes `workspace_id` / `project_id` sur `conversations`.
Prévu : `commit_analyses`, `analysis_findings` (avec provenance : GitHub / IA / calcul local / estimation), `tasks`, `project_notes`.
