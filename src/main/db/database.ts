import { existsSync, mkdirSync, readFileSync, renameSync, copyFileSync, openSync, writeSync, fsyncSync, closeSync, unlinkSync } from 'node:fs'
import { dirname } from 'node:path'
import initSqlJs, { type Database as SqlDatabase, type SqlJsStatic } from 'sql.js'
import { MIGRATIONS } from './migrations'

let sqlPromise: Promise<SqlJsStatic> | null = null
export function loadSql(): Promise<SqlJsStatic> {
  if (!sqlPromise) sqlPromise = initSqlJs()
  return sqlPromise
}

export interface OpenResult {
  db: LevoraDatabase
  recoveredFromBackup: boolean
}

/**
 * Levora's local SQLite database.
 *
 * Runs SQLite in WebAssembly (sql.js), so there is no native module to rebuild
 * per platform. The database lives in memory and is written to disk
 * atomically: write a temp file, fsync it, keep the previous file as .bak,
 * then rename over. A crash mid-save therefore leaves either the old or the
 * new file, never a half-written one, and a corrupt main file falls back to
 * the backup on the next start.
 */
export class LevoraDatabase {
  private saveTimer: NodeJS.Timeout | null = null
  private dirty = false

  private constructor(
    private readonly db: SqlDatabase,
    readonly filePath: string | null
  ) {}

  /** Opens (or creates) the database file. Pass null for an in-memory database. */
  static async open(filePath: string | null): Promise<OpenResult> {
    const SQL = await loadSql()
    let recoveredFromBackup = false
    let db: SqlDatabase | null = null

    if (filePath) {
      mkdirSync(dirname(filePath), { recursive: true })
      db = tryLoad(SQL, filePath)
      if (!db && existsSync(filePath + '.bak')) {
        db = tryLoad(SQL, filePath + '.bak')
        recoveredFromBackup = db !== null
      }
      if (!db && existsSync(filePath)) {
        // Unreadable and no usable backup: keep the bad file for inspection.
        renameSync(filePath, `${filePath}.corrupt-${Date.now()}`)
      }
    }

    const instance = new LevoraDatabase(db ?? new SQL.Database(), filePath)
    instance.db.run('PRAGMA foreign_keys = ON')
    instance.migrate()
    if (recoveredFromBackup || !filePath || !existsSync(filePath)) instance.saveNow()
    return { db: instance, recoveredFromBackup }
  }

  get schemaVersion(): number {
    return this.scalar<number>('PRAGMA user_version') ?? 0
  }

  private migrate(): void {
    const current = this.schemaVersion
    for (const m of MIGRATIONS) {
      if (m.version <= current) continue
      this.db.run('BEGIN')
      try {
        this.db.run(m.sql)
        this.db.run(`PRAGMA user_version = ${m.version}`)
        this.db.run('COMMIT')
      } catch (err) {
        this.db.run('ROLLBACK')
        throw new Error(`Migration ${m.version} (${m.name}) failed: ${(err as Error).message}`)
      }
      this.dirty = true
    }
  }

  run(sql: string, params: (string | number | null)[] = []): void {
    this.db.run(sql, params)
    this.markDirty()
  }

  all<T extends Record<string, unknown>>(sql: string, params: (string | number | null)[] = []): T[] {
    const stmt = this.db.prepare(sql)
    try {
      stmt.bind(params)
      const rows: T[] = []
      while (stmt.step()) rows.push(stmt.getAsObject() as T)
      return rows
    } finally {
      stmt.free()
    }
  }

  scalar<T>(sql: string, params: (string | number | null)[] = []): T | undefined {
    const res = this.db.exec(sql, params)
    return res[0]?.values[0]?.[0] as T | undefined
  }

  /** Schedules a save shortly after the last change, coalescing bursts. */
  private markDirty(): void {
    this.dirty = true
    if (!this.filePath) return
    if (this.saveTimer) clearTimeout(this.saveTimer)
    this.saveTimer = setTimeout(() => this.saveNow(), 250)
  }

  /** Writes the database to disk immediately (atomic). */
  saveNow(): void {
    if (this.saveTimer) {
      clearTimeout(this.saveTimer)
      this.saveTimer = null
    }
    if (!this.filePath) {
      this.dirty = false
      return
    }
    const data = this.db.export()
    // export() resets foreign_keys in sql.js; turn it back on.
    this.db.run('PRAGMA foreign_keys = ON')
    const tmp = this.filePath + '.tmp'
    const fd = openSync(tmp, 'w')
    try {
      writeSync(fd, data)
      fsyncSync(fd)
    } finally {
      closeSync(fd)
    }
    if (existsSync(this.filePath)) copyFileSync(this.filePath, this.filePath + '.bak')
    renameSync(tmp, this.filePath)
    this.dirty = false
  }

  /** The whole database as it stands now, for a backup. */
  snapshot(): Uint8Array {
    const data = this.db.export()
    this.db.run('PRAGMA foreign_keys = ON')
    return data
  }

  get hasUnsavedChanges(): boolean {
    return this.dirty
  }

  close(): void {
    if (this.dirty) this.saveNow()
    if (this.saveTimer) clearTimeout(this.saveTimer)
    this.db.close()
  }
}

function tryLoad(SQL: SqlJsStatic, path: string): SqlDatabase | null {
  if (!existsSync(path)) return null
  try {
    const db = new SQL.Database(readFileSync(path))
    // Opening is lazy; force a read so corruption surfaces here.
    const check = db.exec('PRAGMA integrity_check')
    if (check[0]?.values[0]?.[0] !== 'ok') {
      db.close()
      return null
    }
    return db
  } catch {
    return null
  } finally {
    const tmp = path + '.tmp'
    if (existsSync(tmp)) {
      try {
        unlinkSync(tmp)
      } catch {
        /* ignore leftover temp file */
      }
    }
  }
}
