import { DEFAULT_SETTINGS, type AppSettings, type ErrorReport } from '@shared/types'
import { sanitizeSettings } from '@shared/settings'
import type { LevoraDatabase } from './database'

const MAX_ERROR_ROWS = 500

export class SettingsRepository {
  constructor(private readonly db: LevoraDatabase) {}

  get(): AppSettings {
    const rows = this.db.all<{ key: string; value: string }>('SELECT key, value FROM settings')
    const raw: Record<string, unknown> = {}
    for (const row of rows) {
      try {
        raw[row.key] = JSON.parse(row.value)
      } catch {
        /* a corrupt value falls back to its default */
      }
    }
    return sanitizeSettings(raw)
  }

  update(patch: Partial<AppSettings>): AppSettings {
    const next = sanitizeSettings(patch, this.get())
    for (const [key, value] of Object.entries(next)) {
      this.db.run(
        'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
        [key, JSON.stringify(value)]
      )
    }
    return next
  }

  reset(): AppSettings {
    this.db.run('DELETE FROM settings')
    return { ...DEFAULT_SETTINGS }
  }
}

export class ErrorLogRepository {
  constructor(private readonly db: LevoraDatabase) {}

  add(report: ErrorReport): void {
    this.db.run('INSERT INTO error_log (source, message, stack, context) VALUES (?, ?, ?, ?)', [
      report.source,
      String(report.message).slice(0, 2000),
      report.stack ? String(report.stack).slice(0, 8000) : null,
      report.context ? String(report.context).slice(0, 500) : null
    ])
    this.db.run(
      `DELETE FROM error_log WHERE id NOT IN (SELECT id FROM error_log ORDER BY id DESC LIMIT ${MAX_ERROR_ROWS})`
    )
  }

  recent(limit = 50): Array<{ id: number; created_at: string; source: string; message: string }> {
    return this.db.all('SELECT id, created_at, source, message FROM error_log ORDER BY id DESC LIMIT ?', [limit])
  }
}
