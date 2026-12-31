import { describe, expect, it } from 'vitest'
import { CUPS, FEELS, PHRASES, SAFE, SAXES, SOUNDS, fingering, freshPanel, onChord, phrase, readPanel, soloBar, under, zones } from '../../src/shared/band/sax'
import { parseChord } from '../../src/shared/band/harmony'

/** Whether a note is one that always fits the key. */
const fits = (m: number, tonic: number): boolean => (SAFE as readonly number[]).includes((m - tonic + 120) % 12)

describe('the saxophones', () => {
  it('closes more keys the lower the note, and only keys the horn has', () => {
    for (const s of SAXES) for (let m = s.lo; m <= s.hi; m++) {
      const f = fingering(s.id, m)
      expect(f.closed >= 0 && f.closed <= CUPS && f.palm >= 0 && f.palm <= 4, `${s.id} ${m}`).toBe(true)
    }
    const { lo } = SAXES[0]
    expect(fingering('alto', lo).closed).toBeGreaterThan(fingering('alto', lo + 9).closed)
  })
  it('lays only notes that fit the key along the horn, or every note', () => {
    for (const s of SAXES) {
      expect(zones(s.id, 7, true).every((z) => fits(z.midi, 7) && z.root === (z.midi % 12 === 7))).toBe(true)
      expect(zones(s.id, 7, false)).toHaveLength(s.hi - s.lo + 1)
    }
  })
  it('puts a strong note on the chord that is sounding, close by and in reach', () => {
    for (const name of ['G', 'Am7', 'Bb', 'D7', 'Esus4']) {
      const c = parseChord(name)!
      const right = c.intervals.map((i) => (c.root + i) % 12)
      for (const s of SAXES) for (let m = s.lo; m <= s.hi; m++) {
        const n = onChord(s.id, c, m)
        expect(right, `${name} ${m}`).toContain(n % 12)
        expect(n >= s.lo && n <= s.hi).toBe(true)
        expect(Math.abs(n - m)).toBeLessThanOrEqual(6)
      }
    }
  })
  it('gives each player in the section a note of their own, under the tune', () => {
    for (const chord of [parseChord('C')!, null]) for (let m = 62; m < 80; m++) {
      const u = under('alto', chord, 0, m, 2)
      expect(u.every((n) => n < m && n >= SAXES[0].lo)).toBe(true)
      expect(new Set(u).size).toBe(u.length)
    }
  })
})
describe('what Levora plays', () => {
  it('stays in reach, in the key and in order, in every style, key and meter', () => {
    for (const s of SAXES) for (const p of PHRASES) for (const f of FEELS) for (const compound of [false, true]) for (let tonic = 0; tonic < 12; tonic++) {
      const q = phrase(p.id, f.id, { sax: s.id, tonic, turn: tonic, compound })
      expect(q.steps.length).toBeGreaterThan(0)
      let last = -1
      const bad = q.steps.filter((x) => { const wrong = x.midi < s.lo || x.midi > s.hi || !fits(x.midi, tonic) || x.at < last || x.len <= 0 || x.at + x.len > q.beats + 0.01; last = x.at; return wrong })
      expect(bad, `${s.id} ${p.id} ${f.id} ${tonic}`).toEqual([])
    }
  })
  it('leaves room to breathe in a solo', () => {
    for (const f of FEELS) {
      const bars = Array.from({ length: 16 }, (_, i) => soloBar(f.id, i))
      expect(bars.some((b) => b === null), f.id).toBe(true)
      expect(new Set(bars.filter(Boolean)).size, f.id).toBeGreaterThan(2)
    }
  })
})
describe('what is kept', () => {
  it('has a sound for every saxophone and reads one back', () => {
    for (const s of SAXES) expect(SOUNDS.some((x) => x.setup.sax === s.id)).toBe(true)
    const p = { ...freshPanel(), tonic: 5, safe: false }
    expect(readPanel(JSON.parse(JSON.stringify(p)))).toEqual(p)
  })
  it('puts right what cannot be read', () => {
    for (const bad of [null, 7, 'x', { sound: 'no', feel: 'jazz', level: 'loud', setup: { sax: 'oboe', effects: 3 } }]) expect(readPanel(bad)).toEqual(freshPanel())
    expect(readPanel({ tonic: 40, level: 9, setup: { players: 9 } })).toMatchObject({ tonic: 11, level: 1.5, setup: { players: 3 } })
  })
})
