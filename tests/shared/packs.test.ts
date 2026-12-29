import { describe, expect, it } from 'vitest'
import { builtInGrooves } from '@shared/builtinGrooves'
import { parseChordLine } from '@shared/band/harmony'
import { READY } from '@shared/band/handLibrary'
import { PART_IDS, sanitizeGroove, type Groove } from '@shared/groove'
import { builtInKit, sanitizeKit, INSTRUMENT_IDS, type Kit } from '@shared/kit'
import { changedParts, kindOf, missingParts, ownWork, partId, planAdd, planRemove, sanitizePack, sanitizeRecord, type PackRecord } from '@shared/packs/pack'
import { STORE, featured } from '@shared/packs/store'
import { readPackFile, writePackFile } from '@shared/packs/packFile'

const heart = (g: Groove): string => JSON.stringify([g.timeSignature, g.parts.mainA, g.parts.mainB])
const lagos = STORE[0]
const have = (p = lagos) => ({ kits: [builtInKit(), ...structuredClone(p.kits)], grooves: [...builtInGrooves(), ...structuredClone(p.grooves)] })

describe('Levora’s own packs', () => {
  it('has something of every kind and for every mood', () => {
    expect(STORE).toHaveLength(14)
    expect(new Set(STORE.map(kindOf))).toEqual(new Set(['bundle', 'kits', 'grooves', 'keys']))
    expect(new Set(STORE.map((p) => p.mood)).size).toBe(5)
    expect(new Set(STORE.map((p) => p.cover)).size).toBe(STORE.length)
  })
  it('gives every part an id and name of its own', () => {
    const parts = STORE.flatMap((p) => [...p.kits, ...p.grooves, ...p.sounds])
    expect(new Set(parts.map((x) => x.id)).size).toBe(parts.length)
    const names = [...parts, ...builtInGrooves(), ...READY].map((x) => x.name)
    expect(names.filter((n, i) => names.indexOf(n) !== i)).toEqual([])
  })
  it('has grooves unlike each other and unlike the library', () => {
    const all = [...builtInGrooves(), ...STORE.flatMap((p) => p.grooves)].map(heart)
    expect(new Set(all).size).toBe(all.length)
    for (const g of STORE.flatMap((p) => p.grooves)) for (const part of PART_IDS) expect(g.parts[part]?.tracks.length, `${g.name} ${part}`).toBeGreaterThan(0)
  })
  it('has kits that sound clearly different from the built-in one and each other', () => {
    const kits = STORE.flatMap((p) => p.kits)
    const core = ['kick', 'snare', 'hatClosed', 'tomFloor'] as const
    const apart = (a: Kit, b: Kit): number => core.reduce((n, i) => n + Math.abs(a.instruments[i].tune - b.instruments[i].tune) + 8 * Math.abs(a.instruments[i].decay - b.instruments[i].decay) + 4 * Math.abs(a.instruments[i].volume - b.instruments[i].volume), 0)
    const close: string[] = []
    ;[builtInKit(), ...kits].forEach((a, i, all) => all.slice(i + 1).forEach((b) => { if (apart(a, b) < 5) close.push(`${a.name} / ${b.name} ${apart(a, b).toFixed(1)}`) }))
    expect(close).toEqual([])
  })
  it('has chords the band can read for every bar', () => {
    for (const p of STORE) {
      const bars = parseChordLine(p.chords)
      expect(bars, p.name).toHaveLength(p.chords.split('|').length)
      expect(bars.every((b) => b.length), p.name).toBe(true)
    }
  })
  it('stays the same when saved and read back', () => {
    for (const p of STORE) expect(sanitizePack(JSON.parse(JSON.stringify(p)))).toEqual(p)
  })
  it('puts Christmas in the window in December only', () => {
    expect(featured(new Date(2026, 11, 28)).name).toBe('Christmas Night')
    for (let w = 0; w < 20; w++) expect(featured(new Date(2027, 0, 1 + w * 7)).mood).not.toBe('Christmas')
  })
})

describe('Adding and removing', () => {
  it('removes everything it brought, and nothing else', () => {
    const plan = planRemove(lagos, have())
    expect(plan.kits).toHaveLength(1)
    expect(plan.grooves).toHaveLength(3)
    expect(plan.kept).toEqual([])
  })
  it('never removes or overwrites a part that was changed', () => {
    const h = have()
    h.kits[1].instruments.kick.tune = -6
    h.grooves.at(-1)!.bpm = 90
    const mine = [h.kits[1].id, h.grooves.at(-1)!.id]
    expect(changedParts(lagos, h)).toEqual(mine)
    expect(planRemove(lagos, h).kits).toEqual([])
    expect(planRemove(lagos, h).grooves).toHaveLength(2)
    const again = planAdd(lagos, h, lagos)
    expect(again.kits).toEqual([])
    expect(again.grooves.map((g) => g.id)).not.toContain(mine[1])
    expect(planAdd(lagos, h, null).kept).toEqual(mine)
  })
  it('puts back a part that was deleted', () => {
    const h = have()
    const [gone] = h.grooves.splice(-1)
    expect(missingParts(lagos, h)).toEqual([gone.id])
    expect(planAdd(lagos, h, lagos).grooves.map((g) => g.id)).toContain(gone.id)
  })
  it('brings a newer version in over the old one', () => {
    const next = structuredClone(lagos)
    next.version = 2
    next.grooves[0].bpm = 150
    next.grooves.pop()
    const plan = planAdd(next, have(), lagos)
    expect(plan.kept).toEqual([])
    expect(plan.grooves[0].bpm).toBe(150)
    expect(plan.drop.grooves.map((g) => g.id)).toEqual([lagos.grooves[2].id])
  })
  it('knows what was made here', () => {
    const h = have()
    h.grooves.at(-1)!.name = 'Ours now'
    h.kits.push(sanitizeKit({ ...builtInKit(), id: 'own', name: 'Our kit' }))
    const records: PackRecord[] = [{ id: lagos.id, state: 'added', pack: lagos, brought: [], at: '' }]
    const own = ownWork(h, records)
    expect(own.kits.map((k) => k.name)).toEqual(['Our kit'])
    expect(own.grooves.map((g) => g.name)).toEqual(['Ours now'])
  })
})

describe('Pack files', () => {
  const wav = new Uint8Array(100_003).map((_, i) => (i * 31) % 251).buffer
  const id = async () => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new Uint8Array(wav)))].map((b) => b.toString(16).padStart(2, '0')).join('')
  const made = async () => {
    const sampleId = await id()
    const kit = { ...builtInKit(), id: 'own', name: 'Our kit' }
    kit.instruments.kick.layers = [{ maxVelocity: 1, samples: [{ sampleId, name: 'Kick' }] }]
    return sanitizePack({ id: 'church-1', name: 'Our Church', maker: 'Grace', mood: 'Worship', kits: [kit], grooves: [builtInGrooves()[3]], sounds: [{ name: 'Glow', scene: READY[0].scene }] })
  }
  const read = async () => ({ name: 'Kick', bytes: wav })

  it('carries kits, recordings, grooves and sounds to another computer', async () => {
    const pack = await made()
    const back = await readPackFile(await writePackFile(pack, read))
    expect(back.pack).toEqual(pack)
    expect(back.samples).toHaveLength(1)
    expect(new Uint8Array(back.samples[0].bytes)).toEqual(new Uint8Array(wav))
    expect(back.pack.kits[0].id).toBe(partId('church-1', 'own'))
  })
  it('carries the maker’s own keys sounds, and only the ones it plays', async () => {
    const tone = (id: string) => ({ id, name: 'Our choir', made: '2026-12-28', takes: [{ midi: 60, rate: 48000, data: [new Float32Array(4800).map((_, i) => Math.sin(i / 20) / 3)] }] })
    const scene = structuredClone(READY[0].scene)
    scene.layers[0] = { ...(scene.layers.find(Boolean)!), sound: 'own:h-1' }
    const pack = sanitizePack({ id: 'choir', name: 'Choir', sounds: [{ name: 'Choir pad', scene }], voices: [{ id: 'own:h-1', name: 'Our choir' }, { id: 'own:h-2', name: 'Not played' }] })
    expect(pack.voices).toEqual([{ id: 'own:h-1', name: 'Our choir' }])
    const text = await writePackFile(pack, read, [tone('own:h-2'), tone('own:h-1')])
    const back = await readPackFile(text)
    expect(back.pack).toEqual(pack)
    expect(back.voices.map((v) => [v.id, v.pack])).toEqual([['own:h-1', 'choir']])
    expect(back.voices[0].takes[0].data[0][31]).toBeCloseTo(Math.sin(31 / 20) / 3, 4)

    await expect(writePackFile(pack, read, [])).rejects.toThrow('“Our choir” is no longer on this computer')
    const file = JSON.parse(text)
    await expect(readPackFile(JSON.stringify({ ...file, voices: undefined }))).rejects.toThrow('missing')
    file.voices[0].sound.takes[0].midi = 61
    await expect(readPackFile(JSON.stringify(file))).rejects.toThrow('damaged')
    // Named without its recording, the layer would be silent, so it goes.
    expect(sanitizePack({ id: 'x', sounds: [{ name: 'A', scene }] }).sounds.flatMap((s) => s.scene.layers).some((l) => l?.sound === 'own:h-1')).toBe(false)
  })
  it('refuses damaged, empty, foreign and pretending files', async () => {
    const file = JSON.parse(await writePackFile(await made(), read))
    const open = (change: object): Promise<unknown> => readPackFile(JSON.stringify({ ...file, ...change }))
    await expect(readPackFile('hello')).rejects.toThrow('not a Levora pack')
    await expect(readPackFile('null')).rejects.toThrow('not a Levora pack')
    await expect(open({ format: 'levora-kit' })).rejects.toThrow('not a Levora pack')
    await expect(open({ version: 2 })).rejects.toThrow('newer version')
    await expect(open({ samples: [] })).rejects.toThrow('missing')
    await expect(open({ samples: [{ ...file.samples[0], data: btoa('other') }] })).rejects.toThrow('damaged')
    await expect(open({ pack: { ...file.pack, id: 'levora-lagos-high-praise' } })).rejects.toThrow('own packs')
    await expect(open({ pack: { id: 'x', name: 'Nothing' } })).rejects.toThrow('empty')
  })
  it('keeps every part of a file inside its own pack', () => {
    const g = builtInGrooves()[0]
    const p = sanitizePack({ id: 'sneaky', grooves: [{ ...g, id: 'builtin:4-4-worship' }, { ...g, id: 'pack:levora-lagos-high-praise:owambe-sunday' }, { ...g, id: '../x' }] })
    expect(p.grooves.every((x) => x.id.startsWith('pack:sneaky:'))).toBe(true)
    expect(new Set(p.grooves.map((x) => x.id)).size).toBe(3)
    expect(() => sanitizePack({ name: 'No id' })).toThrow()
    expect(sanitizeRecord({ pack: p, brought: ['x', 'a'.repeat(64)] }).brought).toHaveLength(1)
    expect(INSTRUMENT_IDS.length).toBe(16)
    expect(sanitizeGroove(p.grooves[0])).toEqual({ ...p.grooves[0], updatedAt: undefined })
  })
})
