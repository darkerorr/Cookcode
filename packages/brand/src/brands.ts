/**
 * Provider brand registry — the single source for provider logos in CookCode.
 *
 * Every logo below was downloaded from the provider's own brand page, CDN,
 * press kit or official repository on 2026-11-27 (see `source`), checked
 * visually and scanned for active content. Logos are trademarks of their
 * owners and are shown only to identify the integration.
 *
 * Providers whose terms require written permission for logo use (NVIDIA,
 * Cohere) have `logo: null`: CookCode shows a neutral initials tile instead
 * and never imitates their identity.
 */

export type Plate = 'none' | 'light' | 'dark';

export interface BrandLogo {
  /** Logo meant for light backgrounds. */
  onLight: string;
  /** Logo meant for dark backgrounds (same file when the logo works on both). */
  onDark: string;
  /**
   * Background behind the logo inside a tile. `none` for logos that are
   * already a complete app icon or read on any background.
   */
  plate: Plate;
  /** Where the file comes from. */
  source: string;
}

export interface ProviderBrand {
  id: string;
  name: string;
  logo: BrandLogo | null;
  /** Why no official logo is shown, when `logo` is null. */
  unavailableReason?: string;
}

const asset = (file: string) => new URL(`../assets/${file}`, import.meta.url).href;

const same = (file: string, plate: Plate, source: string): BrandLogo => ({ onLight: asset(file), onDark: asset(file), plate, source });
const pair = (light: string, dark: string, source: string): BrandLogo => ({ onLight: asset(light), onDark: asset(dark), plate: 'none', source });

export const PROVIDER_BRANDS: Readonly<Record<string, ProviderBrand>> = {
  openrouter: { id: 'openrouter', name: 'OpenRouter', logo: pair('openrouter-onlight.svg', 'openrouter-ondark.svg', 'https://openrouter.ai/brand') },
  openai: { id: 'openai', name: 'OpenAI', logo: pair('openai-onlight.svg', 'openai-ondark.svg', 'https://openai.com/favicon.svg (official mark, colours fixed for light and dark)') },
  anthropic: { id: 'anthropic', name: 'Anthropic', logo: pair('anthropic-onlight.svg', 'anthropic-ondark.svg', 'https://www.anthropic.com/images/icons/safari-pinned-tab.svg (monochrome mark; white for dark backgrounds)') },
  gemini: { id: 'gemini', name: 'Google Gemini', logo: same('gemini.svg', 'none', 'https://www.gstatic.com/lamda/images/gemini_sparkle_aurora_33f86dc0c0257da337c63.svg (gemini.google.com)') },
  'nvidia-nim': {
    id: 'nvidia-nim',
    name: 'NVIDIA NIM',
    logo: null,
    unavailableReason: 'La charte de marque NVIDIA exige une autorisation écrite pour utiliser ses logos.',
  },
  huggingface: { id: 'huggingface', name: 'Hugging Face', logo: same('huggingface.svg', 'none', 'https://huggingface.co/brand (huggingface/brand-assets, hf-logo.svg)') },
  mistral: { id: 'mistral', name: 'Mistral AI', logo: same('mistral.svg', 'none', 'https://mistral.ai/favicon.svg (official icon; the brand kit is behind a captcha)') },
  deepseek: { id: 'deepseek', name: 'DeepSeek', logo: same('deepseek.png', 'none', 'https://cdn.deepseek.com/chat/icon.png') },
  groq: { id: 'groq', name: 'Groq', logo: same('groq.svg', 'none', 'https://groq.com/favicon.svg') },
  together: { id: 'together', name: 'Together AI', logo: pair('together-onlight.svg', 'together-ondark.svg', 'https://www.together.ai/brand (Together AI Logo Suite)') },
  cerebras: { id: 'cerebras', name: 'Cerebras', logo: same('cerebras.svg', 'light', 'https://www.cerebras.ai/company/press-kit (Cerebras C logo.svg)') },
  fireworks: { id: 'fireworks', name: 'Fireworks AI', logo: same('fireworks.svg', 'none', 'https://fireworks.ai/icon.svg') },
  perplexity: { id: 'perplexity', name: 'Perplexity', logo: same('perplexity.svg', 'none', 'https://www.perplexity.ai/favicon.svg') },
  cohere: {
    id: 'cohere',
    name: 'Cohere',
    logo: null,
    unavailableReason: 'Les conditions d’utilisation de Cohere interdisent l’usage de ses logos sans accord écrit.',
  },
  ollama: { id: 'ollama', name: 'Ollama', logo: same('ollama.png', 'light', 'https://ollama.com/public/ollama.png (no official SVG published)') },
  'lm-studio': { id: 'lm-studio', name: 'LM Studio', logo: same('lm-studio.svg', 'none', 'https://lmstudio.ai/brand (lm-studio-icon-color.svg)') },
};

export function getProviderBrand(presetId: string | null | undefined): ProviderBrand | undefined {
  return presetId ? PROVIDER_BRANDS[presetId] : undefined;
}

/**
 * Model families whose lab is also a provider with an official logo here.
 * Only the model id is used to detect the family; other labs (Meta, Qwen…)
 * fall back to the serving provider's identity.
 */
const FAMILY_TO_BRAND: Array<[RegExp, string]> = [
  [/(^|[/:])claude/i, 'anthropic'],
  [/(^|[/:])(gpt|o[1-9](-|$)|chatgpt|codex)/i, 'openai'],
  [/(^|[/:])(gemini|gemma)/i, 'gemini'],
  [/(^|[/:])(mistral|mixtral|codestral|ministral|pixtral|magistral|devstral)/i, 'mistral'],
  [/(^|[/:])deepseek/i, 'deepseek'],
  [/(^|[/:])(sonar|pplx)/i, 'perplexity'],
];

export function brandForModel(modelId: string): ProviderBrand | undefined {
  const hit = FAMILY_TO_BRAND.find(([re]) => re.test(modelId));
  return hit ? PROVIDER_BRANDS[hit[1]] : undefined;
}

/** Neutral initials for providers without an official logo (never brand colours). */
export function initialsOf(name: string): string {
  const words = name.replace(/[^\p{L}\p{N} ]/gu, ' ').trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2) return (words[0]![0]! + words[1]![0]!).toUpperCase();
  return (words[0] ?? '?').slice(0, 2).toUpperCase();
}
