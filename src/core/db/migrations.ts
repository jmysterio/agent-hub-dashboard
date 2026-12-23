import type { SqlDb, Statement } from './sqldb';

export interface Migration {
  version: number;
  name: string;
  statements: string[];
}

/** Append only. A shipped migration is never edited. */
export const migrations: Migration[] = [
  {
    version: 1,
    name: 'app_meta',
    statements: [
      `CREATE TABLE app_meta (
         key        TEXT PRIMARY KEY,
         value      TEXT NOT NULL,
         updated_at TEXT NOT NULL
       )`,
    ],
  },
  {
    version: 2,
    name: 'core_tables',
    statements: [
      // Registry. id is the lower-cased "owner/name", so two repos can never collide.
      `CREATE TABLE repositories (
         id                 TEXT PRIMARY KEY,
         owner              TEXT NOT NULL,
         name               TEXT NOT NULL,
         full_name          TEXT NOT NULL,
         default_branch     TEXT,
         trunk              TEXT,
         html_url           TEXT NOT NULL,
         private            INTEGER NOT NULL DEFAULT 0,
         registered_at      TEXT NOT NULL,
         last_success_at    TEXT,
         agent_hub_role     TEXT NOT NULL DEFAULT 'none',
         agent_hub_version  TEXT,
         adoption_state     TEXT NOT NULL DEFAULT 'unknown',
         adoption_detail    TEXT
       )`,
      `CREATE UNIQUE INDEX repositories_full_name ON repositories(full_name COLLATE NOCASE)`,
      `CREATE TABLE stories (
         repo_id         TEXT NOT NULL REFERENCES repositories(id) ON DELETE CASCADE,
         id              TEXT NOT NULL,
         title           TEXT NOT NULL,
         epic            TEXT,
         file_path       TEXT NOT NULL,
         html_url        TEXT,
         branch          TEXT NOT NULL,
         row_status      TEXT,
         feature_location TEXT NOT NULL,
         status          TEXT,
         certainty       TEXT NOT NULL,
         explanation     TEXT NOT NULL,
         evidence_json   TEXT NOT NULL,
         missing_json    TEXT NOT NULL,
         flags_json      TEXT NOT NULL,
         linked_pr       INTEGER,
         merged_into     TEXT,
         candidate       TEXT,
         labels_json     TEXT NOT NULL,
         priority        TEXT NOT NULL,
         role_in_charge  TEXT,
         blocked         INTEGER NOT NULL DEFAULT 0,
         blocked_reason  TEXT,
         needs_approval  INTEGER NOT NULL DEFAULT 0,
         merge_after     TEXT,
         updated_at      TEXT,
         PRIMARY KEY (repo_id, id)
       )`,
      `CREATE INDEX stories_status ON stories(repo_id, status)`,
      `CREATE TABLE pull_requests (
         repo_id      TEXT NOT NULL REFERENCES repositories(id) ON DELETE CASCADE,
         number       INTEGER NOT NULL,
         title        TEXT NOT NULL,
         state        TEXT NOT NULL,
         draft        INTEGER NOT NULL,
         merged       INTEGER NOT NULL,
         author       TEXT,
         head_ref     TEXT NOT NULL,
         base_ref     TEXT NOT NULL,
         labels_json  TEXT NOT NULL,
         html_url     TEXT NOT NULL,
         created_at   TEXT NOT NULL,
         updated_at   TEXT NOT NULL,
         closed_at    TEXT,
         merged_at    TEXT,
         story_id     TEXT,
         kind         TEXT NOT NULL,
         review_state TEXT NOT NULL,
         ci_state     TEXT NOT NULL,
         qa_state     TEXT NOT NULL,
         retry_cap    INTEGER NOT NULL DEFAULT 0,
         files_json   TEXT,
         PRIMARY KEY (repo_id, number)
       )`,
      `CREATE INDEX pull_requests_state ON pull_requests(repo_id, state, updated_at)`,
      `CREATE TABLE issues (
         repo_id     TEXT NOT NULL REFERENCES repositories(id) ON DELETE CASCADE,
         number      INTEGER NOT NULL,
         title       TEXT NOT NULL,
         state       TEXT NOT NULL,
         author      TEXT,
         labels_json TEXT NOT NULL,
         html_url    TEXT NOT NULL,
         created_at  TEXT NOT NULL,
         updated_at  TEXT NOT NULL,
         PRIMARY KEY (repo_id, number)
       )`,
      `CREATE TABLE branches (
         repo_id            TEXT NOT NULL REFERENCES repositories(id) ON DELETE CASCADE,
         name               TEXT NOT NULL,
         sha                TEXT,
         kind               TEXT NOT NULL,
         ahead_by           INTEGER,
         changed_files_json TEXT,
         PRIMARY KEY (repo_id, name)
       )`,
      `CREATE TABLE workflow_runs (
         repo_id     TEXT NOT NULL REFERENCES repositories(id) ON DELETE CASCADE,
         id          INTEGER NOT NULL,
         name        TEXT NOT NULL,
         head_branch TEXT,
         head_sha    TEXT,
         event       TEXT,
         status      TEXT NOT NULL,
         conclusion  TEXT,
         html_url    TEXT NOT NULL,
         created_at  TEXT NOT NULL,
         updated_at  TEXT NOT NULL,
         PRIMARY KEY (repo_id, id)
       )`,
      `CREATE TABLE release_info (
         repo_id     TEXT NOT NULL REFERENCES repositories(id) ON DELETE CASCADE,
         name        TEXT NOT NULL,
         kind        TEXT NOT NULL,
         sha         TEXT,
         observed_at TEXT NOT NULL,
         PRIMARY KEY (repo_id, kind, name)
       )`,
      `CREATE TABLE agent_definitions (
         repo_id       TEXT NOT NULL REFERENCES repositories(id) ON DELETE CASCADE,
         file_name     TEXT NOT NULL,
         name          TEXT,
         role          TEXT,
         model         TEXT,
         model_note    TEXT,
         sections_json TEXT NOT NULL,
         parsed_at     TEXT NOT NULL,
         PRIMARY KEY (repo_id, file_name)
       )`,
      // Agent activity. Agent Hub has no log convention yet; see docs/agent-events.md for the v1 schema this table holds.
      `CREATE TABLE agent_events (
         id             INTEGER PRIMARY KEY AUTOINCREMENT,
         repo_id        TEXT NOT NULL REFERENCES repositories(id) ON DELETE CASCADE,
         schema_version INTEGER NOT NULL,
         agent          TEXT NOT NULL,
         kind           TEXT NOT NULL,
         subject        TEXT,
         detail_json    TEXT NOT NULL,
         occurred_at    TEXT NOT NULL,
         source         TEXT NOT NULL,
         UNIQUE (repo_id, agent, kind, subject, occurred_at)
       )`,
      // The app's own history: story moves, pull request changes, sync outcomes. Feeds timelines later.
      `CREATE TABLE events (
         id           INTEGER PRIMARY KEY AUTOINCREMENT,
         repo_id      TEXT REFERENCES repositories(id) ON DELETE CASCADE,
         occurred_at  TEXT NOT NULL,
         kind         TEXT NOT NULL,
         subject_type TEXT,
         subject_id   TEXT,
         summary      TEXT NOT NULL,
         detail_json  TEXT NOT NULL DEFAULT '{}'
       )`,
      `CREATE INDEX events_time ON events(occurred_at DESC)`,
      `CREATE INDEX events_repo_time ON events(repo_id, occurred_at DESC)`,
      `CREATE TABLE sync_state (
         repo_id                TEXT PRIMARY KEY REFERENCES repositories(id) ON DELETE CASCADE,
         status                 TEXT NOT NULL,
         last_attempt_at        TEXT,
         last_success_at        TEXT,
         last_error             TEXT,
         last_error_kind        TEXT,
         consecutive_failures   INTEGER NOT NULL DEFAULT 0,
         rate_limit_remaining   INTEGER,
         rate_limit_reset_at    TEXT,
         warnings_json          TEXT NOT NULL DEFAULT '[]'
       )`,
      // Raw GitHub responses, so a parsing bug can be fixed without refetching. See pruneRawCache for retention.
      `CREATE TABLE raw_cache (
         repo_id        TEXT NOT NULL REFERENCES repositories(id) ON DELETE CASCADE,
         source         TEXT NOT NULL,
         resource       TEXT NOT NULL,
         etag           TEXT,
         retrieved_at   TEXT NOT NULL,
         parser_version INTEGER NOT NULL,
         bytes          INTEGER NOT NULL,
         payload        TEXT NOT NULL,
         PRIMARY KEY (repo_id, source, resource)
       )`,
      `CREATE INDEX raw_cache_age ON raw_cache(retrieved_at)`,
    ],
  },
];

export async function currentVersion(db: SqlDb): Promise<number> {
  const rows = await db.select<{ user_version: number }>('PRAGMA user_version');
  return Number(rows[0]?.user_version ?? 0);
}

/** Applies every pending migration, each in its own atomic batch. Returns the version reached. */
export async function migrate(db: SqlDb, list: Migration[] = migrations): Promise<number> {
  let version = await currentVersion(db);
  for (const m of [...list].sort((a, b) => a.version - b.version)) {
    if (m.version <= version) continue;
    const statements: Statement[] = [...m.statements.map((sql) => ({ sql })), { sql: `PRAGMA user_version = ${m.version}` }];
    await db.batch(statements);
    version = m.version;
  }
  return version;
}
