import { describe, expect, it, vi } from 'vitest'
import { LiveKeys, chordPads, hands, majorHome, nameChord, pedalLift, sameChord } from '../../src/shared/band/handKeys'
import { parseChord } from '../../src/shared/band/harmony'

describe('One-finger chords', () => {
  it('gives the chords of a key, spelled for that key', () => {
    expect(chordPads(7).map((p) => p.chord.symbol)).toEqual(['G', 'Am', 'Bm', 'C', 'D', 'Em', 'D/F#', 'F'])
    expect(chordPads(3).map((p) => p.chord.symbol)).toEqual(['Eb', 'Fm', 'Gm', 'Ab', 'Bb', 'Cm', 'Bb/D', 'Db'])
  })

  it('every pad in every key sounds like its name, bass included', () => {
    for (let k = 0; k < 12; k++) {
      let before: number[] = []
      for (const { chord } of chordPads(k)) {
        for (const sound of ['piano', 'organ'] as const) {
          const h = hands(chord, before, sound)
          expect(h.notes[0] % 12).toBe(chord.bass)
          expect(sameChord(parseChord(nameChord(h.notes))!, chord)).toBe(true)
          expect(h.notes[0]).toBeGreaterThanOrEqual(36)
          expect(h.notes.at(-1)!).toBeLessThan(84)
          before = h.right
        }
      }
    }
  })

  it('moves the right hand as little as it can', () => {
    const c = hands(parseChord('C')!, [], 'piano').right
    const f = hands(parseChord('F')!, c, 'piano').right
    expect(Math.max(...f.map((m, i) => Math.abs(m - c[i])))).toBeLessThanOrEqual(3)
  })

  it('names what is held, and says nothing when there is no plain name', () => {
    expect(nameChord([60, 64, 67])).toBe('C')
    expect(nameChord([52, 60, 67])).toBe('C/E')
    expect(nameChord([57, 60, 64, 67])).toBe('Am7')
    expect(nameChord([58, 62, 65], true)).toBe('Bb')
    expect(nameChord([60])).toBe('')
    expect(nameChord([60, 61, 62])).toBe('')
  })

  it('finds the major key a minor song shares its chords with', () => {
    expect(majorHome({ tonic: 4, minor: true })).toBe(7)
    expect(majorHome({ tonic: 4, minor: false })).toBe(4)
  })
})

describe('Held keys', () => {
  const make = () => {
    const sounding = new Set<number>()
    let n = 0
    const start = vi.fn(() => { const id = n++; sounding.add(id); return { release: () => void sounding.delete(id) } })
    return { keys: new LiveKeys(start), sounding, start }
  }

  it('sounds until let go', () => {
    const { keys, sounding } = make()
    keys.down('type', 60, 0.7)
    expect([keys.playing, sounding.size]).toEqual([[60], 1])
    keys.up('type', 60)
    expect([keys.playing, sounding.size]).toEqual([[], 0])
  })

  it('the pedal keeps notes ringing, but not keys still held when it lifts', () => {
    const { keys, sounding } = make()
    keys.pedal = true
    keys.down('midi', 60, 0.7)
    keys.up('midi', 60)
    keys.down('midi', 64, 0.7)
    expect([keys.playing, sounding.size]).toEqual([[64], 2])
    keys.pedal = false
    expect(sounding.size).toBe(1)
    keys.up('midi', 64)
    expect(sounding.size).toBe(0)
  })

  it('half a pedal rests the dampers on strings, and stops or holds other sounds', () => {
    const damped: number[] = []
    const ended: string[] = []
    const keys = new LiveKeys((midi) => midi < 70 ? { release: () => ended.push('piano'), damp: (l) => damped.push(l) } : { release: () => ended.push('organ') })
    keys.lift = 0.7
    for (const m of [60, 72]) { keys.down('midi', m, 0.7); keys.up('midi', m) }
    expect([damped, ended]).toEqual([[0.7], []])
    keys.lift = 0.3
    expect([damped, ended]).toEqual([[0.7, 0.3], ['organ']])
    // Pressed again before it has gone: the string is caught.
    keys.lift = 1
    expect(damped.at(-1)).toBe(1)
    keys.down('midi', 64, 0.7)
    keys.lift = 0
    expect(ended).toEqual(['organ', 'piano'])
    expect(keys.playing).toEqual([64])
  })

  it('an on-off pedal is always fully up or fully down', () => {
    expect([0, 0.2, 1, 127 / 127].map(pedalLift)).toEqual([0, 0, 1, 1])
    expect(pedalLift(0.475)).toBeCloseTo(0.5)
  })

  it('striking a ringing key again does not pile notes up', () => {
    const { keys, sounding } = make()
    keys.pedal = true
    for (let i = 0; i < 10; i++) { keys.down('midi', 60, 0.7); keys.up('midi', 60) }
    expect(sounding.size).toBe(1)
  })

  it('one hand letting go leaves the other hand on the same key', () => {
    const { keys, sounding } = make()
    keys.down('chord', 60, 0.7)
    keys.down('midi', 60, 0.7)
    keys.upAll('chord')
    expect([keys.playing, sounding.size]).toEqual([[60], 1])
  })

  it('never holds more than 40 notes, and ignores notes off the piano', () => {
    const { keys, sounding, start } = make()
    keys.pedal = true
    for (let m = 21; m < 90; m++) { keys.down('midi', m, 0.7); keys.up('midi', m) }
    expect(sounding.size).toBe(40)
    const calls = start.mock.calls.length
    keys.down('midi', 5, 0.7)
    expect(start.mock.calls.length).toBe(calls)
    keys.allOff()
    expect(sounding.size).toBe(0)
  })
})
