import { describe, expect, it } from 'vitest'
import { bassBar, bassMidi, kickSteps, styleFor, type BassBarInput } from '../../src/shared/band/bass'
import { badChords, chordAt, keyDistance, parseChord, parseChordLine, transposeKey, transposeLine } from '../../src/shared/band/harmony'
import { DEFAULT_BAND, sanitizeBand } from '../../src/shared/band/settings'
import { sanitizeSong } from '../../src/shared/setlist'
import { sanitizeSettings } from '../../src/shared/settings'
import { DEFAULT_SETTINGS } from '../../src/shared/types'

describe('chords', () => {
  it('reads the chord symbols church musicians write', () => {
    expect(parseChord('G')).toMatchObject({ root: 7, bass: 7, quality: 'major', intervals: [0, 4, 7] })
    expect(parseChord('Em7')).toMatchObject({ root: 4, quality: 'minor7' })
    expect(parseChord('C/E')).toMatchObject({ root: 0, bass: 4 })
    expect(parseChord('Bb')).toMatchObject({ root: 10 })
    expect(parseChord('F#m')).toMatchObject({ root: 6, quality: 'minor' })
    expect(parseChord('Cmaj7')).toMatchObject({ quality: 'major7' })
    expect(parseChord('D7sus4')).toMatchObject({ quality: 'sus', intervals: [0, 5, 7, 10] })
    expect(parseChord('Ab2')).toMatchObject({ root: 8, quality: 'major' })
    expect(parseChord('Bdim')).toMatchObject({ quality: 'diminished' })
    expect(parseChord('H')).toBeNull()
    expect(parseChord('Gxyz')).toBeNull()
    expect(badChords('G D | Em Hm | C')).toEqual(['Hm'])
  })

  it('splits a chord line into bars and shares each bar between its chords', () => {
    const bars = parseChordLine('G D | Em C | G')
    expect(bars.map((b) => b.map((c) => c.symbol))).toEqual([['G', 'D'], ['Em', 'C'], ['G']])
    expect(chordAt(bars, 0, 0, 4)?.symbol).toBe('G')
    expect(chordAt(bars, 0, 2, 4)?.symbol).toBe('D')
    expect(chordAt(bars, 2, 3, 4)?.symbol).toBe('G')
    // The line repeats when the section is longer.
    expect(chordAt(bars, 4, 0, 4)?.symbol).toBe('Em')
    expect(parseChordLine('')).toEqual([])
  })

  it('transposes chords and keys', () => {
    expect(transposeLine('G D/F# | Em7 C', 2, 'A')).toBe('A E/G# | F#m7 D')
    expect(transposeLine('C | F G', 3, 'Eb')).toBe('Eb | Ab Bb')
    expect(keyDistance('G', 'A')).toBe(2)
    expect(keyDistance('C', 'Bb')).toBe(-2)
    expect(transposeKey('Bb', 2)).toBe('C')
    expect(transposeKey('G minor', 1)).toBe('G# minor')
  })

  it('keeps chord lines with songs and band settings safe', () => {
    const song = sanitizeSong({ id: 's', sections: [{ name: 'Verse', bars: 8, chords: 'G D | Em C' }, { name: 'Chorus' }] })
    expect(song.sections.map((s) => s.chords)).toEqual(['G D | Em C', ''])
    expect(sanitizeBand(null)).toEqual(DEFAULT_BAND)
    expect(sanitizeBand({ bass: { on: true, style: 'slap' }, vamp: 'G | C' })).toEqual({ ...DEFAULT_BAND, bass: { on: true, style: 'slap' }, vamp: 'G | C' })
    expect(sanitizeBand({ keys: { on: true, sound: 'strings', padUnder: true } }).keys).toEqual({ on: true, sound: 'strings', padUnder: true })
    expect(sanitizeBand({ keys: { on: 1, sound: 'harpsichord' } }).keys).toEqual(DEFAULT_BAND.keys)
    expect(sanitizeBand({ bass: { on: 'yes', style: 'jazz' } }).bass).toEqual({ on: false, style: 'follow' })
    expect(DEFAULT_SETTINGS.band.bass.on).toBe(false)
    expect(sanitizeSettings({ ...DEFAULT_SETTINGS, band: { bass: { on: true, style: 'gospel' }, vamp: '' } }).band.bass.style).toBe('gospel')
  })
})

describe('virtual bass guitarist', () => {
  const kick = [
    { step: 0, velocity: 0.9 },
    { step: 6, velocity: 0.6 },
    { step: 10, velocity: 0.8 }
  ]
  const base = (patch: Partial<BassBarInput> = {}): BassBarInput => ({
    chords: parseChordLine('G | C D | Em | C'),
    barIndex: 0,
    beatsPerBar: 4,
    stepsPerBeat: 4,
    swing: 0,
    kick,
    style: 'finger',
    intensity: 3,
    part: 'mainA',
    nextChord: parseChord('C'),
    seed: 1,
    ...patch
  })

  it('plays in the bass register', () => {
    expect(bassMidi(4)).toBe(28) // low E
    expect(bassMidi(7)).toBe(31) // G
    expect(bassMidi(3)).toBe(39) // D#
  })

  it('locks fingerstyle notes to every kick, on the chord root', () => {
    const notes = bassBar(base())
    expect(notes.map((n) => n.at)).toEqual([0, 1.5, 2.5])
    for (const n of notes) expect(n.midi).toBe(31) // G
    expect(notes.every((n) => n.tone === 'finger')).toBe(true)
    // Each note stops before the next.
    for (let k = 0; k < notes.length - 1; k++) expect(notes[k].at + notes[k].length).toBeLessThanOrEqual(notes[k + 1].at)
    // The kick's swing moves the bass with it.
    expect(bassBar(base({ swing: 0.3, kick: [{ step: 0, velocity: 1 }, { step: 3, velocity: 1 }] })).map((n) => n.at)[1]).toBeCloseTo(0.75 + 0.3 / 4)
  })

  it('states every chord change, even where the kick does not play', () => {
    const notes = bassBar(base({ barIndex: 1 })) // C D
    expect(notes.find((n) => n.at === 0)?.midi).toBe(36) // C
    expect(notes.find((n) => n.at === 2)?.midi).toBe(38) // D on beat 3
    expect(notes.find((n) => n.at === 2.5)?.midi).toBe(38)
  })

  it('plays slash chords from their bass note', () => {
    const notes = bassBar(base({ chords: parseChordLine('C/E'), nextChord: null }))
    expect(notes[0].midi).toBe(28)
  })

  it('rests in a break, holds the root under the ending and plays sparsely when soft', () => {
    expect(bassBar(base({ part: 'break' }))).toEqual([])
    const end = bassBar(base({ part: 'ending' }))
    expect(end).toHaveLength(1)
    expect(end[0]).toMatchObject({ at: 0, midi: 31, length: 4 })
    expect(bassBar(base({ intensity: 1 })).map((n) => n.at)).toEqual([0])
    expect(bassBar(base({ chords: [] }))).toEqual([])
  })

  it('walks up into the next chord in gospel style', () => {
    const notes = bassBar(base({ style: 'gospel', nextChord: parseChord('C') }))
    const run = notes.filter((n) => n.at >= 3)
    expect(run.map((n) => n.midi)).toEqual([31, 33, 35]) // G A B into C
    expect(notes.every((n) => n.at < 3 || run.includes(n))).toBe(true)
    // No run when the chord does not change.
    expect(bassBar(base({ style: 'gospel', nextChord: parseChord('G') })).some((n) => n.at >= 3)).toBe(false)
  })

  it('adds octave pops on the off-beats in slap style', () => {
    const notes = bassBar(base({ style: 'slap', kick: [{ step: 0, velocity: 1 }, { step: 10, velocity: 0.8 }] }))
    expect(notes.every((n) => n.tone === 'slap')).toBe(true)
    expect(notes.filter((n) => n.midi === 43).map((n) => n.at)).toEqual([1.5, 3.5])
    // Where the kick plays, the thumb plays the root with it.
    expect(bassBar(base({ style: 'slap' })).find((n) => n.at === 1.5)?.midi).toBe(31)
  })

  it('plays an African line around the beat, in 4/4 and in 6/8', () => {
    const notes = bassBar(base({ style: 'african' }))
    expect(notes.map((n) => n.at)).toEqual([0, 1.5, 2, 3, 3.5])
    expect(notes.map((n) => n.midi - 31)).toEqual([0, 7, 12, 7, 0])
    const six = bassBar(base({ style: 'african', beatsPerBar: 6, stepsPerBeat: 2, kick: [] }))
    expect(six.every((n) => n.at < 6)).toBe(true)
    expect(six[0].at).toBe(0)
  })

  it('follows the feel when asked', () => {
    expect(styleFor('follow', 'worship')).toBe('finger')
    expect(styleFor('follow', 'praise')).toBe('gospel')
    expect(styleFor('slap', 'worship')).toBe('slap')
  })

  it('reads the kick steps a pattern plays at an intensity', () => {
    const pattern = {
      bars: 1,
      tracks: [
        { instrument: 'kick', minIntensity: 1, maxIntensity: 5, steps: [1, 0, 0, 0, 0, 0, 0, 0] },
        { instrument: 'kick', minIntensity: 4, maxIntensity: 5, steps: [0, 0, 0, 0, 0, 0, 0.7, 0] },
        { instrument: 'snare', minIntensity: 1, maxIntensity: 5, steps: [0, 0, 0, 0, 1, 0, 0, 0] }
      ]
    }
    expect(kickSteps(pattern, 0, 8, 2)).toEqual([{ step: 0, velocity: 1 }])
    expect(kickSteps(pattern, 0, 8, 4)).toEqual([
      { step: 0, velocity: 1 },
      { step: 6, velocity: 0.7 }
    ])
  })
})
