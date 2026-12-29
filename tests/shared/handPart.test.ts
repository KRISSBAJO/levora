import { describe, expect, it } from 'vitest'
import { PartBook, Whereabouts, hasOwnSounds, partShift, readPart, type HandPart } from '../../src/shared/band/handPart'
import { Pickup, freshScene, newLayer, readPanel } from '../../src/shared/band/handPanel'

const at = (section: number, visit: number, bar: number, beat: number, midi = 60) => ({ section, visit, bar, beat, midi, length: 1, velocity: 0.7, scene: 0 })
const part = (more: Partial<HandPart> = {}): HandPart => ({ id: 'p', name: 'Take 1', made: '2026-01-01', song: 'A', withBand: true, bars: 2, perBar: 4, bpm: 72, tonic: 0, split: 60, level: 1, scenes: [freshScene('verse')], notes: [at(0, 0, 1, 0)], moves: [], given: false, ...more })

describe('A recorded part', () => {
  it('knows the first chorus from the second', () => {
    const w = new Whereabouts()
    expect([[0, 1], [0, 2], [1, 1], [0, 1], [0, 1], [0, 2], [0, 1]].map(([s, b]) => w.at(s, b).visit)).toEqual([0, 0, 0, 1, 1, 1, 2])
  })
  it('follows the sections, and repeats the last time through when there are more', () => {
    const book = new PartBook(part({ notes: [at(0, 0, 1, 0, 60), at(1, 0, 1, 1.5, 62), at(1, 1, 1, 1.5, 64)] }))
    const got = (section: number, visit: number, beat: number) => book.beat({ section, visit, bar: 1 }, 9, beat).notes.map((n) => n.midi)
    expect(got(0, 3, 1)).toEqual([60])
    expect(got(1, 0, 2)).toEqual([62])
    expect(got(1, 1, 2)).toEqual([64])
    expect(got(1, 5, 2)).toEqual([64])
    expect(got(1, 0, 1)).toEqual([])
  })
  it('goes round when it was played alone', () => {
    const book = new PartBook(part({ withBand: false, notes: [at(-1, 0, 2, 0, 65)] }))
    expect([1, 2, 3, 4].map((bar) => book.beat({ section: 4, visit: 1, bar: 1 }, bar, 1).notes.length)).toEqual([0, 1, 0, 1])
  })
  it('moves to a new key the short way', () => {
    expect([partShift(0, 2), partShift(0, 11), partShift(9, 0), partShift(null, 4)]).toEqual([2, -1, 3, 0])
  })
  it('reads back what was saved and drops what is damaged', () => {
    const p = part()
    expect(readPart(JSON.parse(JSON.stringify(p)))).toEqual(p)
    expect(readPart({ ...p, notes: [at(0, 0, 1, 0), { midi: 900 }, null] })!.notes).toHaveLength(1)
    for (const bad of [null, {}, { ...p, notes: [] }, { ...p, scenes: [] }]) expect(readPart(bad)).toBeNull()
  })
  it('tells sounds that only this computer has', () => {
    expect(hasOwnSounds({ knob: 1, layers: [newLayer('piano'), null] })).toBe(false)
    expect(hasOwnSounds({ knob: 1, layers: [null, newLayer('own:d-1')] })).toBe(true)
  })
})

describe('Faders on a keyboard', () => {
  it('waits until the fader reaches the sound, then holds on', () => {
    const p = new Pickup()
    expect(p.move('a', 0.1, 0.8, 0)).toBeNull()
    expect(p.waiting('a')).toBe(0.1)
    expect(p.move('a', 0.5, 0.8, 100)).toBeNull()
    expect(p.move('a', 0.9, 0.8, 200)).toBe(0.9)
    expect(p.waiting('a')).toBeNull()
    expect(p.move('a', 0.3, 0.9, 5000)).toBe(0.3)
    // Changed on the screen: it waits again.
    expect(p.move('a', 0.35, 0.9, 9000)).toBeNull()
  })
  it('remembers what it learned and drops nonsense', () => {
    const got = readPanel({ controls: { faders: [{ channel: 1, number: 20 }, { channel: 99, number: 3 }, 'x'], knobs: 5, turns: 'space' } }).controls
    expect(got).toEqual({ faders: [{ channel: 1, number: 20 }], knobs: [], turns: 'space' })
  })
})
