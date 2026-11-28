import { beforeEach, describe, expect, it } from 'vitest';
import { NodeSqliteExecutor } from './node-executor';
import { DEFAULT_WORKSPACE_ID, MIGRATIONS, migrate, openDatabase, type Database } from './index';

let exec: NodeSqliteExecutor;
let db: Database;
beforeEach(async () => {
  exec = new NodeSqliteExecutor();
  db = await openDatabase(exec);
});

describe('migration v3', () => {
  it('upgrades a v2 database and keeps its projects', async () => {
    const fresh = new NodeSqliteExecutor();
    await migrate(fresh, MIGRATIONS.slice(0, 2));
    await fresh.execute("INSERT INTO projects (id, workspace_id, name, created_at, updated_at) VALUES ('p1', 'ws_default', 'Ancien', 'a', 'a')");
    expect(await migrate(fresh)).toEqual([3]);
    const v3 = await openDatabase(fresh);
    expect((await v3.projects.list(DEFAULT_WORKSPACE_ID))[0]).toMatchObject({ id: 'p1', name: 'Ancien' });
  });
});

describe('projects v3 fields and notes', () => {
  it('stores workspace and default model, notes cascade', async () => {
    const id = await db.projects.create(DEFAULT_WORKSPACE_ID, { name: 'CookCode' });
    await db.projects.update(id, { workspaceRef: 'wsp_1', defaultModelId: 'gpt-x' });
    expect(await db.projects.get(id)).toMatchObject({ workspaceRef: 'wsp_1', defaultModelId: 'gpt-x' });
    await db.projects.update(id, { workspaceRef: null });
    expect((await db.projects.get(id))!.workspaceRef).toBeUndefined();
    await db.notes.add(id, '  Penser à la CI  ');
    await expect(db.notes.add(id, '   ')).rejects.toThrow();
    expect((await db.notes.list(id)).map(n => n.content)).toEqual(['Penser à la CI']);
    await db.projects.delete(id);
    expect(await exec.select('SELECT * FROM project_notes')).toHaveLength(0);
  });
});

describe('agent tasks', () => {
  it('tracks status, journal and final timestamps', async () => {
    const t = await db.agentTasks.create({ workspaceRef: 'wsp_1', providerName: 'OpenAI', modelId: 'gpt-x', title: 'Corriger', prompt: 'Corrige le bug' });
    expect(t.status).toBe('queued');
    await db.agentTasks.setStatus(t.id, 'running');
    await db.agentTasks.appendEvent(t.id, 'plan', { steps: ['a'] });
    await db.agentTasks.appendEvent(t.id, 'proposal_result', { decision: 'applied' });
    await db.agentTasks.setStatus(t.id, 'completed', { summary: 'Fait' });
    const done = await db.agentTasks.get(t.id);
    expect(done).toMatchObject({ status: 'completed', summary: 'Fait' });
    expect(done!.finishedAt).toBeDefined();
    expect((await db.agentTasks.events(t.id)).map(e => [e.kind, e.payload])).toEqual([['plan', { steps: ['a'] }], ['proposal_result', { decision: 'applied' }]]);
    await expect(exec.execute("UPDATE agent_tasks SET status = 'bogus'")).rejects.toThrow();
  });

  it('marks tasks interrupted by a restart as failed', async () => {
    const t = await db.agentTasks.create({ workspaceRef: 'w', providerName: 'P', modelId: 'm', title: 't', prompt: 'p' });
    await db.agentTasks.setStatus(t.id, 'waiting_approval');
    expect(await db.agentTasks.recoverInterrupted()).toBe(1);
    expect(await db.agentTasks.get(t.id)).toMatchObject({ status: 'failed', error: expect.stringContaining('interrompue') });
  });
});
