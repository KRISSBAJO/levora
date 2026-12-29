import { describe, expect, it } from 'vitest'
import { READY, SHELVES } from '../../src/shared/band/handLibrary'
import { bankFor, freshPanel, hasOwn, ownScenes, readPanel, withBank } from '../../src/shared/band/handPanel'
import { MOVES, PATTERNS, moveAt, patternNotes, type PatternId } from '../../src/shared/band/handPlay'

const chord = [67, 60, 64].map((midi) => ({ midi, velocity: 0.8 }))
const bar = (id: PatternId, compound = false, held = chord): number[][] => Array.from({ length: compound ? 12 : 16 }, (_, s) => patternNotes(id, s, compound, held).map((n) => n.midi))

describe('patterns', () => {
  it('each plays its own line from the held chord', () => {
    expect(bar('ripple').slice(0, 5).flat()).toEqual([60, 64, 67, 60, 64])
    expect(bar('fall').slice(0, 4).flat()).toEqual([67, 64, 60, 67])
    expect(bar('wave').slice(0, 6).flat()).toEqual([60, 64, 67, 64, 60, 64])
    expect(bar('roll').flat()).toEqual([60, 64, 67, 64, 60, 64, 67, 64])
    expect(bar('octaves').flat()).toEqual([60, 72, 60, 72, 60, 72, 60, 72])
    expect(bar('bounce').map((n) => n.length)).toEqual([0, 0, 3, 0, 0, 0, 3, 0, 0, 0, 3, 0, 0, 0, 3, 0])
    const lines = PATTERNS.map((p) => JSON.stringify(bar(p.id)))
    expect(new Set(lines).size).toBe(PATTERNS.length)
  })
  it('works with one key, none, and in threes, always within the held notes', () => {
    for (const { id } of PATTERNS) {
      for (const compound of [false, true]) {
        expect(bar(id, compound, []).flat()).toEqual([])
        expect(bar(id, compound, [chord[0]]).flat().every((m) => m % 12 === 7)).toBe(true)
        expect(bar(id, compound).flat().every((m) => [0, 4, 7].includes(m % 12))).toBe(true)
        if (id !== 'hold') expect(bar(id, compound).flat().length).toBeGreaterThan(1)
      }
    }
  })
  it('the same key held twice sounds once', () => {
    expect(patternNotes('pulse', 0, false, [...chord, ...chord])).toHaveLength(3)
  })
})

describe('movement', () => {
  it('stays in range and repeats every two bars', () => {
    for (const { id } of MOVES) for (const [per, compound] of [[4, false], [3, false], [6, true]] as const) {
      for (let at = 0; at < per * 2; at += 0.25) {
        const m = moveAt(id, at, per, compound)
        expect(m.gain).toBeGreaterThanOrEqual(0.04)
        expect(m.gain).toBeLessThanOrEqual(1)
        expect(m.open >= 0 && m.open <= 1 && Math.abs(m.pan) <= 0.8).toBe(true)
        expect(moveAt(id, at + per * 2, per, compound).gain).toBeCloseTo(m.gain, 3)
      }
    }
  })
  it('Pump dips on the beat', () => {
    expect(moveAt('pulse', 1, 4, false).gain).toBeLessThan(0.25)
    expect(moveAt('pulse', 1.8, 4, false).gain).toBe(1)
    expect(moveAt('pulse', 1, 6, true).gain).toBeGreaterThan(0.4) // the beat is every three
  })
})

describe('sounds', () => {
  it('has 38 ready to play, all different, on every shelf', () => {
    expect(READY).toHaveLength(39)
    for (const key of ['id', 'name'] as const) expect(new Set(READY.map((s) => s[key])).size).toBe(39)
    expect(new Set(READY.map((s) => JSON.stringify(s.scene.layers))).size).toBe(39)
    expect(READY[0].scene.layers.filter(Boolean).map((l) => l!.sound)).toEqual(['concert'])
    for (const s of SHELVES) expect(READY.filter((r) => r.shelf === s).length).toBeGreaterThanOrEqual(4)
    // Something sounds in both hands even with the knob down.
    for (const r of READY) for (const hand of ['low', 'high']) expect(r.scene.layers.some((l) => l && !l.rise && (l.zone === 'all' || l.zone === hand)), r.name).toBe(true)
  })
  it('keeps every ready sound, saved ones and song scenes through a save', () => {
    let p = freshPanel()
    p.mine = READY.map((r) => ({ id: r.id, name: r.name, scene: r.scene }))
    p = ownScenes(p, 'Township Glory', true)
    expect(readPanel(JSON.parse(JSON.stringify(p)))).toEqual(p)
  })
})

describe('scenes for one song', () => {
  it('changes only that song, and turning it off keeps them', () => {
    const next = READY[3].scene
    let p = ownScenes(freshPanel(), 'A', true)
    p = withBank(p, 'A', (b) => ({ scene: 'finish', scenes: { ...b.scenes, finish: next } }))
    expect(bankFor(p, 'A').scenes.finish).toEqual(next)
    expect(bankFor(p, 'B')).toMatchObject({ scene: 'verse', scenes: freshPanel().scenes })
    p = ownScenes(p, 'A', false)
    expect(bankFor(p, 'A').scenes.finish).toEqual(freshPanel().scenes.finish)
    expect(bankFor(ownScenes(p, 'A', true), 'A').scenes.finish).toEqual(next)
  })
  it('is not fooled by an odd title', () => {
    expect(hasOwn(freshPanel(), 'constructor')).toBe(false)
    expect(hasOwn(freshPanel(), '')).toBe(false)
  })
})
