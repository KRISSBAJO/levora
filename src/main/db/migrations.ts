export interface Migration {
  version: number
  name: string
  sql: string
}

/**
 * Append-only list of schema migrations. Never edit a migration that has
 * shipped; add a new one with the next version number instead.
 */
export const MIGRATIONS: Migration[] = [
  {
    version: 1,
    name: 'foundation',
    sql: `
      CREATE TABLE settings (
        key   TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );

      CREATE TABLE error_log (
        id         INTEGER PRIMARY KEY AUTOINCREMENT,
        created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
        source     TEXT NOT NULL CHECK (source IN ('main', 'renderer')),
        message    TEXT NOT NULL,
        stack      TEXT,
        context    TEXT
      );
      CREATE INDEX error_log_created_at ON error_log (created_at);
    `
  }
]
