import {
  ProviderError,
  UNKNOWN_CAPABILITIES,
  isObject,
  joinUrl,
  num,
  posInt,
  str,
  strArray,
  type ChatRequest,
  type FinishReason,
  type ModelCapabilities,
  type ModelPricing,
  type Modality,
  type StreamEvent,
  type Support,
} from '@cookcode/shared';
import type { AdapterContext, DiscoveredModel, ProviderAdapter } from '../adapter';
import { assertMessages, collectStream, guardStream, LIST_TIMEOUT_MS, STREAM_IDLE_TIMEOUT_MS, testViaListing } from '../common';
import { normalizeUnknownError, send, sendJson } from '../http';
import { parseSse } from '../sse';

const MODALITIES: ReadonlySet<string> = new Set(['text', 'image', 'audio', 'video', 'file', 'embedding']);

function modalities(value: unknown): Modality[] {
  return (strArray(value) ?? []).filter((m): m is Modality => MODALITIES.has(m));
}

const yesIf = (flag: boolean | undefined): Support => (flag === undefined ? 'unknown' : flag ? 'yes' : 'no');

/**
 * Normalizes one entry of an OpenAI-style `/models` listing. Many providers
 * extend the base shape (`{id, owned_by, created}`) with their own fields;
 * each known extension is read only when present and well-typed.
 */
export function normalizeOpenAiModel(raw: unknown): DiscoveredModel | undefined {
  if (!isObject(raw)) return undefined;
  const id = str(raw.id);
  if (!id) return undefined;

  const capabilities: ModelCapabilities = { ...UNKNOWN_CAPABILITIES };
  let inputModalities: Modality[] = [];
  let outputModalities: Modality[] = [];
  let contextWindow =
    posInt(raw.context_length) ?? posInt(raw.context_window) ?? posInt(raw.max_context_length) ?? posInt(raw.max_model_len);
  let maxOutputTokens = posInt(raw.max_completion_tokens) ?? posInt(raw.max_output_tokens);
  let pricing: ModelPricing | undefined;

  // OpenRouter / Hugging Face router: architecture.{input,output}_modalities
  if (isObject(raw.architecture)) {
    inputModalities = modalities(raw.architecture.input_modalities);
    outputModalities = modalities(raw.architecture.output_modalities);
  }
  if (inputModalities.length) capabilities.vision = inputModalities.includes('image') ? 'yes' : 'no';

  // OpenRouter: supported_parameters lists the request params a model accepts.
  const params = strArray(raw.supported_parameters);
  if (params) {
    capabilities.tools = yesIf(params.includes('tools'));
    capabilities.jsonMode = yesIf(params.includes('response_format') || params.includes('structured_outputs'));
    capabilities.reasoning = yesIf(params.includes('reasoning') || params.includes('include_reasoning'));
  }
  if (isObject(raw.top_provider)) {
    maxOutputTokens ??= posInt(raw.top_provider.max_completion_tokens);
    contextWindow ??= posInt(raw.top_provider.context_length);
  }

  // OpenRouter pricing: USD per token, as strings.
  if (isObject(raw.pricing) && (typeof raw.pricing.prompt === 'string' || typeof raw.pricing.completion === 'string')) {
    const p = num(raw.pricing.prompt);
    const c = num(raw.pricing.completion);
    if (p !== undefined || c !== undefined) {
      pricing = {
        currency: 'USD',
        source: 'Listing /models du fournisseur (prix par token converti par million)',
        ...(p !== undefined && p >= 0 && { inputPerMTok: round(p * 1e6) }),
        ...(c !== undefined && c >= 0 && { outputPerMTok: round(c * 1e6) }),
      };
    }
  } else if (isObject(raw.pricing) && (typeof raw.pricing.input === 'number' || typeof raw.pricing.output === 'number')) {
    // Together: USD per million tokens.
    const i = num(raw.pricing.input);
    const o = num(raw.pricing.output);
    if ((i ?? 0) > 0 || (o ?? 0) > 0) {
      pricing = {
        currency: 'USD',
        source: 'Listing /models du fournisseur (prix par million de tokens)',
        ...(i !== undefined && { inputPerMTok: i }),
        ...(o !== undefined && { outputPerMTok: o }),
      };
    }
  }

  // Mistral: capabilities object with booleans.
  if (isObject(raw.capabilities)) {
    const caps = raw.capabilities;
    if (typeof caps.function_calling === 'boolean') capabilities.tools = yesIf(caps.function_calling);
    if (typeof caps.vision === 'boolean') capabilities.vision = yesIf(caps.vision);
    if (typeof caps.completion_chat === 'boolean' && caps.completion_chat && !inputModalities.length) {
      inputModalities = caps.vision === true ? ['text', 'image'] : ['text'];
      outputModalities = ['text'];
    }
  }

  // Hugging Face router: per-inference-provider details.
  if (Array.isArray(raw.providers)) {
    let anyTools = false;
    let anyJson = false;
    let sawTools = false;
    let sawJson = false;
    for (const p of raw.providers) {
      if (!isObject(p)) continue;
      const ctx = posInt(p.context_length);
      if (ctx && (!contextWindow || ctx > contextWindow)) contextWindow = ctx;
      if (typeof p.supports_tools === 'boolean') {
        sawTools = true;
        anyTools ||= p.supports_tools;
      }
      if (typeof p.supports_structured_output === 'boolean') {
        sawJson = true;
        anyJson ||= p.supports_structured_output;
      }
    }
    if (sawTools) capabilities.tools = yesIf(anyTools);
    if (sawJson) capabilities.jsonMode = yesIf(anyJson);
  }

  // Together: type = chat | language | code | image | embedding | rerank | moderation | audio
  const type = str(raw.type);
  if (type === 'embedding') outputModalities = ['embedding'];
  else if (type === 'image' && !outputModalities.length) outputModalities = ['image'];
  else if ((type === 'chat' || type === 'language' || type === 'code') && !outputModalities.length) outputModalities = ['text'];

  const created = num(raw.created);
  const description = str(raw.description);
  const ownedBy = str(raw.owned_by) ?? str(raw.organization);
  const displayName = str(raw.name) ?? str(raw.display_name) ?? id;

  return {
    modelId: id,
    displayName: stripVendorPrefix(displayName),
    inputModalities,
    outputModalities,
    capabilities,
    // Groq exposes `active: false` for decommissioned models.
    availability: raw.active === false ? 'unavailable' : 'listed',
    source: 'provider-api',
    ...(description && { description }),
    ...(ownedBy && { ownedBy }),
    ...(contextWindow && { contextWindow }),
    ...(maxOutputTokens && { maxOutputTokens }),
    ...(pricing && { pricing }),
    ...(created && created > 0 && { releasedAt: new Date(created * 1000).toISOString() }),
  };
}

/** "Anthropic: Claude X" → "Claude X" (OpenRouter display names). */
function stripVendorPrefix(name: string): string {
  const m = /^[^:]{2,40}:\s+(.+)$/.exec(name);
  return m?.[1] ?? name;
}

const round = (n: number) => Math.round(n * 10_000) / 10_000;

export function parseModelList(json: unknown): DiscoveredModel[] {
  const list = Array.isArray(json) ? json : isObject(json) && Array.isArray(json.data) ? json.data : undefined;
  if (!list) {
    throw new ProviderError({ kind: 'invalid_response', message: 'Format de liste de modèles non reconnu.' });
  }
  const seen = new Set<string>();
  const out: DiscoveredModel[] = [];
  for (const item of list) {
    const model = normalizeOpenAiModel(item);
    if (model && !seen.has(model.modelId)) {
      seen.add(model.modelId);
      out.push(model);
    }
  }
  return out;
}

function mapFinish(reason: unknown): FinishReason | undefined {
  switch (reason) {
    case 'stop':
    case 'end_turn':
    case 'eos':
      return 'stop';
    case 'length':
    case 'max_tokens':
      return 'length';
    case 'tool_calls':
    case 'function_call':
      return 'tool_calls';
    case 'content_filter':
      return 'content_filter';
    case null:
    case undefined:
      return undefined;
    default:
      return 'unknown';
  }
}

export function buildChatBody(ctx: AdapterContext, req: ChatRequest, stream: boolean): Record<string, unknown> {
  const p = req.params ?? {};
  const body: Record<string, unknown> = {
    model: req.model,
    messages: req.messages.map(m => ({ role: m.role, content: m.content })),
    stream,
  };
  if (p.temperature !== undefined) body.temperature = p.temperature;
  if (p.topP !== undefined) body.top_p = p.topP;
  if (p.maxTokens !== undefined) body.max_tokens = p.maxTokens;
  if (p.stop?.length) body.stop = p.stop;
  if (stream && ctx.provider.options?.includeStreamUsage) body.stream_options = { include_usage: true };
  return body;
}

/** Parses the data payloads of an OpenAI-style chat completion stream. */
export async function* parseChatStream(sse: AsyncIterable<{ data: string }>): AsyncGenerator<StreamEvent> {
  let finish: FinishReason | undefined;
  for await (const { data } of sse) {
    if (data === '[DONE]') break;
    let json: unknown;
    try {
      json = JSON.parse(data);
    } catch {
      throw new ProviderError({ kind: 'invalid_response', message: 'Fragment de flux illisible.' });
    }
    if (!isObject(json)) continue;
    if (json.error !== undefined) {
      const e = json.error;
      const message = isObject(e) ? (str(e.message) ?? 'Erreur du fournisseur') : (str(e) ?? 'Erreur du fournisseur');
      const code = isObject(e) ? num(e.code) : undefined;
      throw new ProviderError({
        kind: code === 429 ? 'rate_limit' : code && code >= 500 ? 'server' : 'bad_request',
        message,
        providerMessage: message,
        ...(code !== undefined && { status: code }),
      });
    }
    const choice = Array.isArray(json.choices) && isObject(json.choices[0]) ? json.choices[0] : undefined;
    if (choice) {
      const delta = isObject(choice.delta) ? choice.delta : isObject(choice.message) ? choice.message : undefined;
      if (delta) {
        const reasoning = str(delta.reasoning_content) ?? str(delta.reasoning);
        if (reasoning) yield { type: 'reasoning', text: reasoning };
        const text = typeof delta.content === 'string' ? delta.content : undefined;
        if (text) yield { type: 'text', text };
      }
      finish = mapFinish(choice.finish_reason) ?? finish;
    }
    if (isObject(json.usage)) {
      const inputTokens = posInt(json.usage.prompt_tokens);
      const outputTokens = posInt(json.usage.completion_tokens);
      if (inputTokens !== undefined || outputTokens !== undefined) {
        yield {
          type: 'usage',
          usage: { ...(inputTokens !== undefined && { inputTokens }), ...(outputTokens !== undefined && { outputTokens }) },
        };
      }
    }
  }
  yield { type: 'done', finishReason: finish ?? 'stop' };
}

export const openAiCompatibleAdapter: ProviderAdapter = {
  protocol: 'openai-compatible',
  label: 'Compatible OpenAI (/chat/completions)',
  features: { listModels: true, modelDetails: false, streaming: true, systemPrompt: true },
  defaultModelsPath: 'models',

  testConnection(ctx) {
    return testViaListing(this, ctx);
  },

  async listModels(ctx) {
    const { provider, transport } = ctx;
    const json = await sendJson(transport, {
      providerId: provider.id,
      method: 'GET',
      url: joinUrl(provider.baseUrl, provider.discovery.path ?? this.defaultModelsPath),
      headers: { accept: 'application/json', ...provider.extraHeaders },
      timeoutMs: LIST_TIMEOUT_MS,
    });
    return parseModelList(json);
  },

  async getModelDetails(ctx, modelId) {
    const models = await this.listModels(ctx);
    return models.find(m => m.modelId === modelId);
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
        url: joinUrl(provider.baseUrl, 'chat/completions'),
        headers: { 'content-type': 'application/json', accept: 'text/event-stream', ...provider.extraHeaders },
        body: JSON.stringify(buildChatBody(ctx, req, true)),
        timeoutMs: STREAM_IDLE_TIMEOUT_MS,
        ...(signal && { signal }),
      });
      yield* parseChatStream(parseSse(res.body));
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
