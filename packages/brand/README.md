# @cookcode/brand

Registre unique des identités de fournisseurs. Toutes les surfaces (cartes, dialogue d’ajout, sélecteurs de modèles, catalogue, tableau de bord, page Données, site vitrine) passent par lui.

## Provenance des logos (téléchargés le 27 novembre 2026)

| Fournisseur | Fichier(s) | Source officielle |
|---|---|---|
| OpenRouter | `openrouter-onlight.svg`, `openrouter-ondark.svg` | https://openrouter.ai/brand (glyph ink / cloud) |
| OpenAI | `openai-onlight.svg`, `openai-ondark.svg` | https://openai.com/favicon.svg — même tracé, couleurs claire/sombre figées (le fichier d’origine les définit par une media query) |
| Anthropic | `anthropic-onlight.svg`, `anthropic-ondark.svg` | https://www.anthropic.com/images/icons/safari-pinned-tab.svg — symbole monochrome, version blanche pour fonds sombres |
| Google Gemini | `gemini.svg` | https://www.gstatic.com (étincelle utilisée par gemini.google.com) |
| Hugging Face | `huggingface.svg` | https://huggingface.co/brand (dataset `huggingface/brand-assets`) |
| Mistral AI | `mistral.svg` | https://mistral.ai/favicon.svg (le kit de marque est derrière un captcha) |
| DeepSeek | `deepseek.png` | https://cdn.deepseek.com/chat/icon.png |
| Groq | `groq.svg` | https://groq.com/favicon.svg |
| Together AI | `together-onlight.svg`, `together-ondark.svg` | https://www.together.ai/brand (Together AI Logo Suite) |
| Cerebras | `cerebras.svg` | https://www.cerebras.ai/company/press-kit (« Cerebras C logo.svg ») |
| Fireworks AI | `fireworks.svg` | https://fireworks.ai/icon.svg |
| Perplexity | `perplexity.svg` | https://www.perplexity.ai/favicon.svg |
| Ollama | `ollama.png` | https://ollama.com/public/ollama.png (aucun SVG officiel publié) |
| LM Studio | `lm-studio.svg` | https://lmstudio.ai/brand |

## Sans logo, volontairement

- **NVIDIA NIM** : la charte NVIDIA (nvidia.com, « Logo & Brand Guidelines ») exige une autorisation écrite pour toute utilisation de ses logos.
- **Cohere** : ses conditions d’utilisation interdisent l’usage de ses logos sans accord écrit.

Ces fournisseurs affichent des initiales neutres (jamais leurs couleurs ni une imitation). Le logo pourra être ajouté si l’autorisation est obtenue.

## Règles

- Aucun logo n’est redessiné, déformé ni recoloré, hormis le passage noir → blanc du symbole monochrome d’Anthropic pour les fonds sombres.
- Les SVG sont vérifiés par test : aucun script, gestionnaire d’événement ou référence externe.
- Les logos sont des marques de leurs détenteurs, affichés uniquement pour identifier une intégration.
- Ajouter un fournisseur : télécharger le logo depuis sa page de marque officielle, l’ajouter dans `assets/`, compléter `PROVIDER_BRANDS` avec la source ; les tests vérifient que chaque préréglage a une entrée et que chaque fichier est référencé.
