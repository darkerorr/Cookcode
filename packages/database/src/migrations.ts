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
];

export const SCHEMA_VERSION = MIGRATIONS[MIGRATIONS.length - 1]!.version;

const BOOTSTRAP = `CREATE TABLE IF NOT EXISTS schema_migrations (
  version    INTEGER PRIMARY KEY,
  name       TEXT NOT NULL,
  applied_at TEXT NOT NULL
);`;

/** Applies pending migrations, each one atomically with its bookkeeping row. */
export async function migrate(db: SqlExecutor, migrations: readonly Migration[] = MIGRATIONS): Promise<number[]> {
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
