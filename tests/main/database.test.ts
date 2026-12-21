import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { LevoraDatabase } from '../../src/main/db/database'
import { MIGRATIONS } from '../../src/main/db/migrations'
import { ErrorLogRepository, SettingsRepository } from '../../src/main/db/repositories'
import { DEFAULT_SETTINGS } from '@shared/types'

let dir: string
let file: string

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'levora-db-'))
  file = join(dir, 'levora.db')
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

describe('LevoraDatabase', () => {
  it('creates the file and runs every migration', async () => {
    const { db, recoveredFromBackup } = await LevoraDatabase.open(file)
    expect(recoveredFromBackup).toBe(false)
    expect(existsSync(file)).toBe(true)
    expect(db.schemaVersion).toBe(MIGRATIONS[MIGRATIONS.length - 1].version)
    db.close()
  })

  it('persists data across restarts', async () => {
    const first = await LevoraDatabase.open(file)
    new SettingsRepository(first.db).update({ theme: 'light', defaultTempo: 118 })
    first.db.close()

    const second = await LevoraDatabase.open(file)
    const settings = new SettingsRepository(second.db).get()
    expect(settings.theme).toBe('light')
    expect(settings.defaultTempo).toBe(118)
    second.db.close()
  })

  it('leaves no temp file after saving', async () => {
    const { db } = await LevoraDatabase.open(file)
    new SettingsRepository(db).update({ theme: 'system' })
    db.saveNow()
    db.close()
    expect(readdirSync(dir).filter((f) => f.endsWith('.tmp'))).toEqual([])
  })

  it('recovers from the backup when the main file is corrupt', async () => {
    const a = await LevoraDatabase.open(file)
    new SettingsRepository(a.db).update({ defaultTempo: 132 })
    a.db.saveNow() // writes the file; the previous version becomes .bak
    new SettingsRepository(a.db).update({ defaultTempo: 140 })
    a.db.close()

    writeFileSync(file, 'this is not a database')
    const b = await LevoraDatabase.open(file)
    expect(b.recoveredFromBackup).toBe(true)
    // The backup holds the save before the last one.
    expect(new SettingsRepository(b.db).get().defaultTempo).toBe(132)
    b.db.close()
  })

  it('quarantines an unreadable file with no backup and starts fresh', async () => {
    writeFileSync(file, 'garbage')
    const { db, recoveredFromBackup } = await LevoraDatabase.open(file)
    expect(recoveredFromBackup).toBe(false)
    expect(readdirSync(dir).some((f) => f.includes('.corrupt-'))).toBe(true)
    expect(new SettingsRepository(db).get()).toEqual(DEFAULT_SETTINGS)
    db.close()
  })

  it('works in memory when no path is given', async () => {
    const { db } = await LevoraDatabase.open(null)
    new SettingsRepository(db).update({ theme: 'light' })
    expect(new SettingsRepository(db).get().theme).toBe('light')
    db.close()
  })
})

describe('SettingsRepository', () => {
  it('ignores invalid values and corrupt rows', async () => {
    const { db } = await LevoraDatabase.open(null)
    const repo = new SettingsRepository(db)
    repo.update({ theme: 'neon' as never, defaultTempo: 90 })
    db.run("INSERT OR REPLACE INTO settings (key, value) VALUES ('sidebarExpanded', '{broken')")
    const s = repo.get()
    expect(s.theme).toBe(DEFAULT_SETTINGS.theme)
    expect(s.defaultTempo).toBe(90)
    expect(s.sidebarExpanded).toBe(DEFAULT_SETTINGS.sidebarExpanded)
    expect(repo.reset()).toEqual(DEFAULT_SETTINGS)
    expect(repo.get()).toEqual(DEFAULT_SETTINGS)
    db.close()
  })
})

describe('ErrorLogRepository', () => {
  it('records errors and caps the log size', async () => {
    const { db } = await LevoraDatabase.open(null)
    const log = new ErrorLogRepository(db)
    for (let i = 0; i < 510; i++) log.add({ source: 'renderer', message: `e${i}` })
    expect(db.scalar<number>('SELECT COUNT(*) FROM error_log')).toBe(500)
    expect(log.recent(1)[0].message).toBe('e509')
    db.close()
  })
})
