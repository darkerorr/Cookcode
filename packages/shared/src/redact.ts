/**
 * Removes anything that looks like a credential from free text before it is
 * displayed or logged. Provider error bodies sometimes echo the key back.
 */
const REDACTED = '[redacted]';

const RULES: Array<[RegExp, string]> = [
  [/\b(Bearer)\s+[A-Za-z0-9._~+/=-]{8,}/gi, `$1 ${REDACTED}`],
  [/([?&](?:key|api_key|apikey|access_token|token)=)[^&\s"']+/gi, `$1${REDACTED}`],
  [/\bsk-[A-Za-z0-9_-]{8,}/g, REDACTED], // OpenAI / Anthropic / DeepSeek / OpenRouter
  [/\bnvapi-[A-Za-z0-9_-]{8,}/g, REDACTED], // NVIDIA
  [/\bhf_[A-Za-z0-9]{8,}/g, REDACTED], // Hugging Face
  [/\bgsk_[A-Za-z0-9]{8,}/g, REDACTED], // Groq
  [/\bcsk-[A-Za-z0-9]{8,}/g, REDACTED], // Cerebras
  [/\bfw_[A-Za-z0-9]{8,}/g, REDACTED], // Fireworks
  [/\bpplx-[A-Za-z0-9]{8,}/g, REDACTED], // Perplexity
  [/\bAIza[0-9A-Za-z_-]{20,}/g, REDACTED], // Google
];

export function redactSecrets(input: string, knownSecrets: readonly string[] = []): string {
  let out = input;
  for (const secret of knownSecrets) {
    if (secret.length >= 6) out = out.split(secret).join(REDACTED);
  }
  for (const [pattern, replacement] of RULES) out = out.replace(pattern, replacement);
  return out;
}
