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
  },
  {
    version: 2,
    name: 'drum-kits',
    sql: `
      CREATE TABLE samples (
        id          TEXT PRIMARY KEY,
        name        TEXT NOT NULL,
        bytes       INTEGER NOT NULL,
        duration    REAL NOT NULL,
        sample_rate INTEGER NOT NULL,
        channels    INTEGER NOT NULL,
        created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
      );

      CREATE TABLE kits (
        id         TEXT PRIMARY KEY,
        name       TEXT NOT NULL,
        data       TEXT NOT NULL,
        updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
      );
    `
  },
  {
    version: 3,
    name: 'grooves',
    sql: `
      CREATE TABLE grooves (
        id         TEXT PRIMARY KEY,
        name       TEXT NOT NULL,
        data       TEXT NOT NULL,
        updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
      );
    `
  },
  {
    version: 4,
    name: 'setlists',
    sql: `
      CREATE TABLE library (
        kind       TEXT NOT NULL CHECK (kind IN ('song', 'setlist', 'template')),
        id         TEXT NOT NULL,
        name       TEXT NOT NULL,
        data       TEXT NOT NULL,
        updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
        PRIMARY KEY (kind, id)
      );

      CREATE TABLE performances (
        id         TEXT PRIMARY KEY,
        started_at TEXT NOT NULL,
        data       TEXT NOT NULL
      );
      CREATE INDEX performances_started_at ON performances (started_at);
    `
  },
  {
    version: 5,
    name: 'phone-remote',
    sql: `
      CREATE TABLE remote_devices (
        id         TEXT PRIMARY KEY,
        name       TEXT NOT NULL,
        role       TEXT NOT NULL CHECK (role IN ('control', 'view')),
        token_hash TEXT NOT NULL UNIQUE,
        paired_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
        last_seen  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
      );
    `
  },
  {
    version: 6,
    name: 'phones-that-play',
    sql: `ALTER TABLE remote_devices ADD COLUMN plays INTEGER NOT NULL DEFAULT 0;`
  },
  {
    version: 7,
    name: 'packs',
    sql: `
      CREATE TABLE packs (
        id   TEXT PRIMARY KEY,
        at   TEXT NOT NULL,
        data TEXT NOT NULL
      );
    `
  }
]
