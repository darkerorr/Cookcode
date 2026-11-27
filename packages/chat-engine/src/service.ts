import {
  ProviderError,
  createId,
  type ChatMessage,
  type FinishReason,
  type GenerationParams,
  type ModelInfo,
  type ProviderConfig,
  type TokenUsage,
} from '@cookcode/shared';
import { getAdapter, normalizeUnknownError, type Transport } from '@cookcode/providers';
import type { Database, StoredMessage } from '@cookcode/database';
import { buildContext, titleFromMessage } from './context';

export interface ChatTarget {
  provider: ProviderConfig;
  modelId: string;
  /** Known model metadata (context window), used for history trimming. */
  model?: Pick<ModelInfo, 'contextWindow' | 'maxOutputTokens'>;
}

export type ChatEvent =
  | { type: 'message'; message: StoredMessage }
  | { type: 'conversation'; conversationId: string };

export interface ChatServiceOptions {
  /** Minimum delay between database writes of a streaming message. */
  persistIntervalMs?: number;
  /** Per-target deadline for comparisons. */
  compareTimeoutMs?: number;
}

const ERRORS_MEANING_NO_ACCESS = new Set(['not_found', 'permission']);

/**
 * Orchestrates conversations: persistence, streaming, cancellation,
 * regeneration and multi-model comparison. UI layers subscribe to events and
 * render live message state; the database is updated in throttled steps.
 */
export class ChatService {
  private readonly controllers = new Map<string, AbortController>();
  private readonly listeners = new Set<(e: ChatEvent) => void>();
  private readonly persistIntervalMs: number;
  private readonly compareTimeoutMs: number;

  constructor(
    private readonly db: Database,
    private readonly transport: Transport,
    options: ChatServiceOptions = {},
  ) {
    this.persistIntervalMs = options.persistIntervalMs ?? 250;
    this.compareTimeoutMs = options.compareTimeoutMs ?? 180_000;
  }

  subscribe(listener: (e: ChatEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(e: ChatEvent) {
    for (const l of this.listeners) l(e);
  }

  isRunning(messageId: string): boolean {
    return this.controllers.has(messageId);
  }

  cancel(messageId: string): void {
    this.controllers.get(messageId)?.abort();
  }

  cancelAll(): void {
    for (const c of this.controllers.values()) c.abort();
  }

  /** Sends a user message to one model and streams the answer. */
  async send(conversationId: string, text: string, target: ChatTarget): Promise<StoredMessage> {
    const content = text.trim();
    if (!content) throw new ProviderError({ kind: 'config', message: 'Le message est vide.' });
    await this.maybeTitle(conversationId, content);
    const user = await this.db.messages.append({ conversationId, role: 'user', content });
    this.emit({ type: 'message', message: user });
    return this.respond(conversationId, target);
  }

  /** Re-runs the answer to the last user turn (optionally with another model). */
  async regenerate(conversationId: string, assistantMessageId: string, target: ChatTarget): Promise<StoredMessage> {
    const messages = await this.db.messages.list(conversationId);
    const msg = messages.find(m => m.id === assistantMessageId);
    if (!msg || msg.role !== 'assistant') throw new ProviderError({ kind: 'config', message: 'Message introuvable.' });
    this.cancel(msg.id);
    await this.db.messages.truncateFrom(conversationId, msg.seq);
    this.emit({ type: 'conversation', conversationId });
    return this.respond(conversationId, target);
  }

  /** Replaces a user message and everything after it, then answers again. */
  async editAndResend(conversationId: string, userMessageId: string, text: string, target: ChatTarget): Promise<StoredMessage> {
    const messages = await this.db.messages.list(conversationId);
    const msg = messages.find(m => m.id === userMessageId);
    if (!msg || msg.role !== 'user') throw new ProviderError({ kind: 'config', message: 'Message introuvable.' });
    for (const m of messages) if (m.seq > msg.seq) this.cancel(m.id);
    await this.db.messages.truncateFrom(conversationId, msg.seq);
    this.emit({ type: 'conversation', conversationId });
    return this.send(conversationId, text, target);
  }

  /**
   * Sends the same prompt to several models in parallel. Each answer keeps
   * its provider/model identity; failures and timeouts are independent.
   */
  async compare(conversationId: string, text: string, targets: ChatTarget[]): Promise<StoredMessage[]> {
    const content = text.trim();
    if (!content) throw new ProviderError({ kind: 'config', message: 'Le message est vide.' });
    if (targets.length < 2) throw new ProviderError({ kind: 'config', message: 'Choisissez au moins deux modèles à comparer.' });
    await this.maybeTitle(conversationId, content);
    const conv = await this.db.conversations.get(conversationId);
    // Each model gets the same single-turn prompt: comparisons stay fair.
    const prompt: ChatMessage[] = [{ role: 'user', content }];
    const user = await this.db.messages.append({ conversationId, role: 'user', content });
    this.emit({ type: 'message', message: user });
    const group = createId('cmp');
    const placeholders: StoredMessage[] = [];
    for (const t of targets) {
      placeholders.push(await this.createAssistant(conversationId, t, group));
    }
    return Promise.all(
      placeholders.map((ph, i) =>
        this.stream(ph, targets[i]!, prompt, conv?.systemPrompt, conv?.params ?? {}, this.compareTimeoutMs, 'compare'),
      ),
    );
  }

  private async maybeTitle(conversationId: string, content: string) {
    const conv = await this.db.conversations.get(conversationId);
    if (!conv) throw new ProviderError({ kind: 'config', message: 'Conversation introuvable.' });
    const existing = await this.db.messages.list(conversationId);
    if (existing.length === 0 && conv.title === 'Nouvelle conversation') {
      await this.db.conversations.update(conversationId, { title: titleFromMessage(content) });
      this.emit({ type: 'conversation', conversationId });
    }
  }

  private async createAssistant(conversationId: string, target: ChatTarget, compareGroup?: string) {
    const msg = await this.db.messages.append({
      conversationId,
      role: 'assistant',
      content: '',
      status: 'streaming',
      providerId: target.provider.id,
      providerName: target.provider.name,
      modelId: target.modelId,
      ...(compareGroup && { compareGroup }),
    });
    this.emit({ type: 'message', message: msg });
    return msg;
  }

  private async respond(conversationId: string, target: ChatTarget): Promise<StoredMessage> {
    const conv = await this.db.conversations.get(conversationId);
    if (!conv) throw new ProviderError({ kind: 'config', message: 'Conversation introuvable.' });
    // Comparison answers are side-by-side alternatives: only the first of a
    // group is kept in the running history.
    const seenGroups = new Set<string>();
    const history: ChatMessage[] = [];
    for (const m of await this.db.messages.list(conversationId)) {
      if (m.status === 'error' || m.status === 'streaming') continue;
      if (m.compareGroup) {
        if (seenGroups.has(m.compareGroup)) continue;
        seenGroups.add(m.compareGroup);
      }
      history.push({ role: m.role, content: m.content });
    }
    const placeholder = await this.createAssistant(conversationId, target);
    return this.stream(placeholder, target, history, conv.systemPrompt, conv.params);
  }

  private async stream(
    placeholder: StoredMessage,
    target: ChatTarget,
    history: ChatMessage[],
    systemPrompt: string | undefined,
    params: GenerationParams,
    timeoutMs?: number,
    kind: 'chat' | 'compare' = 'chat',
  ): Promise<StoredMessage> {
    const startedAt = performance.now();
    let firstTokenMs: number | undefined;
    let errorKind: string | undefined;
    const controller = new AbortController();
    this.controllers.set(placeholder.id, controller);
    let timedOut = false;
    const timer = timeoutMs
      ? setTimeout(() => {
          timedOut = true;
          controller.abort();
        }, timeoutMs)
      : undefined;

    const live: StoredMessage = { ...placeholder };
    let usage: TokenUsage | undefined;
    let finish: FinishReason = 'unknown';
    let lastPersist = 0;
    const persist = async (force = false) => {
      const now = Date.now();
      if (!force && now - lastPersist < this.persistIntervalMs) return;
      lastPersist = now;
      await this.db.messages.update(live.id, { content: live.content, ...(live.reasoning && { reasoning: live.reasoning }) });
    };

    try {
      const adapter = getAdapter(target.provider.protocol);
      const ctx = buildContext(history, {
        ...(systemPrompt && { systemPrompt }),
        ...(target.model?.contextWindow && { contextWindow: target.model.contextWindow }),
        ...(params.maxTokens && { reserveForOutput: params.maxTokens }),
      });
      const events = adapter.streamMessage(
        { provider: target.provider, transport: this.transport },
        { model: target.modelId, messages: ctx.messages, params },
        controller.signal,
      );
      for await (const ev of events) {
        if (ev.type === 'text') live.content += ev.text;
        else if (ev.type === 'reasoning') live.reasoning = (live.reasoning ?? '') + ev.text;
        else if (ev.type === 'usage') usage = { ...usage, ...ev.usage };
        else if (ev.type === 'done') finish = ev.finishReason;
        if ((ev.type === 'text' || ev.type === 'reasoning') && firstTokenMs === undefined) firstTokenMs = performance.now() - startedAt;
        if (ev.type === 'text' || ev.type === 'reasoning') {
          this.emit({ type: 'message', message: { ...live } });
          await persist();
        }
      }
      Object.assign(live, { status: 'complete', finishReason: finish, ...(usage && { usage }) });
      await this.db.messages.update(live.id, {
        content: live.content,
        ...(live.reasoning && { reasoning: live.reasoning }),
        status: 'complete',
        finishReason: finish,
        ...(usage && { usage }),
      });
      // A real answer proves the model is usable with this key.
      await this.db.models.setAvailability(target.provider.id, target.modelId, 'verified');
    } catch (err) {
      let error = normalizeUnknownError(err);
      if (timedOut) error = new ProviderError({ kind: 'timeout', message: `Pas de réponse complète après ${Math.round((timeoutMs ?? 0) / 1000)} s.` });
      const cancelled = error.kind === 'cancelled';
      errorKind = error.kind;
      live.status = cancelled ? 'cancelled' : 'error';
      if (!cancelled) live.error = { kind: error.kind, message: error.message };
      live.finishReason = cancelled ? 'cancelled' : 'error';
      await this.db.messages.update(live.id, {
        content: live.content,
        ...(live.reasoning && { reasoning: live.reasoning }),
        status: live.status,
        finishReason: live.finishReason,
        ...(!cancelled && { error: live.error }),
      });
      if (ERRORS_MEANING_NO_ACCESS.has(error.kind)) {
        await this.db.models.setAvailability(target.provider.id, target.modelId, 'unavailable');
      }
    } finally {
      if (timer) clearTimeout(timer);
      this.controllers.delete(placeholder.id);
    }
    // Local usage journal: measured latency, token counts only when the provider reported them.
    await this.db.usage
      .record({
        providerId: target.provider.id,
        providerName: target.provider.name,
        modelId: target.modelId,
        kind,
        status: live.status === 'complete' ? 'success' : live.status === 'cancelled' ? 'cancelled' : 'error',
        latencyMs: performance.now() - startedAt,
        ...(firstTokenMs !== undefined && { firstTokenMs }),
        ...(errorKind && { errorKind }),
        ...(usage?.inputTokens !== undefined && { inputTokens: usage.inputTokens }),
        ...(usage?.outputTokens !== undefined && { outputTokens: usage.outputTokens }),
      })
      .catch(() => undefined);
    live.updatedAt = new Date().toISOString();
    this.emit({ type: 'message', message: { ...live } });
    return live;
  }
}
