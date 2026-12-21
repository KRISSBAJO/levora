import { describe, expect, it } from 'vitest'
import { parseChord, parseChordLine } from '../../src/shared/band/harmony'
import { chordTones, keysBar, soundFor, voicing, type KeysBarInput } from '../../src/shared/band/keys'

const base = (patch: Partial<KeysBarInput> = {}): KeysBarInput => ({
  chords: parseChordLine('G | C | D | Em'),
  barIndex: 0,
  beatsPerBar: 4,
  sound: 'piano',
  padUnder: false,
  intensity: 3,
  part: 'mainA',
  nextChord: parseChord('C'),
  bassOn: false,
  prevVoicing: [],
  pushedIn: false,
  seed: 1,
  ...patch
})
const pcs = (notes: number[]) => [...new Set(notes.map((n) => n % 12))].sort((a, b) => a - b)

describe('virtual keyboardist', () => {
  it('voices chords around middle C and moves as little as possible between them', () => {
    const g = voicing(parseChord('G')!)
    expect(pcs(g)).toEqual([2, 7, 11])
    expect(g[0]).toBeGreaterThanOrEqual(53)
    expect(g[g.length - 1]).toBeLessThanOrEqual(79)
    const c = voicing(parseChord('C')!, g)
    expect(pcs(c)).toEqual([0, 4, 7])
    // G (B D G or D G B) to C keeps the common tone G and moves the others by a step or two.
    const moved = c.reduce((sum, n) => sum + Math.min(...g.map((p) => Math.abs(p - n))), 0)
    expect(moved).toBeLessThanOrEqual(3)
    // A seventh chord keeps all four notes.
    expect(chordTones(parseChord('C7')!)).toEqual([0, 4, 7, 10])
  })

  it('follows the feel: grand piano in worship, electric piano in praise', () => {
    expect(soundFor('follow', 'worship')).toBe('piano')
    expect(soundFor('follow', 'praise')).toBe('epiano')
    expect(soundFor('strings', 'praise')).toBe('strings')
  })

  it('plays more as the intensity rises', () => {
    const at = (intensity: number) => new Set(keysBar(base({ intensity, nextChord: parseChord('G') })).notes.map((n) => n.at)).size
    expect(at(1)).toBe(1)
    expect(at(2)).toBeGreaterThan(at(1))
    expect(at(4)).toBeGreaterThanOrEqual(at(3))
    // Broken chords go up and back down, never the same note twice in a row.
    const broken = keysBar(base({ intensity: 2, nextChord: parseChord('G') })).notes.filter((n) => n.at > 0 && n.midi >= 53)
    for (let k = 1; k < broken.length; k++) expect(broken[k].midi).not.toBe(broken[k - 1].midi)
    // Every note belongs to the chord.
    for (const n of keysBar(base({ intensity: 4, nextChord: parseChord('G') })).notes) expect([7, 11, 2]).toContain(n.midi % 12)
  })

  it('keeps the left hand out of the bass guitar’s register when the bass plays', () => {
    const low = (bassOn: boolean) => Math.min(...keysBar(base({ bassOn })).notes.map((n) => n.midi))
    expect(low(false)).toBeLessThan(48)
    expect(low(true)).toBeGreaterThanOrEqual(48)
  })

  it('holds pads and strings under each chord, with a swell in fills', () => {
    const pad = keysBar(base({ sound: 'pad', chords: parseChordLine('G C') }))
    expect(new Set(pad.notes.map((n) => n.at))).toEqual(new Set([0, 2]))
    expect(pad.notes.every((n) => n.length === 2 && n.voice === 'pad')).toBe(true)
    const fill = keysBar(base({ sound: 'strings', part: 'fill' }))
    expect(fill.notes.every((n) => n.swell && n.voice === 'strings')).toBe(true)
    const under = keysBar(base({ padUnder: true }))
    expect(under.notes.some((n) => n.voice === 'pad')).toBe(true)
    expect(under.notes.some((n) => n.voice === 'piano')).toBe(true)
  })

  it('runs up into the next section in a fill, and pushes the next chord at high intensity', () => {
    const fill = keysBar(base({ part: 'fill', nextChord: parseChord('Em') }))
    const run = fill.notes.filter((n) => n.at >= 3)
    expect(run.length).toBe(6)
    expect(run.every((n) => [4, 7, 11].includes(n.midi % 12))).toBe(true)
    for (let k = 1; k < run.length; k++) expect(run[k].midi).toBeGreaterThan(run[k - 1].midi)

    let pushed = null
    for (let seed = 0; seed < 20 && !pushed; seed++) {
      const b = keysBar(base({ intensity: 5, seed }))
      if (b.pushed) pushed = b
    }
    expect(pushed).not.toBeNull()
    const early = pushed!.notes.filter((n) => n.at === 3.5)
    expect(pcs(early.map((n) => n.midi))).toEqual([0, 4, 7])
    // The next bar does not strike the pushed chord again on beat 1.
    const next = keysBar(base({ barIndex: 1, intensity: 5, pushedIn: true, prevVoicing: pushed!.voicing }))
    expect(next.notes.some((n) => n.at === 0)).toBe(false)
  })

  it('holds the chord through a drum break, rings out at the ending, and rests with no chords', () => {
    const brk = keysBar(base({ part: 'break' }))
    expect(brk.notes.length).toBeGreaterThan(0)
    expect(brk.notes.every((n) => n.at === 0 && n.length === 4)).toBe(true)
    const end = keysBar(base({ part: 'ending' }))
    expect(end.notes.every((n) => n.at === 0 && n.length === 4)).toBe(true)
    expect(keysBar(base({ chords: [] })).notes).toEqual([])
  })
})
