import { joinUrl, type ProtocolId } from '@cookcode/shared';
import { getAdapter } from './registry';

/** Request paths (relative to the base URL) each protocol uses to chat. `{model}` is the model id. */
const CHAT_PATH: Record<ProtocolId, string> = {
  'openai-compatible': 'chat/completions',
  anthropic: 'messages',
  gemini: 'models/{model}:streamGenerateContent?alt=sse',
};

export interface EndpointPreview {
  /** GET, used by automatic model discovery and the connection test. */
  models: string;
  /** POST, used for every message. */
  chat: string;
}

/**
 * The URLs CookCode will call for a provider, so a user configuring a custom
 * endpoint can check them before saving. Mirrors the adapters (tested against them).
 */
export function previewEndpoints(protocol: ProtocolId, baseUrl: string, modelsPath?: string): EndpointPreview {
  const adapter = getAdapter(protocol);
  return {
    models: joinUrl(baseUrl, modelsPath ?? adapter.defaultModelsPath),
    chat: joinUrl(baseUrl, CHAT_PATH[protocol]),
  };
}
