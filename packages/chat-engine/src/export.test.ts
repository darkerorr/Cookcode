import { describe, expect, it } from 'vitest';
import type { Conversation, StoredMessage } from '@cookcode/database';
import { exportConversation, exportFileName } from './export';

const conv: Conversation = { id: 'c1', workspaceId: 'ws_default', title: 'Révision : API « v2 »', mode: 'chat', systemPrompt: 'Sois bref ```', params: { temperature: 0.2 }, pinned: false, createdAt: '2026-11-01T10:00:00Z', updatedAt: '2026-11-01T10:05:00Z' };
const msg = (over: Partial<StoredMessage>): StoredMessage => ({ id: 'm', conversationId: 'c1', seq: 1, role: 'user', content: '', status: 'complete', createdAt: '2026-11-01T10:00:00Z', updatedAt: '2026-11-01T10:00:00Z', ...over });
const messages = [
  msg({ role: 'user', content: 'Bonjour' }),
  msg({ seq: 2, role: 'assistant', content: 'Salut', providerId: 'p1', providerName: 'OpenRouter', modelId: 'openai/gpt-5', usage: { inputTokens: 3, outputTokens: 2 } }),
  msg({ seq: 3, role: 'assistant', content: '', status: 'error', error: { kind: 'auth', message: 'Clé refusée' }, providerName: 'X', modelId: 'm' }),
];

describe('exportConversation', () => {
  it('writes readable markdown with status notes', () => {
    const md = exportConversation(conv, messages, 'markdown', new Date('2026-11-02T00:00:00Z'));
    expect(md).toContain('# Révision : API « v2 »');
    expect(md).toContain('## Vous\n\nBonjour');
    expect(md).toContain('## openai/gpt-5 (OpenRouter)\n\nSalut');
    expect(md).toContain('> Réponse en erreur : Clé refusée');
    // the system prompt contains ``` so the fence must be longer
    expect(md).toContain('````\nSois bref ```\n````');
  });

  it('writes JSON without internal ids', () => {
    const json = JSON.parse(exportConversation(conv, messages, 'json'));
    expect(json.format).toBe('cookcode.conversation');
    expect(json.messages).toHaveLength(3);
    expect(json.messages[1]).toMatchObject({ role: 'assistant', model: 'openai/gpt-5', provider: 'OpenRouter', usage: { inputTokens: 3 } });
    const text = JSON.stringify(json);
    expect(text).not.toContain('p1');
    expect(text).not.toContain('ws_default');
  });

  it('derives a safe file name', () => {
    expect(exportFileName(conv, 'markdown')).toBe('Revision-API-v2.md');
    expect(exportFileName({ title: '../../' }, 'json')).toBe('conversation.json');
  });
});
