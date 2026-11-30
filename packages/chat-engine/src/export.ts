import type { Conversation, StoredMessage } from '@cookcode/database';

export type ExportFormat = 'markdown' | 'json';

const STATUS_NOTE: Partial<Record<StoredMessage['status'], string>> = {
  error: 'Réponse en erreur',
  cancelled: 'Génération arrêtée',
  streaming: 'Réponse incomplète',
};

/** Safe file name from a conversation title. */
export function exportFileName(conversation: Pick<Conversation, 'title'>, format: ExportFormat): string {
  const base = conversation.title.normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-').slice(0, 60) || 'conversation';
  return `${base}.${format === 'markdown' ? 'md' : 'json'}`;
}

/** Longest run of backticks in a text, so a fence can always wrap it. */
function fenceFor(text: string): string {
  const longest = Math.max(2, ...(text.match(/`+/g) ?? []).map(r => r.length));
  return '`'.repeat(longest + 1);
}

/**
 * Serialises a conversation for export. Contains only what is stored locally:
 * no API key, no binding, no provider URL.
 */
export function exportConversation(conversation: Conversation, messages: StoredMessage[], format: ExportFormat, now = new Date()): string {
  if (format === 'json') {
    return JSON.stringify(
      {
        format: 'cookcode.conversation',
        version: 1,
        exportedAt: now.toISOString(),
        conversation: {
          title: conversation.title,
          mode: conversation.mode,
          createdAt: conversation.createdAt,
          updatedAt: conversation.updatedAt,
          ...(conversation.systemPrompt && { systemPrompt: conversation.systemPrompt }),
          params: conversation.params,
        },
        messages: messages.map(m => ({
          role: m.role,
          content: m.content,
          ...(m.reasoning && { reasoning: m.reasoning }),
          ...(m.providerName && { provider: m.providerName }),
          ...(m.modelId && { model: m.modelId }),
          status: m.status,
          ...(m.error && { error: m.error }),
          ...(m.usage && { usage: m.usage }),
          ...(m.finishReason && { finishReason: m.finishReason }),
          createdAt: m.createdAt,
        })),
      },
      null,
      2,
    );
  }
  const out: string[] = [`# ${conversation.title}`, '', `_Exporté de CookCode le ${now.toLocaleString('fr-FR')}._`, ''];
  if (conversation.systemPrompt) {
    const f = fenceFor(conversation.systemPrompt);
    out.push('## Instructions système', '', f, conversation.systemPrompt, f, '');
  }
  for (const m of messages) {
    if (m.role === 'system') continue;
    const who = m.role === 'user' ? 'Vous' : [m.modelId ?? 'Assistant', m.providerName && `(${m.providerName})`].filter(Boolean).join(' ');
    out.push(`## ${who}`, '');
    if (m.content) out.push(m.content, '');
    const note = STATUS_NOTE[m.status];
    if (note) out.push(`> ${note}${m.error ? ` : ${m.error.message}` : ''}`, '');
  }
  return `${out.join('\n').trimEnd()}\n`;
}
