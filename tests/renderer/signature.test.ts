import { describe, expect, it, vi } from 'vitest'
import { SIGNATURE_SOUNDS, SIGNATURE_VOICES, isSustained } from '@shared/band/signature'
import { badChords, parseChordLine } from '@shared/band/harmony'
import { sanitizeBand } from '@shared/band/settings'
import { PITCHES, RATE, hz, renderSignature } from '../../src/renderer/src/audio/signatureRender'
import { BandPlayer } from '../../src/renderer/src/audio/bandPlayer'
import { scheduleBand } from '../../src/renderer/src/audio/performance'
import { signatureSong } from '../../src/renderer/src/live/signatureSongs'
import { repertoire, stageBands, stageScores } from '../../src/renderer/src/live/repertoire'
import { initialLiveState } from '../../src/renderer/src/live/stageLogic'

const level = (x: Float32Array, f: number, from = 0, n = RATE / 2): number => {
  let re = 0, im = 0
  for (let i = 0; i < n; i++) { const a = (2 * Math.PI * f * i) / RATE; re += x[from + i] * Math.cos(a); im += x[from + i] * Math.sin(a) }
  return Math.hypot(re, im) / n
}

describe('the instruments', () => {
  it('are clean: audible, never clipped, no jump at the end', () => {
    for (const v of SIGNATURE_VOICES) {
      const x = renderSignature(v, PITCHES[v][0])
      let peak = 0
      for (const s of x) peak = Math.max(peak, Math.abs(s))
      expect(Math.abs(peak - 0.9), v).toBeLessThan(0.02)
      // A held note's end must run on into its beginning; every other note must fade to nothing.
      const step = Math.abs((isSustained(v) ? x[0] : 0) - x[x.length - 1])
      let usual = 0
      for (let i = 1; i < x.length; i++) usual = Math.max(usual, Math.abs(x[i] - x[i - 1]))
      expect(step, v).toBeLessThanOrEqual(usual)
    }
  }, 20_000)

  it('are in tune', () => {
    for (const v of ['kora', 'kalimba', 'balafon', 'glass', 'choirOoh', 'logDrum'] as const) {
      const midi = PITCHES[v][1]
      const x = renderSignature(v, midi)
      const at = (cents: number) => level(x, hz(midi) * 2 ** (cents / 1200), 3200)
      expect(at(0), v).toBeGreaterThan(at(100) * 1.5)
      expect(at(0), v).toBeGreaterThan(at(-100) * 1.5)
    }
  }, 20_000)

  it('cover every note they are asked for within three semitones', () => {
    for (const v of ['kora', 'kalimba', 'balafon', 'logDrum', 'choirAh', 'choirOoh', 'glass'] as const) {
      const p = PITCHES[v]
      for (let i = 1; i < p.length; i++) expect(p[i] - p[i - 1]).toBeLessThanOrEqual(5)
    }
  })
})

describe('the arrangements', () => {
  it('are all in the library with their own band, groove and readable chords', () => {
    for (const { id, name } of SIGNATURE_SOUNDS) {
      const { song, band, groove } = signatureSong(id)
      expect(repertoire.find((r) => r.song.id === song.id)?.song.title).toBe(name)
      expect(stageBands.get('starter:' + song.id)).toEqual(band)
      expect(stageScores.get(song.grooves[song.feel])).toEqual(groove)
      expect(groove.timeSignature).toBe(song.timeSignature)
      for (const s of song.sections) {
        expect(badChords(s.chords)).toEqual([])
        expect(s.bars % parseChordLine(s.chords).length, `${name} ${s.name}`).toBe(0)
      }
      expect(sanitizeBand(band)).toEqual(band)
    }
  })

  it('plays the instruments beat by beat, over any song, and silences them when switched off', () => {
    const band = new BandPlayer()
    const { groove, band: settings } = signatureSong('highlife-sunrise')
    band.settings = settings
    const playSignature = vi.fn()
    const state = { ...initialLiveState({ bpm: 100, timeSignature: '4/4' }), transport: 'playing' as const, intensity: 4 as const, sections: [{ name: 'A', bars: 4, chords: 'D | G' }], bar: 1, barInSection: 1 }
    for (let beat = 1; beat <= 4; beat++)
      scheduleBand({ playSignature }, band, { ...state, beat }, { groove, part: 'mainB', startBar: 1 }, beat, 0.6)
    const voices = new Set(playSignature.mock.calls.map(([n]) => n.voice))
    expect(voices).toEqual(new Set(['kora', 'balafon', 'clap', 'choirOoh', 'boom']))
    for (const [, time] of playSignature.mock.calls) expect(time).toBeGreaterThanOrEqual(1)

    const silenced = vi.fn()
    band.onSilence = silenced
    band.settings = { ...settings, signature: undefined }
    expect(silenced).toHaveBeenCalledWith('signature')
    expect(band.signatureForBeat({ ...state, beat: 1 }, { groove, part: 'mainB' })).toEqual([])
  })
})
