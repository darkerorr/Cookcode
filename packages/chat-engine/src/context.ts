import type { ChatMessage } from '@cookcode/shared';

/**
 * Rough token estimate (≈ 4 characters per token for Latin text, more
 * conservative for CJK). Used only to keep long conversations under a
 * model's context window — never shown as an exact count.
 */
export function estimateTokens(text: string): number {
  let cjk = 0;
  for (const ch of text) if (/[぀-ヿ㐀-鿿가-힯]/.test(ch)) cjk++;
  return Math.ceil((text.length - cjk) / 4 + cjk * 1.1) + 4;
}

export interface ContextOptions {
  systemPrompt?: string;
  /** Model context window in tokens, when known. */
  contextWindow?: number;
  /** Tokens kept free for the answer. */
  reserveForOutput?: number;
  /** Hard cap on history turns even when the window is unknown. */
  maxMessages?: number;
}

export interface BuiltContext {
  messages: ChatMessage[];
  /** Number of oldest history messages left out to fit. */
  dropped: number;
  estimatedTokens: number;
}

/**
 * Keeps the system prompt and the most recent turns that fit. The latest
 * message is always kept, even if it alone exceeds the budget (the provider
 * will then report a context-length error, which is the honest outcome).
 */
export function buildContext(history: ChatMessage[], opts: ContextOptions = {}): BuiltContext {
  const system: ChatMessage[] = opts.systemPrompt?.trim() ? [{ role: 'system', content: opts.systemPrompt.trim() }] : [];
  const turns = history.filter(m => m.role !== 'system' && m.content.trim() !== '');
  const limited = opts.maxMessages ? turns.slice(-opts.maxMessages) : turns;
  const budget = opts.contextWindow
    ? Math.max(256, opts.contextWindow - (opts.reserveForOutput ?? Math.min(4096, Math.floor(opts.contextWindow / 4))))
    : Infinity;
  let used = system.reduce((n, m) => n + estimateTokens(m.content), 0);
  const kept: ChatMessage[] = [];
  for (let i = limited.length - 1; i >= 0; i--) {
    const m = limited[i]!;
    const cost = estimateTokens(m.content);
    if (kept.length > 0 && used + cost > budget) break;
    kept.unshift(m);
    used += cost;
  }
  // Never start the window with an assistant turn: some APIs reject it.
  while (kept.length > 1 && kept[0]!.role === 'assistant') {
    used -= estimateTokens(kept.shift()!.content);
  }
  return { messages: [...system, ...kept], dropped: turns.length - kept.length, estimatedTokens: used };
}

/** Local title from the first user message — no extra API call, nothing leaves the machine. */
export function titleFromMessage(text: string, max = 48): string {
  const clean = text
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/[#>*_`~\[\]()!]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean) return 'Nouvelle conversation';
  if (clean.length <= max) return clean[0]!.toUpperCase() + clean.slice(1);
  const cut = clean.slice(0, max);
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > max * 0.5 ? cut.slice(0, lastSpace) : cut).replace(/[,.;:!?-]+$/, '')}…`.replace(/^./, c => c.toUpperCase());
}
