import { describe, expect, it } from 'vitest'
import { OPEN, RHYTHMS, SOUNDS, beatOf, easyCapo, freshPanel, notesOf, placeFor, readPanel, shapeFor, soloNotes, stroke } from '../../src/shared/band/guitar'
import { parseChord } from '../../src/shared/band/harmony'

const hold = (name: string, capo = 0): string => shapeFor(parseChord(name)!, capo).map((f) => f ?? 'x').join('')

describe('guitar chord shapes', () => {
  it.each([['E', '022100'], ['Em', '022000'], ['A', 'x02220'], ['Am', 'x02210'], ['D', 'xx0232'], ['Dm', 'xx0231'], ['C', 'x32010'], ['G', '320003'], ['F', '133211'], ['Bm', 'x24432'], ['F#m', '244222'], ['B', 'x24442'], ['Bb', 'x13331'], ['G/B', 'x20033'], ['D/F#', '200232']])('holds %s the way it is taught', (name, shape) => {
    expect(hold(name)).toBe(shape)
  })
  it('sounds every chord with the right notes and the right bass', () => {
    for (const root of ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B']) {
      for (const kind of ['', 'm', '7', 'm7', 'maj7', 'sus4', 'sus2', 'dim', '5', '/E', '/G', '/B']) {
        const chord = parseChord(root + kind)!
        for (const capo of [0, 3]) {
          const notes = notesOf(shapeFor(chord, capo), capo).filter((n): n is number => n !== null)
          expect(notes.length, root + kind).toBeGreaterThanOrEqual(4)
          expect(notes[0] % 12, root + kind).toBe(chord.bass)
          const right = [...chord.intervals.map((i) => (chord.root + i) % 12), chord.bass]
          expect(notes.every((n) => right.includes(n % 12)), root + kind).toBe(true)
          expect(notes.some((n) => n % 12 === chord.root), root + kind).toBe(true)
        }
      }
    }
  })
  it('uses the shapes of G when a capo makes that possible', () => {
    expect(easyCapo(7)).toBe(0)
    expect(easyCapo(8)).toBe(1)
    expect(hold('Bb', 3)).toBe('320003')
  })
})
describe('strumming', () => {
  it('goes down from the bass and up from the thin strings', () => {
    const g = shapeFor(parseChord('G')!)
    expect(stroke('D', g).map((p) => p.string)).toEqual([0, 1, 2, 3, 4, 5])
    expect(stroke('U', g).map((p) => p.string)).toEqual([5, 4, 3, 2])
    expect(stroke('B', shapeFor(parseChord('D')!))[0].string).toBe(2)
    expect(stroke('X', g).every((p) => p.mute === 2)).toBe(true)
  })
  it('has every pattern fill a bar of four and of six', () => {
    for (const r of RHYTHMS.slice(1)) {
      expect([1, 2, 3, 4].flatMap((b) => beatOf(r.id, b, false)).length).toBeGreaterThan(0)
      expect(r.six).toHaveLength(6)
      expect(r.beats.every((b) => b.length === 4)).toBe(true)
    }
  })
})
describe('the rest of the neck', () => {
  it('finds a free string for each note of a keyboard chord', () => {
    const busy = new Set<number>()
    for (const m of [48, 52, 55, 60]) {
      const at = placeFor(m, 0, busy)!
      expect(OPEN[at.string] + at.fret).toBe(m)
      expect(busy.has(at.string)).toBe(false)
      busy.add(at.string)
    }
    expect(placeFor(30, 0, busy)).toBeNull()
  })
  it('gives only safe notes to solo on', () => expect(soloNotes(0).map((m) => m % 12).every((p) => [0, 2, 4, 7, 9].includes(p))).toBe(true))
  it('reads back what was kept, and puts right what cannot be read', () => {
    const p = { ...freshPanel(), sound: 'spanish', setup: SOUNDS.find((s) => s.id === 'spanish')!.setup, capo: 4 }
    expect(readPanel(JSON.parse(JSON.stringify(p)))).toEqual(p)
    expect(readPanel({ sound: 'x', capo: 99, rhythm: 1, setup: { tone: 'loud', pedals: { echo: { on: 1, amount: 9 } } } }).capo).toBe(7)
    expect(readPanel(null)).toEqual(freshPanel())
  })
})
