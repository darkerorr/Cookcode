import type { AuthScheme, ModelDiscoveryConfig, ProtocolId, ProviderOptions } from '@cookcode/shared';

/**
 * Known providers. A preset is *data only*: adding one never requires a code
 * change as long as its protocol already has an adapter.
 *
 * Endpoints were taken from each provider's public API documentation (see
 * `docsUrl`). Colours are CookCode accents for generated monograms — they are
 * not official brand assets.
 */
export interface ProviderPreset {
  id: string;
  name: string;
  protocol: ProtocolId;
  baseUrl: string;
  authScheme: AuthScheme;
  extraHeaders?: Record<string, string>;
  discovery: ModelDiscoveryConfig;
  options?: ProviderOptions;
  identity: { monogram: string; color: string };
  docsUrl: string;
  /** Where users create an API key. */
  keyUrl?: string;
  /** Runs on the user's machine / network. */
  local?: boolean;
  /** Shown on the setup form. */
  note?: string;
  /** Example of a key prefix, for client-side sanity hints only. */
  keyHint?: string;
}

export const PROVIDER_PRESETS: readonly ProviderPreset[] = [
  {
    id: 'openrouter',
    name: 'OpenRouter',
    protocol: 'openai-compatible',
    baseUrl: 'https://openrouter.ai/api/v1',
    authScheme: 'bearer',
    discovery: { mode: 'auto' },
    options: { includeStreamUsage: true },
    identity: { monogram: 'OR', color: '#6467f2' },
    docsUrl: 'https://openrouter.ai/docs',
    keyUrl: 'https://openrouter.ai/settings/keys',
    keyHint: 'sk-or-',
    note: 'La liste de modèles OpenRouter est publique : elle ne garantit pas que votre clé dispose de crédits pour chaque modèle.',
  },
  {
    id: 'openai',
    name: 'OpenAI',
    protocol: 'openai-compatible',
    baseUrl: 'https://api.openai.com/v1',
    authScheme: 'bearer',
    discovery: { mode: 'auto' },
    options: { includeStreamUsage: true },
    identity: { monogram: 'OA', color: '#10a37f' },
    docsUrl: 'https://platform.openai.com/docs/api-reference',
    keyUrl: 'https://platform.openai.com/api-keys',
    keyHint: 'sk-',
  },
  {
    id: 'anthropic',
    name: 'Anthropic',
    protocol: 'anthropic',
    baseUrl: 'https://api.anthropic.com/v1',
    authScheme: 'x-api-key',
    extraHeaders: { 'anthropic-version': '2023-06-01' },
    discovery: { mode: 'auto' },
    identity: { monogram: 'An', color: '#d97757' },
    docsUrl: 'https://docs.anthropic.com/en/api',
    keyUrl: 'https://console.anthropic.com/settings/keys',
    keyHint: 'sk-ant-',
  },
  {
    id: 'gemini',
    name: 'Google Gemini',
    protocol: 'gemini',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    authScheme: 'x-goog-api-key',
    discovery: { mode: 'auto' },
    identity: { monogram: 'Ge', color: '#4f8df5' },
    docsUrl: 'https://ai.google.dev/api',
    keyUrl: 'https://aistudio.google.com/apikey',
    keyHint: 'AIza',
  },
  {
    id: 'nvidia-nim',
    name: 'NVIDIA NIM',
    protocol: 'openai-compatible',
    baseUrl: 'https://integrate.api.nvidia.com/v1',
    authScheme: 'bearer',
    discovery: { mode: 'auto' },
    identity: { monogram: 'NV', color: '#76b900' },
    docsUrl: 'https://docs.api.nvidia.com/nim/reference',
    keyUrl: 'https://build.nvidia.com',
    keyHint: 'nvapi-',
  },
  {
    id: 'huggingface',
    name: 'Hugging Face',
    protocol: 'openai-compatible',
    baseUrl: 'https://router.huggingface.co/v1',
    authScheme: 'bearer',
    discovery: { mode: 'auto' },
    identity: { monogram: 'HF', color: '#ffb000' },
    docsUrl: 'https://huggingface.co/docs/inference-providers',
    keyUrl: 'https://huggingface.co/settings/tokens',
    keyHint: 'hf_',
    note: 'Utilise le routeur Inference Providers (compatible OpenAI). Certains modèles exigent d’accepter des conditions sur huggingface.co.',
  },
  {
    id: 'mistral',
    name: 'Mistral AI',
    protocol: 'openai-compatible',
    baseUrl: 'https://api.mistral.ai/v1',
    authScheme: 'bearer',
    discovery: { mode: 'auto' },
    identity: { monogram: 'Mi', color: '#fa520f' },
    docsUrl: 'https://docs.mistral.ai/api',
    keyUrl: 'https://console.mistral.ai/api-keys',
  },
  {
    id: 'deepseek',
    name: 'DeepSeek',
    protocol: 'openai-compatible',
    baseUrl: 'https://api.deepseek.com',
    authScheme: 'bearer',
    discovery: { mode: 'auto' },
    options: { includeStreamUsage: true },
    identity: { monogram: 'DS', color: '#4d6bfe' },
    docsUrl: 'https://api-docs.deepseek.com',
    keyUrl: 'https://platform.deepseek.com/api_keys',
    keyHint: 'sk-',
  },
  {
    id: 'groq',
    name: 'Groq',
    protocol: 'openai-compatible',
    baseUrl: 'https://api.groq.com/openai/v1',
    authScheme: 'bearer',
    discovery: { mode: 'auto' },
    identity: { monogram: 'Gq', color: '#f55036' },
    docsUrl: 'https://console.groq.com/docs/api-reference',
    keyUrl: 'https://console.groq.com/keys',
    keyHint: 'gsk_',
  },
  {
    id: 'together',
    name: 'Together AI',
    protocol: 'openai-compatible',
    baseUrl: 'https://api.together.xyz/v1',
    authScheme: 'bearer',
    discovery: { mode: 'auto' },
    identity: { monogram: 'To', color: '#0f6fff' },
    docsUrl: 'https://docs.together.ai/reference',
    keyUrl: 'https://api.together.ai/settings/api-keys',
  },
  {
    id: 'cerebras',
    name: 'Cerebras',
    protocol: 'openai-compatible',
    baseUrl: 'https://api.cerebras.ai/v1',
    authScheme: 'bearer',
    discovery: { mode: 'auto' },
    identity: { monogram: 'Ce', color: '#f05a28' },
    docsUrl: 'https://inference-docs.cerebras.ai/api-reference',
    keyUrl: 'https://cloud.cerebras.ai',
    keyHint: 'csk-',
  },
  {
    id: 'fireworks',
    name: 'Fireworks AI',
    protocol: 'openai-compatible',
    baseUrl: 'https://api.fireworks.ai/inference/v1',
    authScheme: 'bearer',
    discovery: { mode: 'auto' },
    identity: { monogram: 'Fw', color: '#6720ff' },
    docsUrl: 'https://docs.fireworks.ai/api-reference',
    keyUrl: 'https://fireworks.ai/account/api-keys',
    keyHint: 'fw_',
  },
  {
    id: 'perplexity',
    name: 'Perplexity',
    protocol: 'openai-compatible',
    baseUrl: 'https://api.perplexity.ai',
    authScheme: 'bearer',
    discovery: { mode: 'manual' },
    identity: { monogram: 'Px', color: '#20b8cd' },
    docsUrl: 'https://docs.perplexity.ai',
    keyUrl: 'https://www.perplexity.ai/settings/api',
    keyHint: 'pplx-',
    note: "Perplexity ne publie pas d'endpoint de liste de modèles : ajoutez les identifiants depuis sa documentation.",
  },
  {
    id: 'cohere',
    name: 'Cohere',
    protocol: 'openai-compatible',
    baseUrl: 'https://api.cohere.ai/compatibility/v1',
    authScheme: 'bearer',
    discovery: { mode: 'manual' },
    identity: { monogram: 'Co', color: '#39594d' },
    docsUrl: 'https://docs.cohere.com/docs/compatibility-api',
    keyUrl: 'https://dashboard.cohere.com/api-keys',
    note: "Via l'API de compatibilité OpenAI de Cohere. Ajoutez les identifiants de modèles depuis la documentation Cohere.",
  },
  {
    id: 'ollama',
    name: 'Ollama',
    protocol: 'openai-compatible',
    baseUrl: 'http://localhost:11434/v1',
    authScheme: 'none',
    discovery: { mode: 'auto' },
    identity: { monogram: 'Ol', color: '#9ca3af' },
    docsUrl: 'https://github.com/ollama/ollama/blob/main/docs/openai.md',
    local: true,
    note: 'Serveur local : aucune donnée ne quitte votre machine. Ollama doit être lancé.',
  },
  {
    id: 'lm-studio',
    name: 'LM Studio',
    protocol: 'openai-compatible',
    baseUrl: 'http://localhost:1234/v1',
    authScheme: 'none',
    discovery: { mode: 'auto' },
    identity: { monogram: 'LM', color: '#7c6cf2' },
    docsUrl: 'https://lmstudio.ai/docs/app/api/endpoints/openai',
    local: true,
    note: 'Serveur local : démarrez le serveur depuis LM Studio (onglet Developer).',
  },
];

export function getPreset(id: string): ProviderPreset | undefined {
  return PROVIDER_PRESETS.find(p => p.id === id);
}
