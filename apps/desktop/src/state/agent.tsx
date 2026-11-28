import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react';
import { CodingAgent, type AgentEvent } from '@cookcode/code-agent';
import type { AgentTaskRecord } from '@cookcode/database';
import type { ProviderConfig } from '@cookcode/shared';
import { nativeTransport, getAppInfo } from '../lib/native';
import { nativeWorkspace } from '../lib/workspace';
import { useApp } from './store';

export interface LiveTask {
  record: AgentTaskRecord;
  events: AgentEvent[];
  agent?: CodingAgent;
}

interface AgentState {
  /** Tasks started in this session, with their live event stream. */
  live: Record<string, LiveTask>;
  start(input: { workspaceId: string; workspaceName: string; projectId?: string; provider: ProviderConfig; modelId: string; prompt: string }): Promise<string>;
  decide(taskId: string, requestId: string, approve: boolean, feedback?: string): void;
  answer(taskId: string, text: string): void;
  cancel(taskId: string): void;
}

const Ctx = createContext<AgentState | null>(null);

export function useAgents(): AgentState {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAgents outside AgentProvider');
  return v;
}

const titleOf = (prompt: string) => {
  const line = prompt.trim().split('\n')[0] ?? '';
  return line.length > 72 ? `${line.slice(0, 70)}…` : line || 'Tâche';
};

export function AgentProvider({ children }: { children: ReactNode }) {
  const { db, notify } = useApp();
  const [live, setLive] = useState<Record<string, LiveTask>>({});
  const osRef = useRef<string | null>(null);

  const update = useCallback((id: string, fn: (t: LiveTask) => LiveTask) => {
    setLive(prev => (prev[id] ? { ...prev, [id]: fn(prev[id]) } : prev));
  }, []);

  const start: AgentState['start'] = useCallback(
    async input => {
      osRef.current ??= await getAppInfo().then(i => i.platform).catch(() => 'unknown');
      const record = await db.agentTasks.create({
        workspaceRef: input.workspaceId,
        providerId: input.provider.id,
        providerName: input.provider.name,
        modelId: input.modelId,
        title: titleOf(input.prompt),
        prompt: input.prompt,
        ...(input.projectId && { projectId: input.projectId }),
      });
      // Journal writes are serialised so the stored order matches the live order.
      let journal = Promise.resolve();
      const agent = new CodingAgent({
        provider: input.provider,
        transport: nativeTransport,
        model: input.modelId,
        workspace: nativeWorkspace,
        workspaceId: input.workspaceId,
        projectName: input.workspaceName,
        task: input.prompt,
        os: osRef.current ?? 'unknown',
        onEvent: e => {
          update(record.id, t => ({ ...t, events: [...t.events, e], record: e.type === 'status' ? { ...t.record, status: e.status } : t.record }));
          if (e.type === 'command_output') return; // streamed output is summarised by command_result
          journal = journal
            .then(async () => {
              await db.agentTasks.appendEvent(record.id, e.type, e);
              if (e.type === 'status') await db.agentTasks.setStatus(record.id, e.status);
              if (e.type === 'done') await db.agentTasks.setStatus(record.id, 'completed', { summary: e.summary });
              if (e.type === 'error') await db.agentTasks.setStatus(record.id, 'failed', { error: e.message });
            })
            .catch(err => notify(`Journal de tâche non enregistré : ${err instanceof Error ? err.message : String(err)}`, 'error'));
        },
      });
      setLive(prev => ({ ...prev, [record.id]: { record, events: [], agent } }));
      void db.activity.record({ source: 'ai', kind: 'agent.started', title: `Tâche lancée : ${record.title}`, refType: 'agent_task', refId: record.id });
      void agent.run().then(status => {
        update(record.id, t => ({ ...t, record: { ...t.record, status } }));
        void db.activity.record({
          source: 'ai',
          kind: `agent.${status}`,
          title: `Tâche ${status === 'completed' ? 'terminée' : status === 'cancelled' ? 'annulée' : 'en échec'} : ${record.title}`,
          refType: 'agent_task',
          refId: record.id,
        });
      });
      return record.id;
    },
    [db, notify, update],
  );

  const decide: AgentState['decide'] = useCallback(
    (taskId, requestId, approve, feedback) => {
      const agent = live[taskId]?.agent;
      agent?.decide(requestId, approve ? { approve: true } : { approve: false, ...(feedback && { feedback }) });
    },
    [live],
  );

  const answer: AgentState['answer'] = useCallback((taskId, text) => live[taskId]?.agent?.answer(text), [live]);
  const cancel: AgentState['cancel'] = useCallback(taskId => live[taskId]?.agent?.cancel(), [live]);

  return <Ctx.Provider value={{ live, start, decide, answer, cancel }}>{children}</Ctx.Provider>;
}
