import { describe, expect, it } from 'vitest'
import {
  GENRE_IDS,
  PART_IDS,
  createGroove,
  formatSteps,
  parseSteps,
  regrid,
  resizePattern,
  sanitizeGroove,
  stepsPerBar,
  type Groove
} from '@shared/groove'
import { builtInGrooveId, builtInGrooves } from '@shared/builtinGrooves'
import { TIME_SIGNATURES } from '@shared/types'
import { GM_DRUM_MAP, MidiError, midiToPattern, parseMidi } from '@shared/midi'

describe('groove model', () => {
  it('reads and writes step notation', () => {
    expect(parseSteps('9.5. X...')).toEqual([0.9, 0, 0.5, 0, 1, 0, 0, 0])
    expect(formatSteps(parseSteps('9.5.X...'))).toBe('9.5.X...')
  })

  it('creates a blank groove with every required part, on a grid that suits the meter', () => {
    const g = createGroove('g', 'Blank', '12/8')
    expect(Object.keys(g.parts).sort()).toEqual(['break', 'ending', 'fill', 'mainA'])
    expect(g.stepsPerBeat).toBe(2)
    expect(stepsPerBar(g)).toBe(24)
    expect(stepsPerBar(createGroove('h', 'Blank', '3/4'))).toBe(12)
  })

  it('sanitizes untrusted grooves', () => {
    const g = sanitizeGroove({
      id: 'x',
      name: ' Mine ',
      timeSignature: '7/8',
      stepsPerBeat: 5,
      swing: 3,
      humanizeMs: -4,
      parts: {
        mainA: {
          bars: 9,
          tracks: [
            { instrument: 'kick', minIntensity: 4, maxIntensity: 2, steps: [2, 0.5, 'loud'] },
            { instrument: 'gong', steps: [1] }
          ]
        },
        fill: { bars: 3, tracks: [] }
      }
    })
    expect(g).toMatchObject({ name: 'Mine', timeSignature: '4/4', stepsPerBeat: 4, swing: 0.5, humanizeMs: 0 })
    expect(g.parts.mainA!.bars).toBe(4)
    expect(g.parts.mainA!.tracks).toHaveLength(1)
    const kick = g.parts.mainA!.tracks[0]
    expect(kick).toMatchObject({ minIntensity: 4, maxIntensity: 4 })
    expect(kick.steps).toHaveLength(64)
    expect(kick.steps.slice(0, 3)).toEqual([1, 0.5, 0])
    // One-bar parts stay one bar; missing required parts are filled in.
    expect(g.parts.fill!.bars).toBe(1)
    expect(g.parts.ending).toEqual({ bars: 1, tracks: [] })
    expect(() => sanitizeGroove({ name: 'no id' })).toThrow()
  })

  it('resizes a pattern, repeating the last bar into new bars', () => {
    const g = createGroove('g', 'g', '2/4')
    const p = { bars: 1, tracks: [{ instrument: 'kick' as const, minIntensity: 1, maxIntensity: 5, steps: parseSteps('9...5...') }] }
    expect(formatSteps(resizePattern(g, p, 2).tracks[0].steps)).toBe('9...5...9...5...')
    expect(formatSteps(resizePattern(g, resizePattern(g, p, 2), 1).tracks[0].steps)).toBe('9...5...')
  })

  it('moves notes to a new grid resolution', () => {
    const g: Groove = createGroove('g', 'g', '2/4')
    g.parts.mainA = { bars: 1, tracks: [{ instrument: 'hatClosed', minIntensity: 1, maxIntensity: 5, steps: parseSteps('8.4.8.4.') }] }
    const eighths = regrid(g, 2)
    expect(formatSteps(eighths.parts.mainA!.tracks[0].steps)).toBe('8484')
    expect(formatSteps(regrid(eighths, 4).parts.mainA!.tracks[0].steps)).toBe('8.4.8.4.')
    // Triplets cannot swing.
    expect(regrid({ ...g, swing: 0.3 }, 3).swing).toBe(0)
  })
})

/* ---------- MIDI ---------- */

function vlq(n: number): number[] {
  const out = [n & 0x7f]
  for (n >>= 7; n; n >>= 7) out.unshift((n & 0x7f) | 0x80)
  return out
}

/** A one-track MIDI file. Events: [tick, ...bytes]. */
function midi(events: [number, ...number[]][], tpq = 480, format = 0): Uint8Array {
  const body: number[] = []
  let last = 0
  for (const [tick, ...bytes] of [...events].sort((a, b) => a[0] - b[0])) {
    body.push(...vlq(tick - last), ...bytes)
    last = tick
  }
  body.push(0, 0xff, 0x2f, 0)
  const u32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]
  const u16 = (n: number) => [(n >> 8) & 255, n & 255]
  return new Uint8Array([
    ...[0x4d, 0x54, 0x68, 0x64], ...u32(6), ...u16(format), ...u16(1), ...u16(tpq),
    ...[0x4d, 0x54, 0x72, 0x6b], ...u32(body.length), ...body
  ])
}

describe('MIDI import', () => {
  const groove44 = createGroove('g', 'g', '4/4')

  it('reads drum notes and the time signature, including running status', () => {
    const file = parseMidi(
      midi([
        [0, 0xff, 0x58, 4, 3, 2, 24, 8],
        [0, 0x99, 36, 100],
        [240, 42, 80], // running status: another note-on on channel 10
        [480, 0x89, 36, 0], // note-off
        [480, 0x99, 38, 0] // velocity 0 = note-off
      ])
    )
    expect(file.timeSignature).toBe('3/4')
    expect(file.notes.map((n) => [n.tick, n.note, n.velocity])).toEqual([
      [0, 36, 100],
      [240, 42, 80]
    ])
  })

  it('snaps notes to the grid and maps General MIDI drums', () => {
    const tpq = 480
    const events: [number, ...number[]][] = []
    for (let e = 0; e < 8; e++) events.push([e * 240 + (e === 3 ? 13 : 0), 0x99, 42, 64]) // one hat slightly late
    events.push([0, 0x99, 36, 127], [480, 0x99, 38, 127], [1440, 0x99, 38, 127], [1920, 0x99, 49, 127], [0, 0x99, 81, 90])
    const result = midiToPattern(parseMidi(midi(events, tpq)), groove44)
    const row = (id: string) => formatSteps(result.pattern.tracks.find((t) => t.instrument === id)!.steps)
    expect(result.pattern.bars).toBe(2)
    expect(row('hatClosed').slice(0, 16)).toBe('5.5.5.5.5.5.5.5.')
    expect(row('kick').slice(0, 16)).toBe('X...............')
    expect(row('snare').slice(0, 16)).toBe('....X.......X...')
    expect(row('crash').slice(16, 17)).toBe('X')
    expect(result.unmapped).toBe(1)
  })

  it('counts eighth notes as beats in 6/8', () => {
    const g68 = createGroove('g', 'g', '6/8')
    // Kick on the first and fourth eighth (tpq 480, an eighth = 240 ticks).
    const result = midiToPattern(parseMidi(midi([[0, 0x99, 36, 127], [720, 0x99, 38, 127]])), g68)
    expect(formatSteps(result.pattern.tracks.find((t) => t.instrument === 'snare')!.steps)).toBe('......X.....')
  })

  it('keeps one-bar parts to one bar', () => {
    const result = midiToPattern(parseMidi(midi([[0, 0x99, 36, 100], [1920 * 2, 0x99, 36, 100]])), groove44, 1)
    expect(result.pattern.bars).toBe(1)
    expect(result.truncated).toBe(1)
  })

  it('explains files it cannot use', () => {
    expect(() => parseMidi(new TextEncoder().encode('RIFF....WAVE'))).toThrow(/Not a MIDI file/)
    expect(() => midiToPattern(parseMidi(midi([[0, 0x90, 60, 100]])), groove44)).toThrow(MidiError)
    expect(() => parseMidi(midi([[0, 0x99, 36, 100]], 480, 2))).toThrow(/format 2/)
  })

  it('maps every kick, snare, hi-hat, tom and cymbal in General MIDI', () => {
    for (const n of [35, 36, 38, 40, 42, 44, 46, 41, 43, 45, 47, 48, 50, 49, 57, 51, 55]) expect(GM_DRUM_MAP[n]).toBeDefined()
  })
})

describe('groove library', () => {
  const all = builtInGrooves()

  it('has 50 grooves in all 12 styles, with unique ids', () => {
    expect(all).toHaveLength(50)
    expect(new Set(all.map((g) => g.id)).size).toBe(50)
    expect(new Set(all.map((g) => g.genre))).toEqual(new Set(GENRE_IDS))
    for (const id of GENRE_IDS) expect(all.filter((g) => g.genre === id).length).toBeGreaterThanOrEqual(3)
  })

  it('keeps a default groove for every time signature and feel', () => {
    for (const sig of TIME_SIGNATURES) for (const feel of ['worship', 'praise'] as const) {
      const g = all.find((x) => x.id === builtInGrooveId(sig, feel))
      expect(g, `${sig} ${feel}`).toBeDefined()
      expect(g!.timeSignature).toBe(sig)
      expect(g!.feel).toBe(feel)
    }
  })

  it('gives every groove every part, a description, and a soft, medium and high version', () => {
    for (const g of all) {
      for (const p of PART_IDS) expect(g.parts[p]?.tracks.length, `${g.name} ${p}`).toBeGreaterThan(0)
      expect(g.description.length, g.name).toBeGreaterThan(10)
      // What plays at intensity 1, 3 and 5 must differ: tracks join as the band builds.
      const playing = (n: number): string =>
        g.parts.mainA!.tracks.filter((t) => t.minIntensity <= n && n <= t.maxIntensity).map((t) => t.instrument).join()
      expect(new Set([playing(1), playing(3)]).size + (g.parts.mainB!.tracks.length ? 1 : 0), g.name).toBe(3)
    }
  })

  it('survives validation unchanged, as a saved copy would', () => {
    for (const g of all) expect(sanitizeGroove(g), g.name).toEqual(g)
  })

  it('writes the long fill around the toms, louder towards the end, with the kick on each pulse', () => {
    const g = all.find((x) => x.id === builtInGrooveId('4/4', 'worship'))!
    const fill = g.parts.fillLong!
    const row = (i: string): number[] => fill.tracks.find((t) => t.instrument === i)!.steps
    expect(formatSteps(row('kick'))).toBe('7...7...7...7...') // 0.65
    expect(row('snare').slice(0, 4).every((v) => v > 0)).toBe(true)
    expect(row('tomFloor')[15]).toBeGreaterThan(row('snare')[1])
    const six = all.find((x) => x.id === builtInGrooveId('6/8', 'worship'))!.parts.fillLong!
    expect(formatSteps(six.tracks.find((t) => t.instrument === 'kick')!.steps)).toBe('7.....7.....')
  })
})
