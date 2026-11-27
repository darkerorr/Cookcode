import { ProviderError, type ProtocolId } from '@cookcode/shared';
import type { ProviderAdapter } from './adapter';
import { anthropicAdapter } from './protocols/anthropic';
import { geminiAdapter } from './protocols/gemini';
import { openAiCompatibleAdapter } from './protocols/openai-compatible';

const adapters = new Map<ProtocolId, ProviderAdapter>();

/** Registers (or replaces) the adapter for a protocol. */
export function registerAdapter(adapter: ProviderAdapter): void {
  adapters.set(adapter.protocol, adapter);
}

export function getAdapter(protocol: ProtocolId): ProviderAdapter {
  const adapter = adapters.get(protocol);
  if (!adapter) throw new ProviderError({ kind: 'unsupported', message: `Aucun adaptateur pour le protocole « ${protocol} ».` });
  return adapter;
}

export function listAdapters(): ProviderAdapter[] {
  return [...adapters.values()];
}

registerAdapter(openAiCompatibleAdapter);
registerAdapter(anthropicAdapter);
registerAdapter(geminiAdapter);
