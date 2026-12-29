import { createHash, randomUUID } from 'node:crypto'
import { closeSync, existsSync, fsyncSync, mkdirSync, openSync, readFileSync, readdirSync, renameSync, statSync, unlinkSync, writeSync } from 'node:fs'
import { join } from 'node:path'
import {
  BACKUP_FORMAT,
  BACKUP_VERSION,
  backupFileName,
  backupsToPrune,
  parseBackupFileName,
  readBackupHeader,
  type BackupEntry,
  type BackupFile,
  type BackupReason,
  type BackupSummary
} from '@shared/backup'
import { countDesk, readDesk } from '@shared/desk'
import { isSampleId } from '@shared/kit'
import { loadSql, type LevoraDatabase } from '../db/database'

const sha256 = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex')
export const textHash = (text: string): string => createHash('sha256').update(text, 'utf8').digest('hex')

/** A backup that has been read and checked, waiting for the operator to confirm the restore. */
export interface CheckedBackup {
  summary: BackupSummary
  database: Uint8Array
  samples: { id: string; bytes: Uint8Array }[]
  desk: string | null
}

export interface BackupServiceOptions {
  /** The open library; null while it is closed. */
  database: () => LevoraDatabase | null
  databasePath: string
  samplesDir: string
  /** Where a restored desk waits for the window to take it. */
  deskPath: string
  /** Where automatic and safety backups go. */
  folder: string
  appVersion: string
  now?: () => Date
}

/** Counts what a database holds, without opening it as the live library. */
export async function inspectDatabase(bytes: Uint8Array): Promise<{ schemaVersion: number; counts: BackupSummary['counts'] }> {
  const SQL = await loadSql()
  let db
  try {
    db = new SQL.Database(bytes)
    const one = (sql: string): number => Number(db!.exec(sql)[0]?.values[0]?.[0] ?? 0)
    const has = (table: string): boolean => one(`SELECT count(*) FROM sqlite_master WHERE type = 'table' AND name = '${table}'`) > 0
    const count = (table: string, where = ''): number => (has(table) ? one(`SELECT count(*) FROM ${table} ${where}`) : 0)
    return {
      schemaVersion: one('PRAGMA user_version'),
      counts: {
        kits: count('kits'),
        samples: count('samples'),
        grooves: count('grooves'),
        songs: count('library', "WHERE kind = 'song'"),
        setlists: count('library', "WHERE kind = 'setlist'"),
        performances: count('performances')
      }
    }
  } catch {
    throw new Error('The library in this backup is damaged.')
  } finally {
    db?.close()
  }
}

/**
 * Makes, checks and restores whole-library backups (Phase 12A).
 *
 * Restoring never edits the open library: the checked files are written in
 * place of it while it is closed, and Levora restarts on them. A safety
 * backup of the library being replaced is always made first.
 */
export class BackupService {
  private readonly now: () => Date
  private pending = new Map<string, CheckedBackup>()
  lastError: string | null = null

  constructor(private readonly opts: BackupServiceOptions) {
    this.now = opts.now ?? (() => new Date())
  }

  get folder(): string {
    return this.opts.folder
  }

  /** The whole library as a .levorabackup document. */
  build(reason: BackupReason, desk: string | null = null): string {
    const db = this.opts.database()
    if (!db) throw new Error('The library is not open.')
    const data = db.snapshot()
    const rows = db.all<{ id: string; name: string }>('SELECT id, name FROM samples ORDER BY id')
    const samples: BackupFile['samples'] = []
    for (const r of rows) {
      const file = join(this.opts.samplesDir, `${r.id}.wav`)
      if (!isSampleId(r.id) || !existsSync(file)) continue
      samples.push({ id: r.id, name: r.name, data: readFileSync(file).toString('base64') })
    }
    const doc: BackupFile = {
      format: BACKUP_FORMAT,
      version: BACKUP_VERSION,
      createdAt: this.now().toISOString(),
      appVersion: this.opts.appVersion,
      schemaVersion: db.schemaVersion,
      reason,
      database: { sha256: sha256(data), data: Buffer.from(data).toString('base64') },
      samples,
      ...(desk === null ? {} : { desk: { sha256: textHash(desk), data: desk } })
    }
    return JSON.stringify(doc)
  }

  /** Writes a backup to a chosen path (atomically). */
  writeTo(path: string, reason: BackupReason = 'manual', desk: string | null = null): number {
    const text = this.build(reason, desk)
    writeAtomic(path, Buffer.from(text, 'utf8'))
    return Buffer.byteLength(text)
  }

  /** Makes a backup in the backups folder and removes the oldest beyond `keep`. */
  writeToFolder(reason: Exclude<BackupReason, 'manual'>, keep: number, desk: string | null = null): BackupEntry {
    mkdirSync(this.opts.folder, { recursive: true })
    const name = backupFileName(this.now(), reason)
    const bytes = this.writeTo(join(this.opts.folder, name), reason, desk)
    for (const old of backupsToPrune(readdirSync(this.opts.folder), keep)) {
      try {
        unlinkSync(join(this.opts.folder, old))
      } catch {
        /* in use or already gone: try again next time */
      }
    }
    return { name, createdAt: this.now().toISOString(), bytes, reason }
  }

  /** Automatic and safety backups in the folder, newest first. */
  list(): BackupEntry[] {
    if (!existsSync(this.opts.folder)) return []
    return readdirSync(this.opts.folder)
      .map((name) => ({ name, info: parseBackupFileName(name) }))
      .filter((b) => b.info)
      .map(({ name, info }) => ({
        name,
        createdAt: info!.createdAt.toISOString(),
        bytes: statSync(join(this.opts.folder, name)).size,
        reason: info!.reason
      }))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  }

  /** Reads a backup from the folder by name (only names Levora made). */
  readEntry(name: string): string {
    if (!parseBackupFileName(name)) throw new Error('Unknown backup.')
    return readFileSync(join(this.opts.folder, name), 'utf8')
  }

  /** When the library last changed on disk. */
  libraryChangedAt(): Date | null {
    try {
      return statSync(this.opts.databasePath).mtime
    } catch {
      return null
    }
  }

  /**
   * Reads and checks a backup completely: the format, every hash, and that
   * the library inside opens. Nothing is changed. Returns a token for restore().
   */
  async check(text: string, currentSchema: number): Promise<{ token: string; summary: BackupSummary }> {
    const file = readBackupHeader(text)
    const database = new Uint8Array(Buffer.from(file.database.data, 'base64'))
    if (sha256(database) !== file.database.sha256) throw new Error('The library in this backup is damaged.')
    const inside = await inspectDatabase(database)
    if (inside.schemaVersion > currentSchema) throw new Error('This backup was made by a newer version of Levora. Update Levora first.')
    const samples = file.samples.map((s) => {
      if (!s || !isSampleId(s.id) || typeof s.data !== 'string') throw new Error('The backup file is damaged.')
      const bytes = new Uint8Array(Buffer.from(s.data, 'base64'))
      if (sha256(bytes) !== s.id) throw new Error('A sound in this backup is damaged.')
      return { id: s.id, bytes }
    })
    const desk = file.desk?.data ?? null
    if (desk !== null && textHash(desk) !== file.desk!.sha256) throw new Error('The parts and sounds in this backup are damaged.')
    const summary: BackupSummary = {
      createdAt: file.createdAt,
      appVersion: file.appVersion,
      schemaVersion: inside.schemaVersion,
      reason: file.reason,
      bytes: Buffer.byteLength(text),
      counts: inside.counts,
      desk: desk === null ? null : countDesk(readDesk(desk))
    }
    const token = randomUUID()
    // Only the latest checked backup is kept in memory.
    this.pending.clear()
    this.pending.set(token, { summary, database, samples, desk })
    return { token, summary }
  }

  take(token: string): CheckedBackup {
    const b = this.pending.get(token)
    if (!b) throw new Error('Choose the backup again: it was not checked or has expired.')
    this.pending.delete(token)
    return b
  }

  /**
   * Puts a checked backup in place of the library. The library must be
   * closed first; the app then restarts on the restored files.
   */
  install(b: CheckedBackup): void {
    if (this.opts.database()) throw new Error('Close the library before restoring.')
    mkdirSync(this.opts.samplesDir, { recursive: true })
    for (const s of b.samples) {
      const file = join(this.opts.samplesDir, `${s.id}.wav`)
      if (!existsSync(file)) writeAtomic(file, s.bytes)
    }
    writeAtomic(this.opts.databasePath, b.database)
    // The window puts this part back itself when Levora starts again.
    if (b.desk !== null) writeAtomic(this.opts.deskPath, Buffer.from(b.desk, 'utf8'))
  }

  /** A restored desk the window has not finished putting back. */
  waitingDesk(): string | null {
    return existsSync(this.opts.deskPath) ? readFileSync(this.opts.deskPath, 'utf8') : null
  }
  clearWaitingDesk(): void {
    if (existsSync(this.opts.deskPath)) unlinkSync(this.opts.deskPath)
  }
}

function writeAtomic(path: string, bytes: Uint8Array): void {
  const tmp = `${path}.tmp`
  const fd = openSync(tmp, 'w')
  try {
    writeSync(fd, bytes)
    fsyncSync(fd)
  } finally {
    closeSync(fd)
  }
  renameSync(tmp, path)
}
