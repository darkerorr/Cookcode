# Fournisseurs

## Modèle

- **Protocole** (`ProtocolId`) : façon de parler à une API. Un *adaptateur* par protocole : `openai-compatible`, `anthropic`, `gemini`.
- **Préréglage** (`ProviderPreset`) : données seulement — URL, schéma d’auth, en-têtes, mode de découverte, monogramme. Ajouter un fournisseur qui parle un protocole existant ne demande **aucun code**.
- **Fournisseur configuré** (`ProviderConfig`) : instance enregistrée par l’utilisateur.

Interface commune (`packages/providers/src/adapter.ts`) : `testConnection`, `listModels`, `getModelDetails`, `sendMessage`, `streamMessage`, `getCapabilities`, `normalizeError`, plus `features` qui déclare explicitement ce qui est pris en charge.

## Préréglages actuels

| Fournisseur | Protocole | Découverte | Remarque |
|---|---|---|---|
| OpenRouter | openai-compatible | auto | liste publique, prix par token, modalités, paramètres |
| OpenAI | openai-compatible | auto | |
| Anthropic | anthropic | auto (paginée) | `anthropic-version: 2023-06-01`, `max_tokens` par défaut 4096 |
| Google Gemini | gemini | auto (paginée) | auth par `x-goog-api-key` |
| NVIDIA NIM | openai-compatible | auto | |
| Hugging Face | openai-compatible | auto | routeur Inference Providers |
| Mistral AI | openai-compatible | auto | capacités par modèle |
| DeepSeek | openai-compatible | auto | |
| Groq | openai-compatible | auto | modèles inactifs → inaccessibles |
| Together AI | openai-compatible | auto | prix par million |
| Cerebras | openai-compatible | auto | |
| Fireworks AI | openai-compatible | auto | |
| Perplexity | openai-compatible | manuelle | pas d’endpoint de liste |
| Cohere | openai-compatible | manuelle | via l’API de compatibilité |
| Ollama | openai-compatible | auto | local, sans clé |
| LM Studio | openai-compatible | auto | local, sans clé |

## Normalisation

`normalizeOpenAiModel` lit uniquement des champs documentés quand ils sont présents et bien typés : `context_length` / `context_window` / `max_context_length`, `architecture.*_modalities`, `supported_parameters`, `pricing` (format OpenRouter ou Together), `capabilities` (Mistral), `providers[]` (Hugging Face), `type` (Together), `active` (Groq). Tout le reste reste inconnu.

Disponibilité : `listed` (listé par l’API) → `verified` (réponse obtenue) ; `unavailable` (404/403 à l’usage ou `active: false`) ; `restricted` réservé aux signaux explicites du fournisseur.

## Ajouter un fournisseur

**Protocole existant** : ajouter une entrée à `PROVIDER_PRESETS` (`packages/providers/src/presets.ts`) avec l’URL issue de la documentation officielle, puis un test si sa liste de modèles a un format particulier.

**Nouveau protocole** :
1. Ajouter l’identifiant à `ProtocolId` (`packages/shared/src/types.ts`) et à la contrainte `CHECK` via une **nouvelle migration**.
2. Créer `packages/providers/src/protocols/<nom>.ts` implémentant `ProviderAdapter`, en réutilisant `send`/`sendJson`, `parseSse`, `guardStream`.
3. L’enregistrer dans `registry.ts`, ajouter le schéma d’auth côté Rust si nécessaire (`AuthScheme` dans `secrets.rs` et injection dans `net.rs`).
4. Tests sur `MockTransport` : liste, flux, erreurs en cours de flux, annulation.
