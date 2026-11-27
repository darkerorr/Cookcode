import {
  ProviderError,
  UNKNOWN_CAPABILITIES,
  isObject,
  joinUrl,
  posInt,
  str,
  strArray,
  type ChatRequest,
  type FinishReason,
  type StreamEvent,
} from '@cookcode/shared';
import type { AdapterContext, DiscoveredModel, ProviderAdapter } from '../adapter';
import { assertMessages, collectStream, guardStream, LIST_TIMEOUT_MS, STREAM_IDLE_TIMEOUT_MS, testViaListing } from '../common';
import { normalizeUnknownError, send, sendJson } from '../http';
import { parseSse } from '../sse';

const MAX_PAGES = 20;

export function normalizeGeminiModel(raw: unknown): DiscoveredModel | undefined {
  if (!isObject(raw)) return undefined;
  const name = str(raw.name);
  if (!name) return undefined;
  const id = name.replace(/^models\//, '');
  const methods = strArray(raw.supportedGenerationMethods) ?? [];
  const chat = methods.includes('generateContent');
  const embed = methods.includes('embedContent') || methods.includes('batchEmbedContents');
  const contextWindow = posInt(raw.inputTokenLimit);
  const maxOutputTokens = posInt(raw.outputTokenLimit);
  const description = str(raw.description);
  return {
    modelId: id,
    displayName: str(raw.displayName) ?? id,
    ownedBy: 'Google',
    inputModalities: chat || embed ? ['text'] : [],
    outputModalities: chat ? ['text'] : embed ? ['embedding'] : [],
    capabilities: {
      ...UNKNOWN_CAPABILITIES,
      streaming: methods.length ? (chat ? 'yes' : 'no') : 'unknown',
      ...(typeof raw.thinking === 'boolean' && { reasoning: raw.thinking ? 'yes' : 'no' }),
    },
    availability: 'listed',
    source: 'provider-api',
    ...(description && { description }),
    ...(contextWindow && { contextWindow }),
    ...(maxOutputTokens && { maxOutputTokens }),
  };
}

export function buildGeminiBody(req: ChatRequest): Record<string, unknown> {
  const p = req.params ?? {};
  const system = req.messages.filter(m => m.role === 'system').map(m => m.content).join('\n\n');
  const contents: Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }> = [];
  for (const m of req.messages) {
    if (m.role === 'system') continue;
    const role = m.role === 'assistant' ? 'model' : 'user';
    const last = contents[contents.length - 1];
    if (last && last.role === role) last.parts.push({ text: m.content });
    else contents.push({ role, parts: [{ text: m.content }] });
  }
  const generationConfig: Record<string, unknown> = {};
  if (p.temperature !== undefined) generationConfig.temperature = p.temperature;
  if (p.topP !== undefined) generationConfig.topP = p.topP;
  if (p.maxTokens !== undefined) generationConfig.maxOutputTokens = p.maxTokens;
  if (p.stop?.length) generationConfig.stopSequences = p.stop;
  return {
    contents,
    ...(system && { systemInstruction: { parts: [{ text: system }] } }),
    ...(Object.keys(generationConfig).length && { generationConfig }),
  };
}

function mapFinish(reason: unknown): FinishReason | undefined {
  switch (reason) {
    case undefined:
    case null:
    case 'FINISH_REASON_UNSPECIFIED':
      return undefined;
    case 'STOP':
      return 'stop';
    case 'MAX_TOKENS':
      return 'length';
    case 'SAFETY':
    case 'RECITATION':
    case 'BLOCKLIST':
    case 'PROHIBITED_CONTENT':
    case 'SPII':
      return 'content_filter';
    default:
      return 'unknown';
  }
}

export async function* parseGeminiStream(sse: AsyncIterable<{ data: string }>): AsyncGenerator<StreamEvent> {
  let finish: FinishReason | undefined;
  for await (const { data } of sse) {
    let json: unknown;
    try {
      json = JSON.parse(data);
    } catch {
      throw new ProviderError({ kind: 'invalid_response', message: 'Fragment de flux illisible.' });
    }
    if (!isObject(json)) continue;
    if (isObject(json.error)) {
      const message = str(json.error.message) ?? 'Erreur du fournisseur';
      throw new ProviderError({ kind: 'bad_request', message, providerMessage: message });
    }
    if (isObject(json.promptFeedback) && str(json.promptFeedback.blockReason)) {
      throw new ProviderError({
        kind: 'content_filter',
        message: `Demande bloquée par le fournisseur (${String(json.promptFeedback.blockReason)}).`,
      });
    }
    const cand = Array.isArray(json.candidates) && isObject(json.candidates[0]) ? json.candidates[0] : undefined;
    if (cand) {
      const parts = isObject(cand.content) && Array.isArray(cand.content.parts) ? cand.content.parts : [];
      for (const part of parts) {
        if (!isObject(part) || typeof part.text !== 'string' || !part.text) continue;
        yield part.thought === true ? { type: 'reasoning', text: part.text } : { type: 'text', text: part.text };
      }
      finish = mapFinish(cand.finishReason) ?? finish;
    }
    if (isObject(json.usageMetadata)) {
      const inputTokens = posInt(json.usageMetadata.promptTokenCount);
      const outputTokens = posInt(json.usageMetadata.candidatesTokenCount);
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

export const geminiAdapter: ProviderAdapter = {
  protocol: 'gemini',
  label: 'Google Gemini API (generateContent)',
  features: { listModels: true, modelDetails: true, streaming: true, systemPrompt: true },
  defaultModelsPath: 'models',

  testConnection(ctx) {
    return testViaListing(this, ctx);
  },

  async listModels(ctx: AdapterContext) {
    const { provider, transport } = ctx;
    const out: DiscoveredModel[] = [];
    let token: string | undefined;
    for (let page = 0; page < MAX_PAGES; page++) {
      const query = `?pageSize=1000${token ? `&pageToken=${encodeURIComponent(token)}` : ''}`;
      const json = await sendJson(transport, {
        providerId: provider.id,
        method: 'GET',
        url: joinUrl(provider.baseUrl, (provider.discovery.path ?? this.defaultModelsPath) + query),
        headers: { accept: 'application/json', ...provider.extraHeaders },
        timeoutMs: LIST_TIMEOUT_MS,
      });
      if (!isObject(json) || !Array.isArray(json.models)) {
        if (isObject(json) && Object.keys(json).length === 0) break; // empty account listing
        throw new ProviderError({ kind: 'invalid_response', message: 'Format de liste de modèles Gemini non reconnu.' });
      }
      for (const item of json.models) {
        const m = normalizeGeminiModel(item);
        if (m) out.push(m);
      }
      token = str(json.nextPageToken);
      if (!token) break;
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
    return normalizeGeminiModel(json);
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
        url: joinUrl(provider.baseUrl, `models/${encodeURIComponent(req.model)}:streamGenerateContent?alt=sse`),
        headers: { 'content-type': 'application/json', accept: 'text/event-stream', ...provider.extraHeaders },
        body: JSON.stringify(buildGeminiBody(req)),
        timeoutMs: STREAM_IDLE_TIMEOUT_MS,
        ...(signal && { signal }),
      });
      yield* parseGeminiStream(parseSse(res.body));
    }
    return guardStream(run(), signal);
  },

  getCapabilities(model) {
    return { ...UNKNOWN_CAPABILITIES, ...model.capabilities };
  },

  normalizeError: normalizeUnknownError,
};
