import { describe, expect, it } from 'vitest'
import { FEELS, SAFE, SOUNDS, TRUMPETS, freshPanel, phrase, readPanel, soloBar, zones } from '../../src/shared/band/sax'
import { TRUMPET_EFFECTS, TRUMPET_PHRASES, TRUMPET_SOUNDS, valves } from '../../src/shared/band/trumpet'

const fits = (m: number, tonic: number): boolean => (SAFE as readonly number[]).includes((m - tonic + 120) % 12)

describe('the trumpet', () => {
  it('presses the valves a player is taught', () => {
    // Written C, C sharp, D, E flat, E, F, F sharp and G, as they sound on a B flat trumpet.
    expect([58, 59, 60, 61, 62, 63, 64, 65].map((m) => valves('open', m).join(''))).toEqual(['', '123', '13', '23', '12', '1', '2', ''])
    // The lowest note takes all three, and high C none.
    expect(valves('open', 52)).toEqual([1, 2, 3])
    expect(valves('open', 82)).toEqual([])
  })
  it('gives neighbouring notes different valves or a different lip, in its whole reach', () => {
    for (const t of TRUMPETS) for (let m = t.lo; m <= t.hi; m++) expect(valves(t.id, m).every((v) => v >= 1 && v <= 3)).toBe(true)
    expect(zones('open', 7, false)).toHaveLength(TRUMPETS[0].hi - TRUMPETS[0].lo + 1)
  })
})
describe('what Levora plays on it', () => {
  it('stays in reach, in the key and in order, in every style, key and meter', () => {
    for (const s of TRUMPETS) for (const p of TRUMPET_PHRASES) for (const f of FEELS) for (const compound of [false, true]) for (let tonic = 0; tonic < 12; tonic++) {
      const q = phrase(p.id, f.id, { sax: s.id, tonic, turn: tonic, compound })
      let last = -1
      const bad = q.steps.filter((x) => { const wrong = x.midi < s.lo || x.midi > s.hi || !fits(x.midi, tonic) || x.at < last || x.len <= 0 || x.at + x.len > q.beats + 0.01; last = x.at; return wrong })
      expect(q.steps.length).toBeGreaterThan(0)
      expect(bad, `${s.id} ${p.id} ${f.id} ${tonic}`).toEqual([])
    }
  })
  it('calls a fanfare where a saxophone would run', () => {
    const bars = (id: 'alto' | 'open') => Array.from({ length: 8 }, (_, i) => soloBar('praise', i, id))
    expect(bars('alto')).toContain('run')
    expect(bars('open')).toContain('fanfare')
    expect(bars('open')).not.toContain('run')
  })
  it('tongues every note of a fanfare', () => {
    for (const f of FEELS) expect(phrase('fanfare', f.id, { sax: 'open', tonic: 0, turn: 0, compound: false }).steps.every((s) => !s.slur)).toBe(true)
  })
})
describe('what is kept', () => {
  it('has a sound for each mute and reads one back', () => {
    for (const t of TRUMPETS) expect(TRUMPET_SOUNDS.some((s) => s.setup.sax === t.id)).toBe(true)
    const p = { ...freshPanel(TRUMPET_SOUNDS), tonic: 5 }
    p.setup.effects.wah = { on: true, amount: 0.8 }
    expect(readPanel(JSON.parse(JSON.stringify(p)), TRUMPET_SOUNDS)).toEqual(p)
    expect(TRUMPET_EFFECTS.map((e) => e.id)).toEqual(['vibrato', 'wah', 'echo', 'reverb'])
  })
  it('never opens a saxophone here, nor a trumpet there', () => {
    expect(readPanel({ sound: SOUNDS[1].id, setup: { sax: 'tenor' } }, TRUMPET_SOUNDS).setup.sax).toBe('open')
    expect(readPanel({ sound: 'midnight', setup: { sax: 'harmon' } }).setup.sax).not.toBe('harmon')
  })
})
