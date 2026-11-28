import type { SqlExecutor } from './executor';
import { DatabaseError } from './executor';

export interface Migration {
  version: number;
  name: string;
  sql: string;
}

/**
 * Schema history. Never edit a released migration: add a new one.
 * API keys are NOT stored anywhere in this schema — providers only keep a
 * reference to their OS-keychain entry (`secret_ref`).
 */
export const MIGRATIONS: readonly Migration[] = [
  {
    version: 1,
    name: 'initial_schema',
    sql: /* sql */ `
CREATE TABLE providers (
  id            TEXT PRIMARY KEY,
  name          TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
  preset_id     TEXT,
  protocol      TEXT NOT NULL CHECK (protocol IN ('openai-compatible', 'anthropic', 'gemini')),
  base_url      TEXT NOT NULL CHECK (base_url LIKE 'http://%' OR base_url LIKE 'https://%'),
  auth_scheme   TEXT NOT NULL CHECK (auth_scheme IN ('bearer', 'x-api-key', 'x-goog-api-key', 'none')),
  extra_headers TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(extra_headers)),
  discovery     TEXT NOT NULL DEFAULT '{"mode":"auto"}' CHECK (json_valid(discovery)),
  identity      TEXT NOT NULL CHECK (json_valid(identity)),
  options       TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(options)),
  secret_ref    TEXT,
  enabled       INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
  sort_order    INTEGER NOT NULL DEFAULT 0,
  auto_sync     INTEGER NOT NULL DEFAULT 1 CHECK (auto_sync IN (0, 1)),
  created_at    TEXT NOT NULL,
  updated_at    TEXT NOT NULL
);

CREATE TABLE models (
  provider_id       TEXT NOT NULL REFERENCES providers (id) ON DELETE CASCADE,
  model_id          TEXT NOT NULL CHECK (length(model_id) > 0),
  display_name      TEXT NOT NULL,
  description       TEXT,
  owned_by          TEXT,
  context_window    INTEGER CHECK (context_window IS NULL OR context_window > 0),
  max_output_tokens INTEGER CHECK (max_output_tokens IS NULL OR max_output_tokens > 0),
  input_modalities  TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(input_modalities)),
  output_modalities TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(output_modalities)),
  capabilities      TEXT NOT NULL CHECK (json_valid(capabilities)),
  pricing           TEXT CHECK (pricing IS NULL OR json_valid(pricing)),
  availability      TEXT NOT NULL CHECK (availability IN ('verified', 'listed', 'restricted', 'unavailable')),
  source            TEXT NOT NULL CHECK (source IN ('provider-api', 'user')),
  released_at       TEXT,
  first_seen_at     TEXT NOT NULL,
  last_seen_at      TEXT NOT NULL,
  missing_since     TEXT,
  PRIMARY KEY (provider_id, model_id)
);
CREATE INDEX idx_models_name ON models (display_name COLLATE NOCASE);

CREATE TABLE model_metadata (
  provider_id TEXT NOT NULL REFERENCES providers (id) ON DELETE CASCADE,
  model_id    TEXT NOT NULL,
  alias       TEXT,
  notes       TEXT,
  identity    TEXT CHECK (identity IS NULL OR json_valid(identity)),
  updated_at  TEXT NOT NULL,
  PRIMARY KEY (provider_id, model_id)
);

CREATE TABLE favorites (
  provider_id TEXT NOT NULL REFERENCES providers (id) ON DELETE CASCADE,
  model_id    TEXT NOT NULL,
  created_at  TEXT NOT NULL,
  PRIMARY KEY (provider_id, model_id)
);

CREATE TABLE sync_history (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  provider_id   TEXT NOT NULL REFERENCES providers (id) ON DELETE CASCADE,
  trigger       TEXT NOT NULL CHECK (trigger IN ('setup', 'manual', 'auto')),
  status        TEXT NOT NULL CHECK (status IN ('success', 'failed')),
  started_at    TEXT NOT NULL,
  finished_at   TEXT NOT NULL,
  model_count   INTEGER NOT NULL DEFAULT 0,
  added_count   INTEGER NOT NULL DEFAULT 0,
  removed_count INTEGER NOT NULL DEFAULT 0,
  error_kind    TEXT,
  error_message TEXT
);
CREATE INDEX idx_sync_history_provider ON sync_history (provider_id, started_at DESC);

CREATE TABLE conversations (
  id                  TEXT PRIMARY KEY,
  title               TEXT NOT NULL,
  mode                TEXT NOT NULL DEFAULT 'chat' CHECK (mode IN ('chat', 'compare')),
  system_prompt       TEXT,
  default_provider_id TEXT REFERENCES providers (id) ON DELETE SET NULL,
  default_model_id    TEXT,
  params              TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(params)),
  pinned              INTEGER NOT NULL DEFAULT 0 CHECK (pinned IN (0, 1)),
  created_at          TEXT NOT NULL,
  updated_at          TEXT NOT NULL
);
CREATE INDEX idx_conversations_updated ON conversations (pinned DESC, updated_at DESC);

CREATE TABLE messages (
  id              TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL REFERENCES conversations (id) ON DELETE CASCADE,
  seq             INTEGER NOT NULL,
  role            TEXT NOT NULL CHECK (role IN ('system', 'user', 'assistant')),
  content         TEXT NOT NULL DEFAULT '',
  reasoning       TEXT,
  -- provider/model are snapshots: history stays readable if a provider is removed
  provider_id     TEXT,
  provider_name   TEXT,
  model_id        TEXT,
  status          TEXT NOT NULL DEFAULT 'complete' CHECK (status IN ('complete', 'streaming', 'error', 'cancelled')),
  error           TEXT CHECK (error IS NULL OR json_valid(error)),
  usage           TEXT CHECK (usage IS NULL OR json_valid(usage)),
  finish_reason   TEXT,
  compare_group   TEXT,
  created_at      TEXT NOT NULL,
  updated_at      TEXT NOT NULL,
  UNIQUE (conversation_id, seq)
);
CREATE INDEX idx_messages_compare ON messages (compare_group) WHERE compare_group IS NOT NULL;

CREATE TABLE attachments (
  id          TEXT PRIMARY KEY,
  message_id  TEXT NOT NULL REFERENCES messages (id) ON DELETE CASCADE,
  kind        TEXT NOT NULL CHECK (kind IN ('image', 'file', 'audio')),
  mime_type   TEXT NOT NULL,
  name        TEXT NOT NULL,
  size_bytes  INTEGER NOT NULL CHECK (size_bytes >= 0),
  local_path  TEXT NOT NULL,
  created_at  TEXT NOT NULL
);
CREATE INDEX idx_attachments_message ON attachments (message_id);

CREATE TABLE themes (
  id            TEXT PRIMARY KEY,
  name          TEXT NOT NULL,
  base_theme_id TEXT NOT NULL,
  overrides     TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(overrides)),
  created_at    TEXT NOT NULL,
  updated_at    TEXT NOT NULL
);

CREATE TABLE user_settings (
  key        TEXT PRIMARY KEY,
  value      TEXT NOT NULL CHECK (json_valid(value)),
  updated_at TEXT NOT NULL
);
`,
  },
  {
    version: 2,
    name: 'workspaces_github_activity',
    sql: /* sql */ `
CREATE TABLE workspaces (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 80),
  description TEXT,
  color       TEXT,
  sort_order  INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL
);
INSERT INTO workspaces (id, name, sort_order, created_at, updated_at)
VALUES ('ws_default', 'Personnel', 0, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));

CREATE TABLE projects (
  id           TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
  name         TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
  description  TEXT,
  color        TEXT,
  status       TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused', 'archived')),
  created_at   TEXT NOT NULL,
  updated_at   TEXT NOT NULL,
  UNIQUE (workspace_id, name)
);

CREATE TABLE project_repositories (
  project_id     TEXT NOT NULL REFERENCES projects (id) ON DELETE CASCADE,
  repo_full_name TEXT NOT NULL CHECK (repo_full_name LIKE '%_/_%'),
  added_at       TEXT NOT NULL,
  PRIMARY KEY (project_id, repo_full_name)
);

-- Existing conversations belong to the default workspace.
ALTER TABLE conversations ADD COLUMN workspace_id TEXT NOT NULL DEFAULT 'ws_default';
ALTER TABLE conversations ADD COLUMN project_id TEXT REFERENCES projects (id) ON DELETE SET NULL;
CREATE INDEX idx_conversations_workspace ON conversations (workspace_id, pinned DESC, updated_at DESC);
-- SQLite cannot add a foreign key to an existing table: deleting a workspace removes its conversations here.
CREATE TRIGGER trg_workspace_delete_conversations AFTER DELETE ON workspaces
BEGIN
  DELETE FROM conversations WHERE workspace_id = OLD.id;
END;

-- The token itself lives in the OS keychain; only a reference is stored.
CREATE TABLE github_accounts (
  id               TEXT PRIMARY KEY,
  github_user_id   INTEGER NOT NULL UNIQUE,
  login            TEXT NOT NULL,
  name             TEXT,
  avatar_url       TEXT,
  html_url         TEXT,
  api_base_url     TEXT NOT NULL DEFAULT 'https://api.github.com' CHECK (api_base_url LIKE 'https://%'),
  secret_ref       TEXT NOT NULL,
  token_kind       TEXT NOT NULL DEFAULT 'personal' CHECK (token_kind IN ('personal', 'fine-grained', 'oauth')),
  scopes           TEXT,
  connected_at     TEXT NOT NULL,
  last_verified_at TEXT NOT NULL
);

CREATE TABLE repository_favorites (
  account_id TEXT NOT NULL REFERENCES github_accounts (id) ON DELETE CASCADE,
  full_name  TEXT NOT NULL CHECK (full_name LIKE '%_/_%'),
  created_at TEXT NOT NULL,
  PRIMARY KEY (account_id, full_name)
);

CREATE TABLE activity_events (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  workspace_id TEXT REFERENCES workspaces (id) ON DELETE CASCADE,
  source       TEXT NOT NULL CHECK (source IN ('local', 'github', 'ai', 'provider')),
  kind         TEXT NOT NULL,
  title        TEXT NOT NULL,
  detail       TEXT,
  ref_type     TEXT,
  ref_id       TEXT,
  created_at   TEXT NOT NULL
);
CREATE INDEX idx_activity_created ON activity_events (created_at DESC);

-- One row per AI request. Tokens are only stored when the provider reported them.
CREATE TABLE usage_events (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  provider_id   TEXT,
  provider_name TEXT NOT NULL,
  model_id      TEXT NOT NULL,
  kind          TEXT NOT NULL CHECK (kind IN ('chat', 'compare')),
  status        TEXT NOT NULL CHECK (status IN ('success', 'error', 'cancelled')),
  error_kind    TEXT,
  latency_ms    INTEGER NOT NULL CHECK (latency_ms >= 0),
  first_token_ms INTEGER CHECK (first_token_ms IS NULL OR first_token_ms >= 0),
  input_tokens  INTEGER CHECK (input_tokens IS NULL OR input_tokens >= 0),
  output_tokens INTEGER CHECK (output_tokens IS NULL OR output_tokens >= 0),
  created_at    TEXT NOT NULL
);
CREATE INDEX idx_usage_created ON usage_events (created_at DESC);
CREATE INDEX idx_usage_provider ON usage_events (provider_id, created_at DESC);
`,
  },
  {
    version: 3,
    name: 'projects_workspaces_agent_tasks',
    sql: /* sql */ `
-- Projects gain a local folder (native workspace id, never a raw path) and defaults.
ALTER TABLE projects ADD COLUMN workspace_ref TEXT;
ALTER TABLE projects ADD COLUMN default_provider_id TEXT REFERENCES providers (id) ON DELETE SET NULL;
ALTER TABLE projects ADD COLUMN default_model_id TEXT;

CREATE TABLE project_notes (
  id         TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects (id) ON DELETE CASCADE,
  content    TEXT NOT NULL CHECK (length(content) > 0),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX idx_project_notes ON project_notes (project_id, updated_at DESC);

-- Coding-agent tasks. Provider and model are snapshots: history stays readable.
CREATE TABLE agent_tasks (
  id            TEXT PRIMARY KEY,
  project_id    TEXT REFERENCES projects (id) ON DELETE CASCADE,
  workspace_ref TEXT NOT NULL,
  provider_id   TEXT,
  provider_name TEXT NOT NULL,
  model_id      TEXT NOT NULL,
  title         TEXT NOT NULL,
  prompt        TEXT NOT NULL,
  status        TEXT NOT NULL CHECK (status IN ('queued', 'planning', 'running', 'waiting_approval', 'completed', 'failed', 'cancelled')),
  summary       TEXT,
  error         TEXT,
  created_at    TEXT NOT NULL,
  updated_at    TEXT NOT NULL,
  finished_at   TEXT
);
CREATE INDEX idx_agent_tasks_workspace ON agent_tasks (workspace_ref, created_at DESC);
CREATE INDEX idx_agent_tasks_project ON agent_tasks (project_id, created_at DESC);

-- Append-only journal of everything the agent did and every user decision.
CREATE TABLE agent_events (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  task_id    TEXT NOT NULL REFERENCES agent_tasks (id) ON DELETE CASCADE,
  kind       TEXT NOT NULL,
  payload    TEXT NOT NULL CHECK (json_valid(payload)),
  created_at TEXT NOT NULL
);
CREATE INDEX idx_agent_events_task ON agent_events (task_id, id);
`,
  },
];

export const SCHEMA_VERSION = MIGRATIONS[MIGRATIONS.length - 1]!.version;

const BOOTSTRAP = `CREATE TABLE IF NOT EXISTS schema_migrations (
  version    INTEGER PRIMARY KEY,
  name       TEXT NOT NULL,
  applied_at TEXT NOT NULL
);`;

/** One migration run at a time per database: concurrent callers wait, then re-read what is applied. */
const locks = new WeakMap<SqlExecutor, Promise<unknown>>();

/** Applies pending migrations, each one atomically with its bookkeeping row. Safe to call concurrently. */
export function migrate(db: SqlExecutor, migrations: readonly Migration[] = MIGRATIONS): Promise<number[]> {
  const previous = locks.get(db) ?? Promise.resolve();
  const run = previous.catch(() => undefined).then(() => migrateNow(db, migrations));
  locks.set(db, run);
  return run;
}

async function migrateNow(db: SqlExecutor, migrations: readonly Migration[]): Promise<number[]> {
  await db.script(BOOTSTRAP);
  const rows = await db.select<{ version: number }>('SELECT version FROM schema_migrations ORDER BY version');
  const applied = new Set(rows.map(r => Number(r.version)));
  const latestApplied = Math.max(0, ...applied);
  const latestKnown = Math.max(0, ...migrations.map(m => m.version));
  if (latestApplied > latestKnown) {
    throw new DatabaseError(
      `La base locale (schéma v${latestApplied}) provient d'une version plus récente de CookCode (schéma v${latestKnown}).`,
    );
  }
  const done: number[] = [];
  for (const m of [...migrations].sort((a, b) => a.version - b.version)) {
    if (applied.has(m.version)) continue;
    if (!Number.isInteger(m.version) || !/^[a-z0-9_]+$/.test(m.name)) throw new DatabaseError(`Migration invalide : ${m.name}`);
    const stamp = new Date().toISOString();
    await db.script(`${m.sql}\nINSERT INTO schema_migrations (version, name, applied_at) VALUES (${m.version}, '${m.name}', '${stamp}');`);
    done.push(m.version);
  }
  return done;
}
