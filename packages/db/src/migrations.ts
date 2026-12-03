import type Database from "better-sqlite3";

const MIGRATIONS: { id: number; sql: string }[] = [
  {
    id: 1,
    sql: `
      CREATE TABLE profile_versions (
        version INTEGER PRIMARY KEY AUTOINCREMENT,
        data_enc TEXT NOT NULL,
        note TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL
      );
      CREATE TABLE jobs (
        id TEXT PRIMARY KEY,
        source TEXT NOT NULL,
        source_id TEXT NOT NULL DEFAULT '',
        url TEXT NOT NULL,
        canonical_url TEXT NOT NULL UNIQUE,
        apply_url TEXT NOT NULL DEFAULT '',
        company TEXT NOT NULL,
        title TEXT NOT NULL,
        location TEXT NOT NULL DEFAULT '',
        remote TEXT NOT NULL DEFAULT 'unknown',
        description TEXT NOT NULL DEFAULT '',
        description_is_partial INTEGER NOT NULL DEFAULT 0,
        salary TEXT,
        language TEXT NOT NULL DEFAULT '',
        posted_at TEXT,
        tags TEXT NOT NULL DEFAULT '[]',
        fingerprint TEXT NOT NULL,
        status TEXT NOT NULL,
        search_id TEXT,
        fetched_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX jobs_fingerprint ON jobs(fingerprint);
      CREATE INDEX jobs_status ON jobs(status);
      CREATE VIRTUAL TABLE jobs_fts USING fts5(job_id UNINDEXED, title, company, description, tokenize = 'unicode61 remove_diacritics 2');
      CREATE TABLE saved_searches (
        id TEXT PRIMARY KEY,
        data TEXT NOT NULL,
        enabled INTEGER NOT NULL,
        last_run_at TEXT
      );
      CREATE TABLE fit_reports (
        id TEXT PRIMARY KEY,
        job_id TEXT NOT NULL,
        decision TEXT NOT NULL,
        total REAL NOT NULL,
        data TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE INDEX fit_reports_job ON fit_reports(job_id, created_at);
      CREATE TABLE applications (
        id TEXT PRIMARY KEY,
        job_id TEXT NOT NULL,
        status TEXT NOT NULL,
        data TEXT NOT NULL,
        form_answers_enc TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX applications_job ON applications(job_id);
      CREATE TABLE documents (
        id TEXT PRIMARY KEY,
        application_id TEXT NOT NULL,
        kind TEXT NOT NULL,
        version INTEGER NOT NULL,
        status TEXT NOT NULL,
        data TEXT NOT NULL,
        created_at TEXT NOT NULL,
        UNIQUE (application_id, kind, version)
      );
      CREATE TABLE audit_events (
        id TEXT PRIMARY KEY,
        at TEXT NOT NULL,
        actor TEXT NOT NULL,
        action TEXT NOT NULL,
        entity_type TEXT NOT NULL,
        entity_id TEXT,
        details TEXT NOT NULL
      );
      CREATE INDEX audit_events_at ON audit_events(at);
      CREATE TABLE ai_calls (
        id TEXT PRIMARY KEY,
        at TEXT NOT NULL,
        provider TEXT NOT NULL,
        purpose TEXT NOT NULL,
        status TEXT NOT NULL,
        data TEXT NOT NULL
      );
      CREATE INDEX ai_calls_at ON ai_calls(at);
      CREATE TABLE tasks (
        id TEXT PRIMARY KEY,
        type TEXT NOT NULL,
        payload TEXT NOT NULL,
        status TEXT NOT NULL,
        attempts INTEGER NOT NULL DEFAULT 0,
        error TEXT,
        result TEXT,
        created_at TEXT NOT NULL,
        started_at TEXT,
        finished_at TEXT
      );
      CREATE INDEX tasks_status ON tasks(status, created_at);
      CREATE TABLE settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );
    `,
  },
  {
    id: 2,
    sql: `
      CREATE TABLE interview_briefs (
        id TEXT PRIMARY KEY,
        application_id TEXT NOT NULL,
        data TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE INDEX interview_briefs_app ON interview_briefs(application_id, created_at);
    `,
  },
];

export function migrate(sqlite: Database.Database): void {
  sqlite.exec("CREATE TABLE IF NOT EXISTS schema_migrations (id INTEGER PRIMARY KEY, applied_at TEXT NOT NULL)");
  const applied = new Set(
    sqlite
      .prepare("SELECT id FROM schema_migrations")
      .all()
      .map((row) => (row as { id: number }).id),
  );
  for (const migration of MIGRATIONS) {
    if (applied.has(migration.id)) continue;
    sqlite.transaction(() => {
      sqlite.exec(migration.sql);
      sqlite.prepare("INSERT INTO schema_migrations (id, applied_at) VALUES (?, ?)").run(migration.id, new Date().toISOString());
    })();
  }
}
