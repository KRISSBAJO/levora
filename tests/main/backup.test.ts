import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { LevoraDatabase } from '../../src/main/db/database'
import { SettingsRepository } from '../../src/main/db/repositories'
import { SampleStore } from '../../src/main/kits/sampleStore'
import { LibraryRepository } from '../../src/main/library/libraryRepository'
import { BackupService } from '../../src/main/backup/backupService'
import { backupFileName } from '@shared/backup'
import { makeWav } from '../wavFixture'
import { MIGRATIONS } from '../../src/main/db/migrations'

const SCHEMA = MIGRATIONS[MIGRATIONS.length - 1].version

let dir: string
let db: LevoraDatabase | null
let clock: Date

const paths = () => ({ databasePath: join(dir, 'levora.db'), samplesDir: join(dir, 'samples'), folder: join(dir, 'backups'), deskPath: join(dir, 'desk.restore') })
const service = () => new BackupService({ ...paths(), database: () => db, appVersion: '1.2.3', now: () => clock })

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'levora-backup-'))
  db = (await LevoraDatabase.open(paths().databasePath)).db
  clock = new Date(2026, 11, 21, 9, 30, 0)
})
afterEach(() => {
  db?.close()
  rmSync(dir, { recursive: true, force: true })
})

async function fillLibrary(): Promise<string> {
  const sample = new SampleStore(db!, paths().samplesDir).import('kick.wav', makeWav({ seed: 3 }))
  const library = new LibraryRepository(db!)
  library.save('song', { title: 'Way Maker', tempo: 68 })
  library.save('song', { title: 'Holy Forever', tempo: 72 })
  new SettingsRepository(db!).update({ defaultTempo: 99 })
  db!.saveNow()
  return sample.id
}

describe('Backups', () => {
  it('backs up the whole library and restores it after it is lost', async () => {
    const sampleId = await fillLibrary()
    const backups = service()
    const file = join(dir, 'church.levorabackup')
    backups.writeTo(file)

    // Disaster: the library and its sounds are gone.
    db!.close()
    db = null
    rmSync(paths().databasePath)
    rmSync(paths().databasePath + '.bak', { force: true })
    rmSync(paths().samplesDir, { recursive: true })

    const { token, summary } = await backups.check(readFileSync(file, 'utf8'), SCHEMA)
    expect(summary).toMatchObject({ appVersion: '1.2.3', reason: 'manual', counts: { songs: 2, samples: 1, kits: 0 } })
    backups.install(backups.take(token))

    db = (await LevoraDatabase.open(paths().databasePath)).db
    expect(new LibraryRepository(db).list('song').map((s) => s.title).sort()).toEqual(['Holy Forever', 'Way Maker'])
    expect(new SettingsRepository(db).get().defaultTempo).toBe(99)
    expect(existsSync(join(paths().samplesDir, `${sampleId}.wav`))).toBe(true)
  })

  it('carries parts, own sounds and scenes, and leaves them waiting for the window', async () => {
    await fillLibrary()
    const backups = service()
    const desk = JSON.stringify({
      local: { 'levora.keysStudio': JSON.stringify({ mine: [{}, {}] }), 'levora.operator.someone': 'secret' },
      parts: [{ id: 'p1' }],
      sounds: []
    })
    const text = backups.build('manual', desk)
    const { token, summary } = await backups.check(text, SCHEMA)
    expect(summary.desk).toEqual({ parts: 1, sounds: 0, scenes: 2 })
    db!.close()
    db = null
    expect(backups.waitingDesk()).toBeNull()
    backups.install(backups.take(token))
    expect(backups.waitingDesk()).toBe(desk)
    backups.clearWaitingDesk()
    expect(backups.waitingDesk()).toBeNull()

    const bad = JSON.parse(text)
    bad.desk.data = bad.desk.data.replace('p1', 'p2')
    await expect(backups.check(JSON.stringify(bad), SCHEMA)).rejects.toThrow('parts and sounds in this backup are damaged')
    // One from before Levora saved them still restores, and touches nothing here.
    delete bad.desk
    const old = await backups.check(JSON.stringify(bad), SCHEMA)
    expect(old.summary.desk).toBeNull()
    backups.install(backups.take(old.token))
    expect(backups.waitingDesk()).toBeNull()
  })

  it('refuses a damaged or foreign file before anything changes', async () => {
    await fillLibrary()
    const backups = service()
    const good = JSON.parse(backups.build('manual'))
    await expect(backups.check('{"hello":1}', SCHEMA)).rejects.toThrow('not a Levora backup')
    await expect(backups.check('not json', SCHEMA)).rejects.toThrow('not a Levora backup')
    await expect(backups.check(JSON.stringify({ ...good, version: 2 }), SCHEMA)).rejects.toThrow('newer version')

    const bytes = Buffer.from(good.database.data, 'base64')
    bytes[200] ^= 0xff
    await expect(backups.check(JSON.stringify({ ...good, database: { ...good.database, data: bytes.toString('base64') } }), SCHEMA)).rejects.toThrow('damaged')

    const sound = Buffer.from(good.samples[0].data, 'base64')
    sound[60] ^= 0xff
    const badSound = { ...good, samples: [{ ...good.samples[0], data: sound.toString('base64') }] }
    await expect(backups.check(JSON.stringify(badSound), SCHEMA)).rejects.toThrow('sound in this backup is damaged')

    // A library from a newer Levora is not put under an older one.
    await expect(backups.check(JSON.stringify(good), 4)).rejects.toThrow('newer version')
  })

  it('only restores a backup that was checked, once', async () => {
    const backups = service()
    const { token } = await backups.check(backups.build('manual'), SCHEMA)
    expect(() => backups.take('made-up')).toThrow('Choose the backup again')
    backups.take(token)
    expect(() => backups.take(token)).toThrow('Choose the backup again')
    // The open library is never overwritten.
    const again = await backups.check(backups.build('manual'), SCHEMA)
    expect(() => backups.install(backups.take(again.token))).toThrow('Close the library')
  })

  it('keeps a set number of automatic backups in the folder', async () => {
    const backups = service()
    for (let day = 0; day < 5; day++) {
      clock = new Date(2026, 11, 10 + day, 9, 0, 0)
      backups.writeToFolder('automatic', 3)
    }
    clock = new Date(2026, 11, 20, 9, 0, 0)
    backups.writeToFolder('before-restore', 3)
    writeFileSync(join(paths().folder, backupFileName(new Date(2026, 0, 1), 'manual')), '{}')
    writeFileSync(join(paths().folder, 'notes.txt'), 'mine')

    const list = backups.list()
    expect(list.map((b) => b.reason)).toEqual(['before-restore', 'automatic', 'automatic', 'automatic', 'manual'])
    expect(list[1].createdAt).toBe(new Date(2026, 11, 14, 9, 0, 0).toISOString())
    expect(readdirSync(paths().folder)).toContain('notes.txt')
    expect(() => backups.readEntry('../levora.db')).toThrow('Unknown backup')
  })
})
