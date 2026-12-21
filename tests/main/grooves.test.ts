import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { LevoraDatabase } from '../../src/main/db/database'
import { GrooveRepository } from '../../src/main/grooves/grooveRepository'
import { builtInGrooveId, builtInGrooves } from '@shared/builtinGrooves'
import { createGroove, parseSteps } from '@shared/groove'

let dir: string
let db: LevoraDatabase
let repo: GrooveRepository

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'levora-grooves-'))
  db = (await LevoraDatabase.open(join(dir, 'levora.db'))).db
  repo = new GrooveRepository(db)
})
afterEach(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

describe('GrooveRepository', () => {
  it('lists the built-in grooves first and protects them', () => {
    const list = repo.list()
    expect(list.slice(0, builtInGrooves().length).map((g) => g.id)).toEqual(builtInGrooves().map((g) => g.id))
    expect(() => repo.delete(builtInGrooveId('4/4', 'worship'))).toThrow()
  })

  it('saves an edited built-in groove as a new groove', () => {
    const builtIn = repo.get(builtInGrooveId('6/8', 'praise'))!
    const saved = repo.save({ ...builtIn, name: 'Our Afro-Gospel' })
    expect(saved.id).not.toBe(builtIn.id)
    expect(repo.get(builtIn.id)!.name).toBe('Afro-Gospel 6/8')
  })

  it('keeps edits across a restart', async () => {
    const g = createGroove('', 'Sunday 4/4', '4/4')
    g.parts.mainA = { bars: 1, tracks: [{ instrument: 'kick', minIntensity: 1, maxIntensity: 5, steps: parseSteps('9.......9.......') }] }
    const saved = repo.save(g)
    repo.save({ ...saved, swing: 0.25 })
    db.close()
    db = (await LevoraDatabase.open(join(dir, 'levora.db'))).db
    const again = new GrooveRepository(db).get(saved.id)!
    expect(again.swing).toBe(0.25)
    expect(again.parts.mainA!.tracks[0].steps[8]).toBe(0.9)
    expect(db.schemaVersion).toBeGreaterThanOrEqual(3)
  })

  it('deletes a saved groove', () => {
    const saved = repo.save(createGroove('', 'Temp', '3/4'))
    repo.delete(saved.id)
    expect(repo.get(saved.id)).toBeNull()
  })
})
