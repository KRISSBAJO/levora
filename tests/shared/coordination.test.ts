import { describe, expect, it } from 'vitest'
import { ChordFollower, chromaFromSpectrum, detectKey, keyName, lineup, matchChord, semitonesBetween, transposedKey } from '../../src/shared/band/coordination'
import { parseChord, parseChordLine } from '../../src/shared/band/harmony'
import { DEFAULT_BAND, sanitizeBand, type BandSettings } from '../../src/shared/band/settings'

const chords = (line: string) => parseChordLine(line).flat()
/** A chroma vector with these pitch classes sounding (the first loudest). */
const chroma = (...pcs: number[]) => {
  const c = new Array(12).fill(0.05)
  pcs.forEach((p, i) => (c[p] = i === 0 ? 1 : 0.8))
  return c
}

describe('band coordination', () => {
  it('finds the key of a song from its chords', () => {
    expect(detectKey(chords('G | D | Em | C | G'))?.name).toBe('G')
    expect(detectKey(chords('Bb | F | Gm | Eb | Bb'))?.name).toBe('Bb')
    expect(detectKey(chords('Am | Dm | E7 | Am'))?.name).toBe('A minor')
    expect(detectKey([])).toBeNull()
  })

  it('works out how far to move the band, treating a minor key as its relative major', () => {
    const g = detectKey(chords('G | D | Em | C | G'))!
    expect(semitonesBetween(g, { tonic: 9, minor: false })).toBe(2) // G → A
    expect(semitonesBetween(g, { tonic: 4, minor: true })).toBe(0) // E minor shares G's chords
    expect(semitonesBetween(g, { tonic: 5, minor: false })).toBe(-2) // G → F, down is shorter
  })

  it('recognises chords from what is heard', () => {
    expect(matchChord(chroma(7, 11, 2))?.chord.symbol).toBe('G')
    expect(matchChord(chroma(4, 7, 11))?.chord.symbol).toBe('Em')
    expect(matchChord(chroma(7, 11, 2, 5))?.chord.symbol).toBe('G7')
    expect(matchChord(new Array(12).fill(0))).toBeNull()
  })

  it('folds a spectrum into pitch classes', () => {
    const sampleRate = 48000
    const mags = new Float32Array(1024)
    const binHz = sampleRate / 2048
    mags[Math.round(440 / binHz)] = 1 // A
    const c = chromaFromSpectrum(mags, sampleRate)
    expect(c.indexOf(Math.max(...c))).toBe(9)
  })

  it('moves to a new chord only once it has been heard steadily, and holds through silence', () => {
    const f = new ChordFollower()
    expect(f.process(chroma(7, 11, 2), 0, true)).toBeNull()
    expect(f.process(chroma(7, 11, 2), 0.3, true)?.chord.symbol).toBe('G')
    // A passing chord heard for a moment does not move the band.
    f.process(chroma(0, 4, 7), 0.35, true)
    f.process(chroma(7, 11, 2), 0.4, true)
    expect(f.current?.chord.symbol).toBe('G')
    // Silence keeps the last chord.
    f.process(new Array(12).fill(0), 1, false)
    expect(f.current?.chord.symbol).toBe('G')
    f.process(chroma(0, 4, 7), 1.1, true)
    expect(f.process(chroma(0, 4, 7), 1.4, true)?.chord.symbol).toBe('C')
  })

  it('hears the key over time', () => {
    const f = new ChordFollower()
    let t = 0
    for (let n = 0; n < 40; n++) for (const c of [chroma(7, 11, 2), chroma(2, 6, 9), chroma(4, 7, 11), chroma(0, 4, 7)]) f.process(c, (t += 0.1), true)
    expect(f.key()?.name).toBe('G')
  })

  it('builds the band with intensity, and lets the operator take a musician out', () => {
    const band: BandSettings = sanitizeBand({ bass: { on: true }, keys: { on: true, padUnder: true }, organ: { on: true }, percussion: { on: true } })
    expect(band.arrangement).toBe('build')
    const at = (i: number, muted: string[] = []) => lineup(band, i, new Set(muted as never[]), true)
    expect(at(1)).toMatchObject({ keys: true, organ: true, bass: false, percussion: false })
    expect(at(2)).toMatchObject({ bass: true, percussion: false })
    expect(at(3)).toMatchObject({ bass: true, percussion: true })
    expect(at(3, ['bass'])).toMatchObject({ bass: false })
    // Everyone plays when asked to.
    expect(lineup({ ...band, arrangement: 'everyone' }, 1, new Set(), true)).toMatchObject({ bass: true, percussion: true })
    // A bass player with no keys or organ always plays.
    expect(lineup({ ...DEFAULT_BAND, bass: { on: true, style: 'finger' } }, 1, new Set(), true).bass).toBe(true)
  })

  it('makes the piano and organ share the space', () => {
    const band = sanitizeBand({ keys: { on: true, padUnder: true }, organ: { on: true } })
    const both = lineup(band, 3, new Set(), true)
    expect(both).toMatchObject({ padUnder: false, organHolds: true, organShift: 12 })
    expect(lineup(band, 5, new Set(), true).organHolds).toBe(false)
    expect(lineup({ ...band, organ: { ...band.organ, on: false } }, 3, new Set(), true).padUnder).toBe(true)
    expect(lineup(band, 3, new Set(['organ']), true)).toMatchObject({ organ: false, padUnder: true, organShift: 0 })
  })

  it('names keys the way musicians do', () => {
    expect(keyName(8, false)).toBe('Ab')
    expect(keyName(6, false)).toBe('F#')
    expect(keyName(0, true)).toBe('C minor')
    expect(transposedKey({ tonic: 7, minor: false }, 1)).toBe('Ab')
  })

  it('keeps transposition in range', () => {
    expect(sanitizeBand({ transpose: 30 }).transpose).toBe(11)
    expect(sanitizeBand({ transpose: 'x' }).transpose).toBe(0)
    expect(parseChord('G')).not.toBeNull()
  })
})
