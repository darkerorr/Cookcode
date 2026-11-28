export * from './executor';
export * from './migrations';
export * from './json';
export * from './repositories/providers';
export * from './repositories/models';
export * from './repositories/misc';
export * from './repositories/conversations';
export * from './repositories/workspace';
export * from './repositories/github';
export * from './repositories/activity';
export * from './repositories/agent';

import type { SqlExecutor } from './executor';
import { migrate } from './migrations';
import { ProviderRepository } from './repositories/providers';
import { ModelRepository } from './repositories/models';
import { FavoriteRepository, SettingsRepository, SyncHistoryRepository, ThemeRepository } from './repositories/misc';
import { ConversationRepository, MessageRepository } from './repositories/conversations';
import { ProjectRepository, WorkspaceRepository } from './repositories/workspace';
import { GithubAccountRepository } from './repositories/github';
import { ActivityRepository, UsageRepository } from './repositories/activity';
import { AgentTaskRepository, ProjectNoteRepository } from './repositories/agent';

export interface Database {
  executor: SqlExecutor;
  providers: ProviderRepository;
  models: ModelRepository;
  favorites: FavoriteRepository;
  syncHistory: SyncHistoryRepository;
  conversations: ConversationRepository;
  messages: MessageRepository;
  settings: SettingsRepository;
  themes: ThemeRepository;
  workspaces: WorkspaceRepository;
  projects: ProjectRepository;
  github: GithubAccountRepository;
  activity: ActivityRepository;
  usage: UsageRepository;
  agentTasks: AgentTaskRepository;
  notes: ProjectNoteRepository;
}

/** Migrates the schema and returns the repository set. */
export async function openDatabase(executor: SqlExecutor): Promise<Database> {
  await migrate(executor);
  return {
    executor,
    providers: new ProviderRepository(executor),
    models: new ModelRepository(executor),
    favorites: new FavoriteRepository(executor),
    syncHistory: new SyncHistoryRepository(executor),
    conversations: new ConversationRepository(executor),
    messages: new MessageRepository(executor),
    settings: new SettingsRepository(executor),
    themes: new ThemeRepository(executor),
    workspaces: new WorkspaceRepository(executor),
    projects: new ProjectRepository(executor),
    github: new GithubAccountRepository(executor),
    activity: new ActivityRepository(executor),
    usage: new UsageRepository(executor),
    agentTasks: new AgentTaskRepository(executor),
    notes: new ProjectNoteRepository(executor),
  };
}
