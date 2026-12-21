import { describe, expect, it } from 'vitest'
import { parseChord, parseChordLine } from '../../src/shared/band/harmony'
import { gospelTones, organBar, organStyleFor, rotaryFor, type OrganBarInput } from '../../src/shared/band/organ'
import { DEFAULT_BAND, sanitizeBand } from '../../src/shared/band/settings'

const base = (patch: Partial<OrganBarInput> = {}): OrganBarInput => ({
  chords: parseChordLine('C | Am7 | F | G7'),
  barIndex: 0,
  beatsPerBar: 4,
  style: 'gospel',
  intensity: 3,
  part: 'mainA',
  nextChord: parseChord('Am7'),
  bassOn: true,
  prevVoicing: [],
  rotary: 'auto',
  seed: 3,
  ...patch
})
const pcs = (notes: number[]) => [...new Set(notes.map((n) => n % 12))].sort((a, b) => a - b)

describe('virtual organist', () => {
  it('reaches for gospel voicings: 6/9, minor 9, dominant 13', () => {
    expect(pcs(gospelTones(parseChord('C')!))).toEqual([2, 4, 7, 9])
    expect(pcs(gospelTones(parseChord('Am7')!))).toEqual([0, 4, 7, 11])
    expect(pcs(gospelTones(parseChord('G7')!))).toEqual([4, 5, 9, 11])
  })

  it('follows the feel and turns the rotary speaker fast when the band builds', () => {
    expect(organStyleFor('follow', 'worship')).toBe('worship')
    expect(organStyleFor('follow', 'praise')).toBe('gospel')
    expect(rotaryFor('auto', 2, 'mainA')).toBe('slow')
    expect(rotaryFor('auto', 4, 'mainB')).toBe('fast')
    expect(rotaryFor('auto', 2, 'fill')).toBe('fast')
    expect(rotaryFor('auto', 5, 'ending')).toBe('slow')
    expect(rotaryFor('off', 5, 'mainA')).toBe('off')
    expect(organBar(base({ rotary: 'fast', intensity: 1 })).rotary).toBe('fast')
  })

  it('holds and breathes in worship, rising into the next section in a fill', () => {
    const held = organBar(base({ style: 'worship', intensity: 2 }))
    expect(new Set(held.notes.map((n) => n.at))).toEqual(new Set([0]))
    expect(held.notes.every((n) => n.length === 4 && !n.swell)).toBe(true)
    const fill = organBar(base({ style: 'worship', part: 'fill' }))
    expect(fill.notes.filter((n) => n.at === 0).every((n) => n.swell === 'rise')).toBe(true)
    const brk = organBar(base({ part: 'break' }))
    expect(brk.notes.every((n) => n.swell === 'rise' && n.length === 4)).toBe(true)
    const end = organBar(base({ part: 'ending' }))
    expect(end.notes.every((n) => n.swell === 'fall' && n.length === 4)).toBe(true)
  })

  it('stabs on the backbeat in gospel and shouts in eighths at the top', () => {
    const starts = (intensity: number) => [...new Set(organBar(base({ intensity, chords: parseChordLine('C'), nextChord: parseChord('C') })).notes.filter((n) => n.midi >= 53 && n.length <= 1.5).map((n) => n.at))]
    expect(starts(3).filter((a) => a % 1 === 0).sort()).toEqual([0, 1, 3])
    expect(starts(5).filter((a) => a >= 0).length).toBeGreaterThanOrEqual(8)
  })

  it('plays the bass on the pedals only when there is no bass guitar', () => {
    const low = (bassOn: boolean) => Math.min(...organBar(base({ bassOn })).notes.map((n) => n.midi))
    expect(low(true)).toBeGreaterThanOrEqual(48)
    expect(low(false)).toBeLessThan(48)
    expect(organBar(base({ bassOn: false })).notes.some((n) => n.midi === 36)).toBe(true) // C on the pedals
  })

  it('runs up into the next chord in a fill, and rests with no chords', () => {
    const fill = organBar(base({ part: 'fill', nextChord: parseChord('Am7') }))
    const run = fill.notes.filter((n) => n.at >= 3 && n.length < 0.25)
    expect(run.length).toBe(7)
    for (let k = 1; k < run.length; k++) expect(run[k].midi).toBeGreaterThan(run[k - 1].midi)
    expect(run.every((n) => [0, 4, 7, 11].includes(n.midi % 12))).toBe(true)
    expect(organBar(base({ chords: [] })).notes).toEqual([])
  })

  it('keeps drawbars in range', () => {
    expect(sanitizeBand({ organ: { on: true, style: 'gospel', drawbars: [9, -1, 8, 4.4, 0, 0, 0, 0, 'x'], rotary: 'fast' } }).organ).toEqual({
      on: true,
      style: 'gospel',
      drawbars: [8, 0, 8, 4, 0, 0, 0, 0, 0],
      rotary: 'fast'
    })
    expect(sanitizeBand({ organ: { drawbars: [1, 2] } }).organ).toEqual(DEFAULT_BAND.organ)
  })
})
