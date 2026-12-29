/**
 * Levora backups (Phase 12A).
 *
 * A .levorabackup file is one JSON document holding the whole library: the
 * database (kits, grooves, songs, services, history, settings) and every
 * imported WAV, with what the window keeps for itself (see desk.ts): recorded
 * parts, the player's own sounds, scenes and edited words. Each part carries its SHA-256, so a damaged file is refused
 * before anything is restored.
 */

import type { DeskCounts } from './desk'
import type { AppSettings } from './types'

export const BACKUP_FORMAT = 'levora-backup'
export const BACKUP_VERSION = 1
export const BACKUP_EXTENSION = 'levorabackup'

export interface BackupFile {
  format: typeof BACKUP_FORMAT
  version: typeof BACKUP_VERSION
  createdAt: string
  appVersion: string
  schemaVersion: number
  /** Why it was made: by the operator, automatically, or just before a restore. */
  reason: BackupReason
  database: { sha256: string; data: string }
  samples: { id: string; name: string; data: string }[]
  /** Missing in backups made before Levora saved it. */
  desk?: { sha256: string; data: string }
}

export type BackupReason = 'manual' | 'automatic' | 'before-restore'

/** What a backup holds, shown before it is restored. */
export interface BackupSummary {
  createdAt: string
  appVersion: string
  schemaVersion: number
  reason: BackupReason
  bytes: number
  counts: {
    kits: number
    samples: number
    grooves: number
    songs: number
    setlists: number
    performances: number
  }
  /** Null in an older backup: what is on this computer then stays as it is. */
  desk: DeskCounts | null
}

/** One automatic (or safety) backup in the backups folder. */
export interface BackupEntry {
  name: string
  createdAt: string
  bytes: number
  reason: BackupReason
}

export interface BackupStatus {
  /** False in the browser preview: only the desktop app holds a library on disk. */
  supported: boolean
  folder: string
  entries: BackupEntry[]
  /** The last automatic backup that failed, if the most recent attempt did. */
  lastError: string | null
}

export interface BackupSettings {
  /** Back up the library once a day, never while a performance is running. */
  auto: boolean
  /** Automatic backups kept; the oldest go first. Manual ones are never removed. */
  keep: number
}

export const DEFAULT_BACKUP: BackupSettings = { auto: true, keep: 10 }
export const MIN_KEEP = 3
export const MAX_KEEP = 60

export function sanitizeBackup(input: unknown, base: BackupSettings = DEFAULT_BACKUP): BackupSettings {
  const src = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>
  const keep = typeof src.keep === 'number' && Number.isFinite(src.keep) ? Math.round(Math.min(MAX_KEEP, Math.max(MIN_KEEP, src.keep))) : base.keep
  return { auto: typeof src.auto === 'boolean' ? src.auto : base.auto, keep }
}

/** How often an automatic backup is made. */
export const AUTO_INTERVAL_MS = 24 * 60 * 60 * 1000

const pad = (n: number): string => String(n).padStart(2, '0')

/** levora-2026-12-21-0930-automatic.levorabackup: sorts by date, says why it was made. */
export function backupFileName(date: Date, reason: BackupReason): string {
  const stamp = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`
  return `levora-${stamp}-${reason}.${BACKUP_EXTENSION}`
}

const NAME = /^levora-(\d{4})-(\d{2})-(\d{2})-(\d{2})(\d{2})(\d{2})-(manual|automatic|before-restore)\.levorabackup$/

/** Reads the date and reason back from a backup's file name; null for any other file. */
export function parseBackupFileName(name: string): { createdAt: Date; reason: BackupReason } | null {
  const m = NAME.exec(name)
  if (!m) return null
  const [, y, mo, d, h, mi, s, reason] = m
  return { createdAt: new Date(+y, +mo - 1, +d, +h, +mi, +s), reason: reason as BackupReason }
}

/**
 * Which automatic backups to delete so that `keep` remain. Safety backups
 * made before a restore are kept for as long as the newest automatic ones,
 * and anything Levora did not name is never touched.
 */
export function backupsToPrune(names: string[], keep: number): string[] {
  const dated = names
    .map((name) => ({ name, info: parseBackupFileName(name) }))
    .filter((b): b is { name: string; info: NonNullable<ReturnType<typeof parseBackupFileName>> } => !!b.info && b.info.reason !== 'manual')
    .sort((a, b) => b.info.createdAt.getTime() - a.info.createdAt.getTime())
  const drop = (reason: BackupReason, n: number): string[] =>
    dated.filter((b) => b.info.reason === reason).slice(n).map((b) => b.name)
  return [...drop('automatic', keep), ...drop('before-restore', 3)]
}

/** True when an automatic backup is due: none yet, or the newest is a day old. */
export function autoBackupDue(newest: Date | null, now: Date, libraryChangedAt: Date | null, deskChanged = false): boolean {
  if (!newest) return true
  if (now.getTime() - newest.getTime() < AUTO_INTERVAL_MS) return false
  // Nothing changed since the last one: another copy would add nothing.
  return deskChanged || !libraryChangedAt || libraryChangedAt.getTime() > newest.getTime()
}

/** Checks the outer shape of a backup file. Hashes are checked where the bytes are decoded. */
export function readBackupHeader(text: string): BackupFile {
  let raw: Partial<BackupFile>
  try {
    raw = JSON.parse(text)
  } catch {
    throw new Error('This is not a Levora backup file.')
  }
  if (!raw || raw.format !== BACKUP_FORMAT) throw new Error('This is not a Levora backup file.')
  if (raw.version !== BACKUP_VERSION) throw new Error('This backup was made by a newer version of Levora.')
  if (!raw.database || typeof raw.database.data !== 'string' || typeof raw.database.sha256 !== 'string') {
    throw new Error('The backup file is damaged.')
  }
  if (!Array.isArray(raw.samples)) throw new Error('The backup file is damaged.')
  if (raw.desk && (typeof raw.desk.data !== 'string' || typeof raw.desk.sha256 !== 'string')) throw new Error('The backup file is damaged.')
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : '',
    appVersion: typeof raw.appVersion === 'string' ? raw.appVersion : '?',
    schemaVersion: typeof raw.schemaVersion === 'number' ? raw.schemaVersion : 0,
    reason: raw.reason === 'automatic' || raw.reason === 'before-restore' ? raw.reason : 'manual',
    database: raw.database,
    samples: raw.samples,
    ...(raw.desk ? { desk: raw.desk } : {})
  }
}

/* Support report ------------------------------------------------------- */

/** The setup a support report describes: modes and on/off, no names. */
export function supportSettings(s: AppSettings): SupportReportInput['settings'] {
  return {
    latencyMode: s.latencyMode,
    outputDevice: s.outputDeviceId ? 'chosen' : 'system default',
    remote: s.remote.enabled,
    ai: s.ai.mode,
    band: (['bass', 'keys', 'organ', 'percussion'] as const).filter((m) => s.band[m].on)
  }
}

export interface SupportReportInput {
  generatedAt: Date
  app: { version: string; platform: string; electron: string; chrome: string; node: string; schemaVersion: number }
  counts: BackupSummary['counts'] | null
  settings: { latencyMode: string; outputDevice: 'system default' | 'chosen'; remote: boolean; ai: string; band: string[] }
  backups: { auto: boolean; keep: number; newest: string | null; count: number; lastError: string | null }
  recoveredFromBackup: boolean
  errors: { created_at: string; source: string; message: string }[]
  homeDir: string
}

/**
 * A plain-text report for support. It says how Levora is set up and what
 * went wrong, and leaves out the library itself: no song titles, chords,
 * device names or network addresses, and the home folder is shown as ~.
 */
export function buildSupportReport(r: SupportReportInput): string {
  const scrub = (s: string): string => {
    let out = s
    if (r.homeDir) out = out.split(r.homeDir).join('~')
    return out.replace(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, '[address]').replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '[email]')
  }
  const lines: string[] = []
  lines.push('LEVORA SUPPORT REPORT', `Generated ${r.generatedAt.toISOString()}`, '')
  lines.push('App')
  lines.push(`  Version         ${r.app.version}`)
  lines.push(`  Platform        ${r.app.platform}`)
  lines.push(`  Electron        ${r.app.electron} (Chrome ${r.app.chrome}, Node ${r.app.node})`)
  lines.push(`  Library schema  ${r.app.schemaVersion}`)
  lines.push(`  Recovered from automatic backup at last start: ${r.recoveredFromBackup ? 'yes' : 'no'}`, '')
  if (r.counts) {
    const c = r.counts
    lines.push('Library (counts only)')
    lines.push(`  Kits ${c.kits} · samples ${c.samples} · grooves ${c.grooves} · songs ${c.songs} · services ${c.setlists} · performances ${c.performances}`, '')
  }
  lines.push('Setup')
  lines.push(`  Latency mode    ${r.settings.latencyMode}`)
  lines.push(`  Output device   ${r.settings.outputDevice}`)
  lines.push(`  Phone remote    ${r.settings.remote ? 'on' : 'off'}`)
  lines.push(`  AI drummer      ${r.settings.ai}`)
  lines.push(`  Band            ${r.settings.band.length ? r.settings.band.join(', ') : 'drums only'}`, '')
  lines.push('Backups')
  lines.push(`  Automatic       ${r.backups.auto ? `on, keeping ${r.backups.keep}` : 'off'}`)
  lines.push(`  In the folder   ${r.backups.count}${r.backups.newest ? `, newest ${r.backups.newest}` : ''}`)
  if (r.backups.lastError) lines.push(`  Last failure    ${scrub(r.backups.lastError)}`)
  lines.push('')
  lines.push(`Recent errors (${r.errors.length})`)
  if (!r.errors.length) lines.push('  None recorded.')
  for (const e of r.errors) lines.push(`  ${e.created_at}  [${e.source}]  ${scrub(e.message).replace(/\s+/g, ' ').slice(0, 400)}`)
  lines.push('')
  return lines.join('\n')
}
