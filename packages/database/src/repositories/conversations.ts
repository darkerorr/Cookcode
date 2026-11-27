import { createId, type ChatRole, type FinishReason, type GenerationParams, type TokenUsage } from '@cookcode/shared';
import type { SqlExecutor } from '../executor';
import { bool, optStr, parseJson, toJson } from '../json';

export interface Conversation {
  id: string;
  workspaceId: string;
  projectId?: string;
  title: string;
  mode: 'chat' | 'compare';
  systemPrompt?: string;
  defaultProviderId?: string;
  defaultModelId?: string;
  params: GenerationParams;
  pinned: boolean;
  createdAt: string;
  updatedAt: string;
}

export type MessageStatus = 'complete' | 'streaming' | 'error' | 'cancelled';

export interface StoredMessage {
  id: string;
  conversationId: string;
  seq: number;
  role: ChatRole;
  content: string;
  reasoning?: string;
  providerId?: string;
  providerName?: string;
  modelId?: string;
  status: MessageStatus;
  error?: { kind: string; message: string };
  usage?: TokenUsage;
  finishReason?: FinishReason;
  compareGroup?: string;
  createdAt: string;
  updatedAt: string;
}

type Row = Record<string, unknown>;

function convFromRow(r: Row): Conversation {
  const systemPrompt = optStr(r.system_prompt);
  const defaultProviderId = optStr(r.default_provider_id);
  const defaultModelId = optStr(r.default_model_id);
  const projectId = optStr(r.project_id);
  return {
    id: String(r.id),
    workspaceId: String(r.workspace_id ?? 'ws_default'),
    ...(projectId && { projectId }),
    title: String(r.title),
    mode: r.mode === 'compare' ? 'compare' : 'chat',
    params: parseJson(r.params, {}),
    pinned: bool(r.pinned),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
    ...(systemPrompt && { systemPrompt }),
    ...(defaultProviderId && { defaultProviderId }),
    ...(defaultModelId && { defaultModelId }),
  };
}

function msgFromRow(r: Row): StoredMessage {
  const opt = (k: string) => optStr(r[k]);
  const error = parseJson<StoredMessage['error'] | null>(r.error, null);
  const usage = parseJson<TokenUsage | null>(r.usage, null);
  const reasoning = opt('reasoning');
  const providerId = opt('provider_id');
  const providerName = opt('provider_name');
  const modelId = opt('model_id');
  const finishReason = opt('finish_reason') as FinishReason | undefined;
  const compareGroup = opt('compare_group');
  return {
    id: String(r.id),
    conversationId: String(r.conversation_id),
    seq: Number(r.seq),
    role: r.role as ChatRole,
    content: String(r.content ?? ''),
    status: r.status as MessageStatus,
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
    ...(reasoning && { reasoning }),
    ...(providerId && { providerId }),
    ...(providerName && { providerName }),
    ...(modelId && { modelId }),
    ...(error && { error }),
    ...(usage && { usage }),
    ...(finishReason && { finishReason }),
    ...(compareGroup && { compareGroup }),
  };
}

export class ConversationRepository {
  constructor(private readonly db: SqlExecutor) {}

  /** Conversations of one workspace, optionally filtered by title/content search and project. */
  async list(search?: string, opts: { workspaceId?: string; projectId?: string } = {}): Promise<Conversation[]> {
    const q = search?.trim();
    const where = ['workspace_id = ?'];
    const params: string[] = [opts.workspaceId ?? 'ws_default'];
    if (opts.projectId) {
      where.push('project_id = ?');
      params.push(opts.projectId);
    }
    if (q) {
      where.push(`(title LIKE ? ESCAPE '\\' OR id IN (SELECT conversation_id FROM messages WHERE content LIKE ? ESCAPE '\\'))`);
      params.push(likePattern(q), likePattern(q));
    }
    const rows = await this.db.select<Row>(`SELECT * FROM conversations WHERE ${where.join(' AND ')} ORDER BY pinned DESC, updated_at DESC`, params);
    return rows.map(convFromRow);
  }

  async get(id: string): Promise<Conversation | undefined> {
    const [row] = await this.db.select<Row>('SELECT * FROM conversations WHERE id = ?', [id]);
    return row ? convFromRow(row) : undefined;
  }

  async create(input: Partial<Omit<Conversation, 'id' | 'createdAt' | 'updatedAt'>> = {}): Promise<Conversation> {
    const now = new Date().toISOString();
    const conv: Conversation = {
      id: createId('cnv'),
      workspaceId: input.workspaceId ?? 'ws_default',
      ...(input.projectId && { projectId: input.projectId }),
      title: input.title?.trim() || 'Nouvelle conversation',
      mode: input.mode ?? 'chat',
      params: input.params ?? {},
      pinned: input.pinned ?? false,
      createdAt: now,
      updatedAt: now,
      ...(input.systemPrompt && { systemPrompt: input.systemPrompt }),
      ...(input.defaultProviderId && { defaultProviderId: input.defaultProviderId }),
      ...(input.defaultModelId && { defaultModelId: input.defaultModelId }),
    };
    await this.db.execute(
      `INSERT INTO conversations (id, workspace_id, project_id, title, mode, system_prompt, default_provider_id, default_model_id, params, pinned, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [conv.id, conv.workspaceId, conv.projectId ?? null, conv.title, conv.mode, conv.systemPrompt ?? null, conv.defaultProviderId ?? null, conv.defaultModelId ?? null,
        toJson(conv.params), conv.pinned ? 1 : 0, now, now],
    );
    return conv;
  }

  async update(id: string, patch: Partial<Pick<Conversation, 'title' | 'systemPrompt' | 'defaultProviderId' | 'defaultModelId' | 'params' | 'pinned' | 'projectId'>>): Promise<void> {
    const sets: string[] = [];
    const params: Array<string | number | null> = [];
    const add = (col: string, value: string | number | null) => {
      sets.push(`${col} = ?`);
      params.push(value);
    };
    if (patch.title !== undefined) add('title', patch.title.trim() || 'Sans titre');
    if (patch.systemPrompt !== undefined) add('system_prompt', patch.systemPrompt || null);
    if (patch.defaultProviderId !== undefined) add('default_provider_id', patch.defaultProviderId || null);
    if (patch.defaultModelId !== undefined) add('default_model_id', patch.defaultModelId || null);
    if (patch.params !== undefined) add('params', toJson(patch.params));
    if (patch.pinned !== undefined) add('pinned', patch.pinned ? 1 : 0);
    if (patch.projectId !== undefined) add('project_id', patch.projectId || null);
    add('updated_at', new Date().toISOString());
    await this.db.execute(`UPDATE conversations SET ${sets.join(', ')} WHERE id = ?`, [...params, id]);
  }

  async touch(id: string): Promise<void> {
    await this.db.execute('UPDATE conversations SET updated_at = ? WHERE id = ?', [new Date().toISOString(), id]);
  }

  async delete(id: string): Promise<void> {
    await this.db.execute('DELETE FROM conversations WHERE id = ?', [id]);
  }
}

function likePattern(q: string): string {
  return `%${q.replace(/[\\%_]/g, c => `\\${c}`)}%`;
}

export class MessageRepository {
  constructor(private readonly db: SqlExecutor) {}

  async list(conversationId: string): Promise<StoredMessage[]> {
    const rows = await this.db.select<Row>('SELECT * FROM messages WHERE conversation_id = ? ORDER BY seq', [conversationId]);
    return rows.map(msgFromRow);
  }

  async append(
    msg: Omit<StoredMessage, 'id' | 'seq' | 'createdAt' | 'updatedAt' | 'status'> & { status?: MessageStatus },
  ): Promise<StoredMessage> {
    const now = new Date().toISOString();
    const id = createId('msg');
    // seq is computed inside the INSERT so concurrent appends cannot collide silently (UNIQUE constraint).
    await this.db.batch([
      {
        sql: `INSERT INTO messages (id, conversation_id, seq, role, content, reasoning, provider_id, provider_name, model_id, status,
                error, usage, finish_reason, compare_group, created_at, updated_at)
              VALUES (?, ?, (SELECT COALESCE(MAX(seq), 0) + 1 FROM messages WHERE conversation_id = ?), ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        params: [
          id, msg.conversationId, msg.conversationId, msg.role, msg.content, msg.reasoning ?? null, msg.providerId ?? null,
          msg.providerName ?? null, msg.modelId ?? null, msg.status ?? 'complete', msg.error ? toJson(msg.error) : null,
          msg.usage ? toJson(msg.usage) : null, msg.finishReason ?? null, msg.compareGroup ?? null, now, now,
        ],
      },
      { sql: 'UPDATE conversations SET updated_at = ? WHERE id = ?', params: [now, msg.conversationId] },
    ]);
    const [row] = await this.db.select<Row>('SELECT * FROM messages WHERE id = ?', [id]);
    return msgFromRow(row!);
  }

  async update(
    id: string,
    patch: Partial<Pick<StoredMessage, 'content' | 'reasoning' | 'status' | 'error' | 'usage' | 'finishReason'>>,
  ): Promise<void> {
    const sets: string[] = [];
    const params: Array<string | number | null> = [];
    const add = (col: string, value: string | number | null) => {
      sets.push(`${col} = ?`);
      params.push(value);
    };
    if (patch.content !== undefined) add('content', patch.content);
    if (patch.reasoning !== undefined) add('reasoning', patch.reasoning || null);
    if (patch.status !== undefined) add('status', patch.status);
    if (patch.error !== undefined) add('error', patch.error ? toJson(patch.error) : null);
    if (patch.usage !== undefined) add('usage', patch.usage ? toJson(patch.usage) : null);
    if (patch.finishReason !== undefined) add('finish_reason', patch.finishReason);
    add('updated_at', new Date().toISOString());
    await this.db.execute(`UPDATE messages SET ${sets.join(', ')} WHERE id = ?`, [...params, id]);
  }

  /** Deletes a message and everything after it (used by "regenerate" and "edit & resend"). */
  async truncateFrom(conversationId: string, seq: number): Promise<void> {
    await this.db.execute('DELETE FROM messages WHERE conversation_id = ? AND seq >= ?', [conversationId, seq]);
  }

  async delete(id: string): Promise<void> {
    await this.db.execute('DELETE FROM messages WHERE id = ?', [id]);
  }

  /** Messages left in 'streaming' after a crash are marked as interrupted on startup. */
  async recoverInterrupted(): Promise<number> {
    const res = await this.db.execute(
      `UPDATE messages SET status = 'error', error = '{"kind":"cancelled","message":"Génération interrompue (fermeture de l''application)."}'
       WHERE status = 'streaming'`,
    );
    return res.rowsAffected;
  }
}
