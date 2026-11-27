/**
 * Core domain types shared by every CookCode package.
 *
 * Rule of thumb: anything that is not *known* is `undefined` / `'unknown'`.
 * We never fill gaps with guesses — the UI must be able to tell
 * "the provider said no" apart from "nobody told us".
 */

/** Wire protocol spoken by a provider endpoint. */
export type ProtocolId = 'openai-compatible' | 'anthropic' | 'gemini';

/** How the native layer authenticates requests. The key itself never reaches JS. */
export type AuthScheme = 'bearer' | 'x-api-key' | 'x-goog-api-key' | 'none';

/** Tri-state support flag. `unknown` means no reliable source told us. */
export type Support = 'yes' | 'no' | 'unknown';

export type Modality = 'text' | 'image' | 'audio' | 'video' | 'file' | 'embedding';

export interface ModelDiscoveryConfig {
  /** `auto`: query the provider's listing endpoint. `manual`: user enters model ids. */
  mode: 'auto' | 'manual';
  /** Path appended to the base URL for listing models (protocol default when omitted). */
  path?: string;
}

export interface VisualIdentity {
  /** Two-letter monogram used for generated fallback marks. */
  monogram: string;
  /** Brand-ish accent used for generated marks. Not an official asset. */
  color: string;
  /** Id of a bundled official mark, when one is shipped with the app. */
  logoId?: string;
  /** User-provided image (data URI), for custom providers. */
  customImage?: string;
}

/** Protocol-level switches for endpoints that diverge from the reference API. */
export interface ProviderOptions {
  /** Send `stream_options.include_usage` (OpenAI-style) to get token counts while streaming. */
  includeStreamUsage?: boolean;
}

export interface ProviderConfig {
  id: string;
  name: string;
  /** Preset this provider was created from, `null` for fully custom ones. */
  presetId: string | null;
  protocol: ProtocolId;
  baseUrl: string;
  authScheme: AuthScheme;
  /** Non-secret headers sent with every request (e.g. `anthropic-version`). */
  extraHeaders: Record<string, string>;
  discovery: ModelDiscoveryConfig;
  identity: VisualIdentity;
  options?: ProviderOptions;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ModelCapabilities {
  streaming: Support;
  tools: Support;
  jsonMode: Support;
  vision: Support;
  reasoning: Support;
}

export interface ModelPricing {
  /** USD per million input tokens. */
  inputPerMTok?: number;
  /** USD per million output tokens. */
  outputPerMTok?: number;
  currency: 'USD';
  /** Where the figure came from, shown to the user. */
  source: string;
}

/**
 * - `verified`: a real request with the user's credentials succeeded.
 * - `listed`: returned by the provider's listing endpoint, not yet exercised.
 * - `restricted`: the provider reports that extra permission is needed.
 * - `unavailable`: a request failed in a way that indicates no access.
 */
export type ModelAvailability = 'verified' | 'listed' | 'restricted' | 'unavailable';

export interface ModelInfo {
  providerId: string;
  /** Identifier sent to the API. */
  modelId: string;
  displayName: string;
  description?: string;
  ownedBy?: string;
  contextWindow?: number;
  maxOutputTokens?: number;
  inputModalities: Modality[];
  outputModalities: Modality[];
  capabilities: ModelCapabilities;
  pricing?: ModelPricing;
  availability: ModelAvailability;
  /** `provider-api` when discovered, `user` when typed in manually. */
  source: 'provider-api' | 'user';
  /** Creation date reported by the provider (ISO string). */
  releasedAt?: string;
}

export type ChatRole = 'system' | 'user' | 'assistant';

export interface ChatMessage {
  role: ChatRole;
  content: string;
}

export interface GenerationParams {
  temperature?: number;
  topP?: number;
  maxTokens?: number;
  stop?: string[];
}

export interface ChatRequest {
  model: string;
  messages: ChatMessage[];
  params?: GenerationParams;
}

export interface TokenUsage {
  inputTokens?: number;
  outputTokens?: number;
}

export type FinishReason = 'stop' | 'length' | 'tool_calls' | 'content_filter' | 'cancelled' | 'error' | 'unknown';

export type StreamEvent =
  | { type: 'text'; text: string }
  | { type: 'reasoning'; text: string }
  | { type: 'usage'; usage: TokenUsage }
  | { type: 'done'; finishReason: FinishReason };

export interface ChatResult {
  text: string;
  reasoning?: string;
  usage?: TokenUsage;
  finishReason: FinishReason;
}

export const UNKNOWN_CAPABILITIES: Readonly<ModelCapabilities> = Object.freeze({
  streaming: 'unknown',
  tools: 'unknown',
  jsonMode: 'unknown',
  vision: 'unknown',
  reasoning: 'unknown',
});
