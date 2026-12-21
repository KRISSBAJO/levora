import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { LevoraDatabase } from '../../src/main/db/database'
import { SampleStore } from '../../src/main/kits/sampleStore'
import { KitRepository } from '../../src/main/kits/kitRepository'
import { buildKitPackage, parseKitPackage } from '../../src/main/kits/kitPackage'
import { BUILT_IN_KIT_ID, createKit } from '@shared/kit'
import { makeWav } from '../wavFixture'

let dir: string
let db: LevoraDatabase
let store: SampleStore
let kits: KitRepository

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'levora-kits-'))
  db = (await LevoraDatabase.open(join(dir, 'levora.db'))).db
  store = new SampleStore(db, join(dir, 'samples'))
  kits = new KitRepository(db)
})
afterEach(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

describe('SampleStore', () => {
  it('stores a WAV under its hash and reads it back', () => {
    const wav = makeWav({ frames: 24000 })
    const info = store.import('Snare Hard.wav', wav)
    expect(info.id).toMatch(/^[a-f0-9]{64}$/)
    expect(info.name).toBe('Snare Hard')
    expect(info.durationSeconds).toBeCloseTo(0.5)
    expect(Buffer.from(store.read(info.id)).equals(Buffer.from(wav))).toBe(true)
    expect(store.list()).toHaveLength(1)
  })

  it('keeps one copy of the same file', () => {
    const wav = makeWav()
    store.import('a.wav', wav)
    store.import('b.wav', wav)
    expect(store.list()).toHaveLength(1)
    expect(readdirSync(join(dir, 'samples'))).toHaveLength(1)
  })

  it('refuses a file that is not a WAV, and stores nothing', () => {
    expect(() => store.import('song.mp3', new TextEncoder().encode('x'.repeat(100)))).toThrow(/Not a WAV/)
    expect(store.list()).toHaveLength(0)
  })

  it('deletes the file and the record', () => {
    const info = store.import('a.wav', makeWav())
    store.delete(info.id)
    expect(store.get(info.id)).toBeNull()
    expect(existsSync(join(dir, 'samples', `${info.id}.wav`))).toBe(false)
  })

  it('never touches paths outside the library', () => {
    expect(() => store.read('../../levora')).toThrow(/Invalid sample id/)
  })
})

describe('KitRepository', () => {
  it('always lists the built-in kit first and protects it', () => {
    expect(kits.list()[0].id).toBe(BUILT_IN_KIT_ID)
    expect(() => kits.delete(BUILT_IN_KIT_ID)).toThrow()
  })

  it('saves a built-in edit as a new kit', () => {
    const saved = kits.save({ ...createKit(BUILT_IN_KIT_ID, 'Edited'), id: BUILT_IN_KIT_ID })
    expect(saved.id).not.toBe(BUILT_IN_KIT_ID)
    expect(kits.list()).toHaveLength(2)
  })

  it('updates a kit in place and survives a restart', async () => {
    const kit = kits.save(createKit('', 'Sunday'))
    kits.save({ ...kit, name: 'Sunday morning' })
    db.close()
    db = (await LevoraDatabase.open(join(dir, 'levora.db'))).db
    const again = new KitRepository(db).list()
    expect(again.map((k) => k.name)).toEqual(['Levora Studio (built-in)', 'Sunday morning'])
  })

  it('knows which kits use a sample', () => {
    const s = store.import('k.wav', makeWav())
    const kit = createKit('', 'With kick')
    kit.instruments.kick.layers = [{ maxVelocity: 1, samples: [{ sampleId: s.id, name: 'k' }] }]
    kits.save(kit)
    expect(kits.kitsUsingSample(s.id)).toEqual(['With kick'])
  })
})

describe('.levorakit package', () => {
  function kitWithSamples() {
    const soft = store.import('soft.wav', makeWav({ seed: 1 }))
    const hard = store.import('hard.wav', makeWav({ seed: 2 }))
    const kit = createKit('k', 'Travel kit')
    kit.instruments.snare = {
      ...kit.instruments.snare,
      tune: -2,
      layers: [
        { maxVelocity: 0.5, samples: [{ sampleId: soft.id, name: 'soft' }] },
        { maxVelocity: 1, samples: [{ sampleId: hard.id, name: 'hard' }] }
      ]
    }
    return kits.save(kit)
  }
  const reader = (id: string) => ({ name: store.get(id)!.name, bytes: store.read(id) })

  it('round-trips a kit with its samples', () => {
    const kit = kitWithSamples()
    const parsed = parseKitPackage(buildKitPackage(kit, reader))
    expect(parsed.kit.name).toBe('Travel kit')
    expect(parsed.kit.instruments.snare.tune).toBe(-2)
    expect(parsed.samples).toHaveLength(2)
    for (const s of parsed.samples) expect(Buffer.from(s.bytes).equals(Buffer.from(store.read(s.id)))).toBe(true)
  })

  it('rejects a tampered sample', () => {
    const text = buildKitPackage(kitWithSamples(), reader)
    const file = JSON.parse(text)
    file.samples[0].data = Buffer.from(makeWav({ seed: 9 })).toString('base64')
    expect(() => parseKitPackage(JSON.stringify(file))).toThrow(/damaged/)
  })

  it('rejects a package with a missing sample or the wrong format', () => {
    const file = JSON.parse(buildKitPackage(kitWithSamples(), reader))
    file.samples.pop()
    expect(() => parseKitPackage(JSON.stringify(file))).toThrow(/missing 1 sample/)
    expect(() => parseKitPackage('{"format":"other"}')).toThrow(/not a Levora kit/)
    expect(() => parseKitPackage('not json')).toThrow(/not a Levora kit/)
  })
})
