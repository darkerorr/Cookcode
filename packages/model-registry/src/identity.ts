import type { ProviderConfig } from '@cookcode/shared';

/**
 * Visual identity resolution, independent from API adapters.
 *
 * Order: user image → bundled official mark (none shipped yet) → known model
 * family → provider monogram. Family detection only uses the model id, which
 * reliably names the lab that trained the model ("claude-…", "llama-…").
 * Marks are generated monograms — never imitations of official logos.
 */
export interface ResolvedIdentity {
  kind: 'custom-image' | 'family' | 'provider';
  label: string;
  monogram: string;
  color: string;
  image?: string;
}

interface Family {
  test: RegExp;
  label: string;
  monogram: string;
  color: string;
}

export const MODEL_FAMILIES: readonly Family[] = [
  { test: /(^|[/:])claude/i, label: 'Anthropic', monogram: 'An', color: '#d97757' },
  { test: /(^|[/:])(gpt|o[1-9](-|$)|chatgpt|dall-e|whisper|text-embedding|codex)/i, label: 'OpenAI', monogram: 'OA', color: '#10a37f' },
  { test: /(^|[/:])(gemini|gemma|palm|learnlm|imagen|veo)/i, label: 'Google', monogram: 'Go', color: '#4f8df5' },
  { test: /(^|[/:])(meta-)?llama/i, label: 'Meta Llama', monogram: 'Ll', color: '#0668e1' },
  { test: /(^|[/:])(mistral|mixtral|codestral|ministral|pixtral|magistral|devstral|voxtral)/i, label: 'Mistral AI', monogram: 'Mi', color: '#fa520f' },
  { test: /(^|[/:])(qwen|qwq|qvq)/i, label: 'Qwen', monogram: 'Qw', color: '#615ced' },
  { test: /(^|[/:])deepseek/i, label: 'DeepSeek', monogram: 'DS', color: '#4d6bfe' },
  { test: /(^|[/:])phi-?\d/i, label: 'Microsoft Phi', monogram: 'Φ', color: '#00a4ef' },
  { test: /(^|[/:])(command|c4ai|aya)/i, label: 'Cohere', monogram: 'Co', color: '#39594d' },
  { test: /(^|[/:])grok/i, label: 'xAI Grok', monogram: 'xA', color: '#a1a1aa' },
  { test: /nemotron/i, label: 'NVIDIA Nemotron', monogram: 'NV', color: '#76b900' },
  { test: /(^|[/:])(kimi|moonshot)/i, label: 'Moonshot Kimi', monogram: 'Ki', color: '#5b8cff' },
  { test: /(^|[/:])(glm|chatglm)/i, label: 'Zhipu GLM', monogram: 'GL', color: '#3b82f6' },
  { test: /(^|[/:])(sonar|pplx)/i, label: 'Perplexity Sonar', monogram: 'Px', color: '#20b8cd' },
  { test: /(^|[/:])granite/i, label: 'IBM Granite', monogram: 'Gr', color: '#0f62fe' },
  { test: /(^|[/:])(minimax|abab)/i, label: 'MiniMax', monogram: 'MM', color: '#f23f5d' },
];

export function detectFamily(modelId: string): Family | undefined {
  return MODEL_FAMILIES.find(f => f.test.test(modelId));
}

export function resolveIdentity(provider: Pick<ProviderConfig, 'name' | 'identity'>, modelId?: string): ResolvedIdentity {
  if (provider.identity.customImage) {
    return { kind: 'custom-image', label: provider.name, monogram: provider.identity.monogram, color: provider.identity.color, image: provider.identity.customImage };
  }
  const family = modelId ? detectFamily(modelId) : undefined;
  if (family) return { kind: 'family', label: family.label, monogram: family.monogram, color: family.color };
  return { kind: 'provider', label: provider.name, monogram: provider.identity.monogram, color: provider.identity.color };
}
