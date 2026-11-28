import { createId } from '@cookcode/shared';
import type { SqlExecutor } from '../executor';
import { DatabaseError } from '../executor';
import { optStr, parseJson, toJson } from '../json';

export type AgentTaskStatus = 'queued' | 'planning' | 'running' | 'waiting_approval' | 'completed' | 'failed' | 'cancelled';

export interface AgentTaskRecord {
  id: string;
  projectId?: string;
  workspaceRef: string;
  providerId?: string;
  providerName: string;
  modelId: string;
  title: string;
  prompt: string;
  status: AgentTaskStatus;
  summary?: string;
  error?: string;
  createdAt: string;
  updatedAt: string;
  finishedAt?: string;
}

export interface AgentEventRecord {
  id: number;
  taskId: string;
  kind: string;
  payload: unknown;
  createdAt: string;
}

const FINAL = new Set<AgentTaskStatus>(['completed', 'failed', 'cancelled']);

type Row = Record<string, unknown>;

const fromRow = (r: Row): AgentTaskRecord => {
  const projectId = optStr(r.project_id);
  const providerId = optStr(r.provider_id);
  const summary = optStr(r.summary);
  const error = optStr(r.error);
  const finishedAt = optStr(r.finished_at);
  return {
    id: String(r.id),
    workspaceRef: String(r.workspace_ref),
    providerName: String(r.provider_name),
    modelId: String(r.model_id),
    title: String(r.title),
    prompt: String(r.prompt),
    status: r.status as AgentTaskStatus,
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
    ...(projectId && { projectId }),
    ...(providerId && { providerId }),
    ...(summary && { summary }),
    ...(error && { error }),
    ...(finishedAt && { finishedAt }),
  };
};

export class AgentTaskRepository {
  constructor(private readonly db: SqlExecutor) {}

  async create(input: Omit<AgentTaskRecord, 'id' | 'status' | 'createdAt' | 'updatedAt' | 'summary' | 'error' | 'finishedAt'>): Promise<AgentTaskRecord> {
    if (!input.prompt.trim()) throw new DatabaseError('La description de la tâche est vide.');
    const now = new Date().toISOString();
    const id = createId('tsk');
    await this.db.execute(
      `INSERT INTO agent_tasks (id, project_id, workspace_ref, provider_id, provider_name, model_id, title, prompt, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'queued', ?, ?)`,
      [id, input.projectId ?? null, input.workspaceRef, input.providerId ?? null, input.providerName, input.modelId, input.title, input.prompt, now, now],
    );
    return (await this.get(id))!;
  }

  async get(id: string): Promise<AgentTaskRecord | undefined> {
    const [row] = await this.db.select<Row>('SELECT * FROM agent_tasks WHERE id = ?', [id]);
    return row ? fromRow(row) : undefined;
  }

  async list(opts: { workspaceRef?: string; projectId?: string; limit?: number } = {}): Promise<AgentTaskRecord[]> {
    const where: string[] = [];
    const params: Array<string | number> = [];
    if (opts.workspaceRef) {
      where.push('workspace_ref = ?');
      params.push(opts.workspaceRef);
    }
    if (opts.projectId) {
      where.push('project_id = ?');
      params.push(opts.projectId);
    }
    const rows = await this.db.select<Row>(
      `SELECT * FROM agent_tasks ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY created_at DESC LIMIT ?`,
      [...params, opts.limit ?? 50],
    );
    return rows.map(fromRow);
  }

  async setStatus(id: string, status: AgentTaskStatus, extra: { summary?: string; error?: string } = {}): Promise<void> {
    const now = new Date().toISOString();
    await this.db.execute(
      `UPDATE agent_tasks SET status = ?, summary = COALESCE(?, summary), error = COALESCE(?, error), updated_at = ?,
         finished_at = CASE WHEN ? THEN ? ELSE finished_at END WHERE id = ?`,
      [status, extra.summary ?? null, extra.error ?? null, now, FINAL.has(status) ? 1 : 0, now, id],
    );
  }

  async appendEvent(taskId: string, kind: string, payload: unknown): Promise<void> {
    await this.db.execute('INSERT INTO agent_events (task_id, kind, payload, created_at) VALUES (?, ?, ?, ?)', [
      taskId, kind, toJson(payload), new Date().toISOString(),
    ]);
  }

  async events(taskId: string): Promise<AgentEventRecord[]> {
    const rows = await this.db.select<Row>('SELECT * FROM agent_events WHERE task_id = ? ORDER BY id', [taskId]);
    return rows.map(r => ({ id: Number(r.id), taskId: String(r.task_id), kind: String(r.kind), payload: parseJson(r.payload, null), createdAt: String(r.created_at) }));
  }

  /** Tasks left running when the app closed cannot resume: mark them interrupted. */
  async recoverInterrupted(): Promise<number> {
    const now = new Date().toISOString();
    const res = await this.db.execute(
      `UPDATE agent_tasks SET status = 'failed', error = 'Tâche interrompue : l’application a été fermée.', updated_at = ?, finished_at = ?
       WHERE status IN ('queued', 'planning', 'running', 'waiting_approval')`,
      [now, now],
    );
    return res.rowsAffected;
  }

  async delete(id: string): Promise<void> {
    await this.db.execute('DELETE FROM agent_tasks WHERE id = ?', [id]);
  }
}

export interface ProjectNote {
  id: string;
  projectId: string;
  content: string;
  createdAt: string;
  updatedAt: string;
}

export class ProjectNoteRepository {
  constructor(private readonly db: SqlExecutor) {}

  async list(projectId: string): Promise<ProjectNote[]> {
    const rows = await this.db.select<Row>('SELECT * FROM project_notes WHERE project_id = ? ORDER BY updated_at DESC', [projectId]);
    return rows.map(r => ({ id: String(r.id), projectId: String(r.project_id), content: String(r.content), createdAt: String(r.created_at), updatedAt: String(r.updated_at) }));
  }

  async add(projectId: string, content: string): Promise<void> {
    if (!content.trim()) throw new DatabaseError('La note est vide.');
    const now = new Date().toISOString();
    await this.db.execute('INSERT INTO project_notes (id, project_id, content, created_at, updated_at) VALUES (?, ?, ?, ?, ?)', [
      createId('note'), projectId, content.trim(), now, now,
    ]);
  }

  async delete(id: string): Promise<void> {
    await this.db.execute('DELETE FROM project_notes WHERE id = ?', [id]);
  }
}
