import {
  ProviderError,
  UNKNOWN_CAPABILITIES,
  isObject,
  joinUrl,
  posInt,
  str,
  type ChatMessage,
  type ChatRequest,
  type FinishReason,
  type StreamEvent,
} from '@cookcode/shared';
import type { AdapterContext, DiscoveredModel, ProviderAdapter } from '../adapter';
import { assertMessages, collectStream, guardStream, LIST_TIMEOUT_MS, STREAM_IDLE_TIMEOUT_MS, testViaListing } from '../common';
import { normalizeUnknownError, send, sendJson } from '../http';
import { parseSse } from '../sse';

/** Anthropic requires `max_tokens`; used only when the user did not set one. */
export const ANTHROPIC_DEFAULT_MAX_TOKENS = 4096;
const MAX_PAGES = 20;

export function normalizeAnthropicModel(raw: unknown): DiscoveredModel | undefined {
  if (!isObject(raw)) return undefined;
  const id = str(raw.id);
  if (!id) return undefined;
  const contextWindow = posInt(raw.max_input_tokens) ?? posInt(raw.context_window);
  const maxOutputTokens = posInt(raw.max_tokens) ?? posInt(raw.max_output_tokens);
  const releasedAt = str(raw.created_at);
  return {
    modelId: id,
    displayName: str(raw.display_name) ?? id,
    ownedBy: 'Anthropic',
    // The Messages API is text-in/text-out for every listed model; image input
    // support is per model and not exposed by the listing, so it stays unknown.
    inputModalities: ['text'],
    outputModalities: ['text'],
    capabilities: { ...UNKNOWN_CAPABILITIES, streaming: 'yes' },
    availability: 'listed',
    source: 'provider-api',
    ...(contextWindow && { contextWindow }),
    ...(maxOutputTokens && { maxOutputTokens }),
    ...(releasedAt && { releasedAt }),
  };
}

/** Splits system prompts out and merges consecutive same-role turns (API requirement). */
export function toAnthropicMessages(messages: ChatMessage[]): {
  system?: string;
  messages: Array<{ role: 'user' | 'assistant'; content: string }>;
} {
  const system = messages
    .filter(m => m.role === 'system')
    .map(m => m.content)
    .join('\n\n');
  const out: Array<{ role: 'user' | 'assistant'; content: string }> = [];
  for (const m of messages) {
    if (m.role === 'system') continue;
    const last = out[out.length - 1];
    if (last && last.role === m.role) last.content += `\n\n${m.content}`;
    else out.push({ role: m.role, content: m.content });
  }
  if (out[0]?.role === 'assistant') out.unshift({ role: 'user', content: '(suite de la conversation)' });
  return { ...(system && { system }), messages: out };
}

export function buildAnthropicBody(req: ChatRequest, stream: boolean): Record<string, unknown> {
  const p = req.params ?? {};
  const { system, messages } = toAnthropicMessages(req.messages);
  return {
    model: req.model,
    max_tokens: p.maxTokens ?? ANTHROPIC_DEFAULT_MAX_TOKENS,
    messages,
    stream,
    ...(system && { system }),
    ...(p.temperature !== undefined && { temperature: p.temperature }),
    ...(p.topP !== undefined && { top_p: p.topP }),
    ...(p.stop?.length && { stop_sequences: p.stop }),
  };
}

function mapStop(reason: unknown): FinishReason {
  switch (reason) {
    case 'end_turn':
    case 'stop_sequence':
      return 'stop';
    case 'max_tokens':
      return 'length';
    case 'tool_use':
      return 'tool_calls';
    case 'refusal':
      return 'content_filter';
    default:
      return 'unknown';
  }
}

export async function* parseAnthropicStream(sse: AsyncIterable<{ event?: string; data: string }>): AsyncGenerator<StreamEvent> {
  let finish: FinishReason = 'unknown';
  for await (const ev of sse) {
    let json: unknown;
    try {
      json = JSON.parse(ev.data);
    } catch {
      throw new ProviderError({ kind: 'invalid_response', message: 'Fragment de flux illisible.' });
    }
    if (!isObject(json)) continue;
    const type = str(json.type) ?? ev.event;
    if (type === 'error') {
      const e = isObject(json.error) ? json.error : {};
      const errType = str(e.type);
      const message = str(e.message) ?? 'Erreur du fournisseur';
      throw new ProviderError({
        kind: errType === 'overloaded_error' || errType === 'api_error' ? 'server' : errType === 'rate_limit_error' ? 'rate_limit' : 'bad_request',
        message,
        providerMessage: message,
      });
    }
    if (type === 'message_start' && isObject(json.message) && isObject(json.message.usage)) {
      const inputTokens = posInt(json.message.usage.input_tokens);
      if (inputTokens !== undefined) yield { type: 'usage', usage: { inputTokens } };
    } else if (type === 'content_block_delta' && isObject(json.delta)) {
      const d = json.delta;
      if (d.type === 'text_delta' && typeof d.text === 'string' && d.text) yield { type: 'text', text: d.text };
      else if (d.type === 'thinking_delta' && typeof d.thinking === 'string' && d.thinking) yield { type: 'reasoning', text: d.thinking };
    } else if (type === 'message_delta') {
      if (isObject(json.delta) && json.delta.stop_reason) finish = mapStop(json.delta.stop_reason);
      if (isObject(json.usage)) {
        const outputTokens = posInt(json.usage.output_tokens);
        if (outputTokens !== undefined) yield { type: 'usage', usage: { outputTokens } };
      }
    } else if (type === 'message_stop') {
      break;
    }
  }
  yield { type: 'done', finishReason: finish === 'unknown' ? 'stop' : finish };
}

export const anthropicAdapter: ProviderAdapter = {
  protocol: 'anthropic',
  label: 'Anthropic Messages API',
  features: { listModels: true, modelDetails: true, streaming: true, systemPrompt: true },
  defaultModelsPath: 'models',

  testConnection(ctx) {
    return testViaListing(this, ctx);
  },

  async listModels(ctx: AdapterContext) {
    const { provider, transport } = ctx;
    const out: DiscoveredModel[] = [];
    let after: string | undefined;
    for (let page = 0; page < MAX_PAGES; page++) {
      const query = `?limit=1000${after ? `&after_id=${encodeURIComponent(after)}` : ''}`;
      const json = await sendJson(transport, {
        providerId: provider.id,
        method: 'GET',
        url: joinUrl(provider.baseUrl, (provider.discovery.path ?? this.defaultModelsPath) + query),
        headers: { accept: 'application/json', ...provider.extraHeaders },
        timeoutMs: LIST_TIMEOUT_MS,
      });
      if (!isObject(json) || !Array.isArray(json.data)) {
        throw new ProviderError({ kind: 'invalid_response', message: 'Format de liste de modèles Anthropic non reconnu.' });
      }
      for (const item of json.data) {
        const m = normalizeAnthropicModel(item);
        if (m) out.push(m);
      }
      after = str(json.last_id);
      if (json.has_more !== true || !after) break;
    }
    return out;
  },

  async getModelDetails(ctx, modelId) {
    const json = await sendJson(ctx.transport, {
      providerId: ctx.provider.id,
      method: 'GET',
      url: joinUrl(ctx.provider.baseUrl, `models/${encodeURIComponent(modelId)}`),
      headers: { accept: 'application/json', ...ctx.provider.extraHeaders },
      timeoutMs: LIST_TIMEOUT_MS,
    });
    return normalizeAnthropicModel(json);
  },

  async sendMessage(ctx, req, signal) {
    return collectStream(this.streamMessage(ctx, req, signal));
  },

  streamMessage(ctx, req, signal) {
    assertMessages(req);
    const { provider, transport } = ctx;
    async function* run(): AsyncGenerator<StreamEvent> {
      const res = await send(transport, {
        providerId: provider.id,
        method: 'POST',
        url: joinUrl(provider.baseUrl, 'messages'),
        headers: { 'content-type': 'application/json', accept: 'text/event-stream', ...provider.extraHeaders },
        body: JSON.stringify(buildAnthropicBody(req, true)),
        timeoutMs: STREAM_IDLE_TIMEOUT_MS,
        ...(signal && { signal }),
      });
      yield* parseAnthropicStream(parseSse(res.body));
    }
    return guardStream(run(), signal);
  },

  getCapabilities(model) {
    // Every chat model behind this protocol is reached through the streaming endpoint.
    const caps = { ...UNKNOWN_CAPABILITIES, ...model.capabilities };
    return caps.streaming === 'unknown' ? { ...caps, streaming: 'yes' } : caps;
  },

  normalizeError: normalizeUnknownError,
};
