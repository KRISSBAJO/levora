import { describe, expect, it } from 'vitest'
import { SIGNATURE_SOUNDS, SIGNATURE_VOICES, isSustained, isUnpitched, signatureBar, type SignatureBarInput } from '@shared/band/signature'
import { parseChordLine } from '@shared/band/harmony'
import { DEFAULT_BAND, sanitizeBand } from '@shared/band/settings'

const input = (o: Partial<SignatureBarInput> = {}): SignatureBarInput => ({
  sound: 'lagos-fire', chords: parseChordLine('C | F G | Am7 | Bbm/Db'), barIndex: 1, beatsPerBar: 4, compound: false,
  swing: 0, intensity: 5, part: 'mainB', bassOn: true, seed: 3, ...o
})
const parts = ['intro', 'mainA', 'mainB', 'fill', 'fillLong', 'break', 'ending'] as const

describe('signature sounds', () => {
  it('writes every pattern on its grid', () => {
    for (const s of SIGNATURE_SOUNDS) for (const l of s.layers) {
      if (l.simple !== 'hold') for (const p of l.simple) expect(p, s.name).toMatch(/^[0-9rfoxX.]{16}$/)
      if (l.compound !== 'hold') for (const p of l.compound) expect(p, s.name).toMatch(/^[0-9rfoxX.]{12}$/)
    }
    const used = new Set(SIGNATURE_SOUNDS.flatMap((s) => s.layers.map((l) => l.voice)))
    for (const v of SIGNATURE_VOICES) if (v !== 'rise' && v !== 'boom') expect(used).toContain(v)
  })

  it('stays inside the bar and on the chord, in every meter, part and intensity', () => {
    const wrong: unknown[] = []
    let checked = 0
    for (const { id } of SIGNATURE_SOUNDS) for (const [beatsPerBar, compound] of [[4, false], [3, false], [2, false], [6, true], [12, true]] as const)
      for (const part of parts) for (const intensity of [1, 3, 5]) for (const barIndex of [0, 1, 2, 3]) {
        const i = input({ sound: id, beatsPerBar, compound, part, intensity, barIndex })
        const bar = i.chords[barIndex]
        for (const n of signatureBar(i)) {
          const chord = bar[Math.min(bar.length - 1, Math.floor(n.at / (beatsPerBar / bar.length)))]
          const inBar = n.at >= 0 && n.at < beatsPerBar && n.velocity > 0 && n.velocity <= 1
          const inChord = isUnpitched(n.voice) || n.midi % 12 === chord.bass || chord.intervals.some((x) => (chord.root + x) % 12 === n.midi % 12)
          if (!inBar || !inChord) wrong.push({ id, part, chord: chord.symbol, ...n })
          checked++
        }
      }
    expect(wrong).toEqual([])
    expect(checked).toBeGreaterThan(10_000)
  })

  it('grows with intensity, and every sound is different', () => {
    const bars = (sound: SignatureBarInput['sound'], intensity: number) =>
      [0, 1].flatMap((barIndex) => signatureBar(input({ sound, intensity, barIndex, part: intensity > 3 ? 'mainB' : 'mainA' })))
    for (const { id, mood } of SIGNATURE_SOUNDS) {
      if (mood === 'praise') expect(bars(id, 5).length, id).toBeGreaterThan(bars(id, 1).length)
      expect(bars(id, 1).length, id).toBeGreaterThan(0)
    }
    expect(new Set(SIGNATURE_SOUNDS.map((s) => JSON.stringify(s.layers))).size).toBe(SIGNATURE_SOUNDS.length)
  })

  it('needs no chords to clap, leaves space in a break, and lands in a new section', () => {
    expect(new Set(signatureBar(input({ chords: [] })).map((n) => n.voice))).toEqual(new Set(['clap']))
    expect(signatureBar(input({ part: 'break' })).every((n) => isUnpitched(n.voice))).toBe(true)
    expect(signatureBar(input({ barIndex: 0 })).some((n) => n.voice === 'boom')).toBe(true)
    const rise = signatureBar(input({ part: 'fill' })).find((n) => n.voice === 'rise')!
    expect(rise.at + rise.length).toBe(4)
  })

  it('changes chord on any beat when it follows a live player', () => {
    const notes = signatureBar(input({ sound: 'upper-room', live: true, chords: parseChordLine('G'), intensity: 2 })).filter((n) => n.voice === 'choirOoh')
    expect([...new Set(notes.map((n) => n.at))]).toEqual([0, 1, 2, 3])
    expect(notes.every((n) => isSustained(n.voice) && n.length === 1)).toBe(true)
  })

  it('is saved with the band, and an unknown sound is dropped', () => {
    expect(sanitizeBand({ ...DEFAULT_BAND, signature: 'throne-room' }).signature).toBe('throne-room')
    expect(sanitizeBand({ ...DEFAULT_BAND, signature: 'nope' })).not.toHaveProperty('signature')
    expect(sanitizeBand(DEFAULT_BAND)).toEqual(DEFAULT_BAND)
  })
})
