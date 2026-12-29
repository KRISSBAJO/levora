import { describe, expect, it } from 'vitest'
import { autoBackupDue, backupFileName, backupsToPrune, buildSupportReport, parseBackupFileName, sanitizeBackup, supportSettings } from '@shared/backup'
import { DEFAULT_SETTINGS } from '@shared/types'
import { sanitizeSettings } from '@shared/settings'

const day = 24 * 60 * 60 * 1000

describe('backup rules', () => {
  it('names backups so they sort by date and say why they were made', () => {
    const d = new Date(2026, 11, 21, 9, 5, 7)
    const name = backupFileName(d, 'automatic')
    expect(name).toBe('levora-2026-12-21-090507-automatic.levorabackup')
    expect(parseBackupFileName(name)).toEqual({ createdAt: d, reason: 'automatic' })
    expect(parseBackupFileName('holiday.jpg')).toBeNull()
  })

  it('removes only the oldest automatic and safety backups', () => {
    const names = [1, 2, 3, 4, 5].map((n) => backupFileName(new Date(2026, 11, n), 'automatic'))
    const safety = [1, 2, 3, 4].map((n) => backupFileName(new Date(2026, 10, n), 'before-restore'))
    const manual = backupFileName(new Date(2020, 0, 1), 'manual')
    const drop = backupsToPrune([...names, ...safety, manual, 'other.txt'], 3)
    expect(drop.sort()).toEqual([names[0], names[1], safety[0]].sort())
  })

  it('backs up once a day, and only when something changed', () => {
    const now = new Date(2026, 11, 21, 12)
    expect(autoBackupDue(null, now, null)).toBe(true)
    expect(autoBackupDue(new Date(now.getTime() - day / 2), now, now)).toBe(false)
    const old = new Date(now.getTime() - 2 * day)
    expect(autoBackupDue(old, now, new Date(old.getTime() + 1000))).toBe(true)
    expect(autoBackupDue(old, now, new Date(old.getTime() - 1000))).toBe(false)
    // New parts or sounds count, though the library itself is as it was.
    expect(autoBackupDue(old, now, new Date(old.getTime() - 1000), true)).toBe(true)
    expect(autoBackupDue(new Date(now.getTime() - day / 2), now, now, true)).toBe(false)
  })

  it('keeps backup settings safe', () => {
    expect(DEFAULT_SETTINGS.backup).toEqual({ auto: true, keep: 10 })
    expect(sanitizeBackup({ auto: false, keep: 1000 })).toEqual({ auto: false, keep: 60 })
    expect(sanitizeBackup({ keep: 'x' }).keep).toBe(10)
    expect(sanitizeSettings({ backup: { keep: 1 } }).backup.keep).toBe(3)
  })

  it('writes a support report without the library or personal details', () => {
    const text = buildSupportReport({
      generatedAt: new Date('2026-12-21T10:00:00Z'),
      app: { version: '1.0.0', platform: 'win32 x64', electron: '45', chrome: '140', node: '24', schemaVersion: 5 },
      counts: { kits: 2, samples: 30, grooves: 4, songs: 12, setlists: 3, performances: 40 },
      settings: supportSettings(sanitizeSettings({ band: { bass: { on: true } } })),
      backups: { auto: true, keep: 10, newest: '2026-12-20T09:00:00Z', count: 6, lastError: 'EACCES C:\\Users\\pat\\AppData\\backups' },
      recoveredFromBackup: false,
      errors: [{ created_at: '2026-12-20', source: 'main', message: 'Remote failed on 192.168.1.20 for pat@example.com in C:\\Users\\pat\\x' }],
      homeDir: 'C:\\Users\\pat'
    })
    expect(text).toContain('Version         1.0.0')
    expect(text).toContain('songs 12')
    expect(text).toContain('Band            bass')
    expect(text).toContain('~\\AppData\\backups')
    expect(text).toContain('[address]')
    expect(text).toContain('[email]')
    expect(text).not.toContain('pat')
  })
})
