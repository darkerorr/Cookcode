import { createId } from '@cookcode/shared';
import type { SqlExecutor } from '../executor';
import { DatabaseError } from '../executor';
import { optStr } from '../json';

export const DEFAULT_WORKSPACE_ID = 'ws_default';

export interface Workspace {
  id: string;
  name: string;
  description?: string;
  color?: string;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export type ProjectStatus = 'active' | 'paused' | 'archived';

export interface Project {
  id: string;
  workspaceId: string;
  name: string;
  description?: string;
  color?: string;
  status: ProjectStatus;
  repositories: string[];
  /** Native workspace id of the project's local folder. */
  workspaceRef?: string;
  defaultProviderId?: string;
  defaultModelId?: string;
  createdAt: string;
  updatedAt: string;
}

type Row = Record<string, unknown>;

const wsFromRow = (r: Row): Workspace => {
  const description = optStr(r.description);
  const color = optStr(r.color);
  return {
    id: String(r.id),
    name: String(r.name),
    sortOrder: Number(r.sort_order ?? 0),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
    ...(description && { description }),
    ...(color && { color }),
  };
};

export class WorkspaceRepository {
  constructor(private readonly db: SqlExecutor) {}

  async list(): Promise<Workspace[]> {
    return (await this.db.select<Row>('SELECT * FROM workspaces ORDER BY sort_order, name COLLATE NOCASE')).map(wsFromRow);
  }

  async create(input: { name: string; description?: string; color?: string }): Promise<Workspace> {
    const name = input.name.trim();
    if (!name) throw new DatabaseError("Le nom de l'espace de travail est obligatoire.");
    const now = new Date().toISOString();
    const id = createId('ws');
    await this.db.execute(
      `INSERT INTO workspaces (id, name, description, color, sort_order, created_at, updated_at)
       VALUES (?, ?, ?, ?, (SELECT COALESCE(MAX(sort_order) + 1, 0) FROM workspaces), ?, ?)`,
      [id, name, input.description?.trim() || null, input.color ?? null, now, now],
    );
    const [row] = await this.db.select<Row>('SELECT * FROM workspaces WHERE id = ?', [id]);
    return wsFromRow(row!);
  }

  async rename(id: string, name: string): Promise<void> {
    if (!name.trim()) throw new DatabaseError("Le nom de l'espace de travail est obligatoire.");
    await this.db.execute('UPDATE workspaces SET name = ?, updated_at = ? WHERE id = ?', [name.trim(), new Date().toISOString(), id]);
  }

  /** Deletes a workspace and everything it owns. The default workspace is kept. */
  async delete(id: string): Promise<void> {
    if (id === DEFAULT_WORKSPACE_ID) throw new DatabaseError("L'espace de travail par défaut ne peut pas être supprimé.");
    await this.db.execute('DELETE FROM workspaces WHERE id = ?', [id]);
  }
}

export class ProjectRepository {
  constructor(private readonly db: SqlExecutor) {}

  async list(workspaceId: string): Promise<Project[]> {
    const rows = await this.db.select<Row>(
      `SELECT p.*, (SELECT json_group_array(repo_full_name) FROM project_repositories pr WHERE pr.project_id = p.id) AS repos
       FROM projects p WHERE workspace_id = ? ORDER BY status = 'archived', updated_at DESC`,
      [workspaceId],
    );
    return rows.map(r => {
      const description = optStr(r.description);
      const color = optStr(r.color);
      const workspaceRef = optStr(r.workspace_ref);
      const defaultProviderId = optStr(r.default_provider_id);
      const defaultModelId = optStr(r.default_model_id);
      let repositories: string[] = [];
      try {
        repositories = (JSON.parse(String(r.repos ?? '[]')) as unknown[]).filter((x): x is string => typeof x === 'string').sort();
      } catch {
        repositories = [];
      }
      return {
        id: String(r.id),
        workspaceId: String(r.workspace_id),
        name: String(r.name),
        status: r.status as ProjectStatus,
        repositories,
        createdAt: String(r.created_at),
        updatedAt: String(r.updated_at),
        ...(description && { description }),
        ...(color && { color }),
        ...(workspaceRef && { workspaceRef }),
        ...(defaultProviderId && { defaultProviderId }),
        ...(defaultModelId && { defaultModelId }),
      };
    });
  }

  async get(id: string): Promise<Project | undefined> {
    const [row] = await this.db.select<{ workspace_id: string }>('SELECT workspace_id FROM projects WHERE id = ?', [id]);
    if (!row) return undefined;
    return (await this.list(row.workspace_id)).find(p => p.id === id);
  }

  async create(workspaceId: string, input: { name: string; description?: string; color?: string }): Promise<string> {
    const name = input.name.trim();
    if (!name) throw new DatabaseError('Le nom du projet est obligatoire.');
    const now = new Date().toISOString();
    const id = createId('prj');
    await this.db.execute(
      'INSERT INTO projects (id, workspace_id, name, description, color, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [id, workspaceId, name, input.description?.trim() || null, input.color ?? null, now, now],
    );
    return id;
  }

  async update(
    id: string,
    patch: { name?: string; description?: string; status?: ProjectStatus; workspaceRef?: string | null; defaultProviderId?: string | null; defaultModelId?: string | null },
  ): Promise<void> {
    const sets: string[] = [];
    const params: Array<string | null> = [];
    if (patch.name !== undefined) {
      if (!patch.name.trim()) throw new DatabaseError('Le nom du projet est obligatoire.');
      sets.push('name = ?');
      params.push(patch.name.trim());
    }
    if (patch.description !== undefined) {
      sets.push('description = ?');
      params.push(patch.description.trim() || null);
    }
    if (patch.status !== undefined) {
      sets.push('status = ?');
      params.push(patch.status);
    }
    for (const [key, col] of [['workspaceRef', 'workspace_ref'], ['defaultProviderId', 'default_provider_id'], ['defaultModelId', 'default_model_id']] as const) {
      if (patch[key] !== undefined) {
        sets.push(`${col} = ?`);
        params.push(patch[key] || null);
      }
    }
    sets.push('updated_at = ?');
    params.push(new Date().toISOString());
    await this.db.execute(`UPDATE projects SET ${sets.join(', ')} WHERE id = ?`, [...params, id]);
  }

  async delete(id: string): Promise<void> {
    await this.db.execute('DELETE FROM projects WHERE id = ?', [id]);
  }

  async setRepository(projectId: string, fullName: string, linked: boolean): Promise<void> {
    if (!/^[\w.-]+\/[\w.-]+$/.test(fullName)) throw new DatabaseError(`Nom de dépôt invalide : ${fullName}`);
    if (linked) {
      await this.db.execute('INSERT OR IGNORE INTO project_repositories (project_id, repo_full_name, added_at) VALUES (?, ?, ?)', [
        projectId, fullName, new Date().toISOString(),
      ]);
    } else {
      await this.db.execute('DELETE FROM project_repositories WHERE project_id = ? AND repo_full_name = ?', [projectId, fullName]);
    }
  }
}
