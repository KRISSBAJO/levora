import { describe, expect, it } from 'vitest'
import { EAR_RATE } from '../../src/shared/ai/singer'
import { DEFAULT_BAND } from '../../src/shared/band/settings'
import { PerformanceController, type PerformanceOutput } from '../../src/renderer/src/audio/performance'
import type { TickSource } from '../../src/renderer/src/audio/timer'
import { songToStage } from '../../src/renderer/src/live/songStage'
import type { StageSong } from '../../src/renderer/src/live/stageLogic'
import { SingerDesk, type SingerChoices, type SingerState } from '../../src/renderer/src/singer/singerDesk'
import { stageTunes, type StageTune } from '../../src/renderer/src/singer/tunes'
import { sing, type Sung } from '../voice'

const tunes = stageTunes()
export const tuneOf = (title: string): StageTune => tunes.find((t) => t.title === title)!
/** The band's clock and the microphone's clock never agree. */
const APART = 300
const LATENCY = 0.04

/** A stage with a band on it, and a singer in front, in made-up time. */
export function room(o: { song?: StageSong; known?: StageTune[]; choices?: Partial<SingerChoices>; service?: boolean } = {}) {
  let now = 10
  const ticks: { fn: (() => void) | null } = { fn: null }
  const source: TickSource = { start: (f) => { ticks.fn = f }, stop: () => { ticks.fn = null } }
  const output: PerformanceOutput = {
    now: () => now + APART, outputLatency: LATENCY, ensureRunning: async () => {}, idle() {}, trigger() {}, stopAll() {}, panic() {}, onReset: () => () => {},
    playBass: (n) => void bass.push(n.midi)
  }
  const bass: number[] = []
  const controller = new PerformanceController(output, { bpm: 72, timeSignature: '4/4' }, source)
  controller.band.settings = { ...DEFAULT_BAND, bass: { ...DEFAULT_BAND.bass, on: true }, arrangement: 'everyone' }
  if (o.song) controller.dispatch({ type: 'load-song', song: o.song })
  const beats: { t: number; beat: number; section: number; bar: number }[] = []
  controller.onClock((b) => b && beats.push({ t: b.time - APART + LATENCY, beat: b.beat, section: controller.getState().sectionIndex, bar: controller.getState().barInSection }))
  const asked: string[] = []
  const desk = new SingerDesk({
    controller, output, clock: () => now, tunes: () => o.known ?? tunes,
    putOn: (t, by) => {
      asked.push(t?.title ?? '')
      if (o.service && !by) return false
      controller.dispatch({ type: 'load-song', song: t && songToStage(t.song) })
      return true
    },
    transpose: (n) => { controller.band.settings = { ...controller.band.settings, transpose: n } }
  })
  desk.choose({ auto: true, beat: true, energy: true, ...o.choices })
  desk.start()
  const states: SingerState[] = []
  /** Sings, or is silent, from now on. Returns when it began. */
  const hear = async (sung: Sung | number, each?: (t: number) => void): Promise<number> => {
    const from = now
    const sound = typeof sung === 'number' ? new Float32Array(sung * EAR_RATE) : sung.sound
    for (let k = 0; k + 1600 <= sound.length; k += 1600) {
      for (let i = 0; i < 5; i++) {
        now += 0.02
        ticks.fn?.()
      }
      desk.hear(sound.subarray(k, k + 1600), now)
      await null
      states.push(desk.getState())
      each?.(now)
    }
    return from
  }
  return { controller, desk, beats, bass, states, asked, hear, clock: () => now }
}
/** How far the band's beats are from the singer's, in seconds, over the last `n` beats. */
export const apart = (beats: { t: number; beat: number }[], sung: Sung, from: number, until: number, perBar: number): number[] => {
  const all: number[] = []
  for (let b = 0; ; b++) {
    const t = from + sung.timeOf(b)
    if (t > until) return all
    const near = beats.filter((x) => (((b % perBar) + perBar) % perBar) + 1 === x.beat).map((x) => x.t - t)
    if (beats.length && t > beats[0].t - 0.2 && near.length) all.push(near.reduce((a, x) => (Math.abs(x) < Math.abs(a) ? x : a)))
  }
}
const worst = (xs: number[]): number => Math.max(...xs.map(Math.abs))

describe('a hymn it knows', () => {
  it('finds the song, the key and the bar, and comes in on beat 1', async () => {
    const r = room()
    const tune = tuneOf('Amazing Grace')
    const voice = sing(tune, { shift: -4, bpm: 76, beats: 45, seed: 3 })
    const from = await r.hear(voice)
    const s = r.controller.getState()
    expect(s.songTitle).toBe('Amazing Grace')
    expect(r.controller.band.settings.transpose).toBe(-4)
    expect(s.transport).toBe('playing')
    expect(r.beats[0].beat).toBe(1)
    // In within half the verse, at the bar being sung.
    const first = (r.beats[0].t - from - voice.timeOf(0)) / (60 / 76) / 3
    expect(first).toBeLessThan(9)
    expect(r.beats[0].bar).toBe(Math.round(first) + 1)
    expect(s.sections[r.beats[0].section].name).toBe('Verse 1')
    expect(worst(apart(r.beats, voice, from, r.clock() - 1, 3))).toBeLessThan(0.1)
  }, 30000)
  it('slows down and speeds up with the singer', async () => {
    for (const drift of [0.9, 1.1]) {
      const r = room()
      const tune = tuneOf('What a Friend We Have in Jesus')
      const voice = sing(tune, { shift: 2, bpm: 84, beats: 64, drift, seed: 5 })
      const from = await r.hear(voice)
      const miss = apart(r.beats, voice, from, r.clock() - 1.5, 4)
      expect(miss.length).toBeGreaterThan(24)
      expect(worst(miss)).toBeLessThan(0.17)
      const { bpm } = r.controller.getState()
      expect(Math.abs(bpm - 84 * drift)).toBeLessThan(4)
    }
  }, 60000)
  it('leaves a service alone unless it is asked', async () => {
    const r = room({ service: true })
    const tune = tuneOf('Amazing Grace')
    await r.hear(sing(tune, { bpm: 80, beats: 27 }))
    expect(r.controller.getState().transport).toBe('stopped')
    expect(r.desk.getState()).toMatchObject({ stage: 'ready', song: 'Amazing Grace' })
    r.desk.bringIn()
    await r.hear(sing(tune, { bpm: 80, beats: 9, from: 27, wait: 0 }))
    expect(r.controller.getState().transport).toBe('playing')
  }, 30000)
})

describe('a song it does not know', () => {
  const tune = tuneOf('Joyful, Joyful, We Adore Thee')
  const known = tunes.filter((t) => t !== tune)
  it('plays the beat over the home note', async () => {
    const r = room({ known })
    const voice = sing(tune, { shift: -3, bpm: 100, beats: 64, seed: 8 })
    const from = await r.hear(voice)
    expect(r.controller.getState().transport).toBe('playing')
    expect(r.controller.getState().songTitle).toBe('')
    // G down three is E.
    expect(r.controller.band.pedal?.symbol).toBe('E5')
    expect(Math.abs(r.controller.getState().bpm - 100)).toBeLessThan(3)
    const near = r.beats.filter((b) => b.t < r.clock() - 1).map((b) => { const x = (b.t - from - voice.timeOf(0)) / 0.6; return Math.abs(x - Math.round(x)) * 0.6 })
    expect(Math.max(...near)).toBeLessThan(0.1)
    // The home note and its fifth, nothing else.
    expect(r.bass.every((m) => [4, 11].includes(m % 12))).toBe(true)
    expect(r.bass.some((m) => m % 12 === 4)).toBe(true)
  }, 30000)
  it('moves the song on the stage to the singer’s key', async () => {
    const song = songToStage(tune.song)
    const r = room({ known, song })
    await r.hear(sing(tune, { shift: 3, bpm: song.bpm * 1.05, beats: 48, seed: 4 }))
    expect(r.controller.getState().transport).toBe('playing')
    expect(r.controller.band.settings.transpose).toBe(3)
    expect(r.controller.band.pedal).toBeNull()
  }, 30000)
})

describe('the operator is in charge', () => {
  const tune = tuneOf('Amazing Grace')
  it('never comes back by itself after Stop', async () => {
    const r = room()
    const voice = sing(tune, { bpm: 80, beats: 45 })
    await r.hear(voice, () => { if (r.beats.length === 6) r.controller.dispatch({ type: 'stop' }) })
    expect(r.desk.getState().stage).toBe('resting')
    expect(r.controller.getState().transport).toBe('stopped')
    r.desk.again()
    await r.hear(voice)
    expect(r.controller.getState().transport).toBe('playing')
  }, 30000)
  it('waits to be asked when it may not come in by itself', async () => {
    const r = room({ choices: { auto: false } })
    await r.hear(sing(tune, { bpm: 80, beats: 27 }))
    expect(r.controller.getState().transport).toBe('stopped')
    expect(r.desk.getState().stage).toBe('ready')
  }, 30000)
  it('does nothing while the stage is locked, or in a silent or noisy room', async () => {
    const r = room()
    r.controller.dispatch({ type: 'lock', locked: true })
    await r.hear(sing(tune, { bpm: 80, beats: 30 }))
    expect(r.controller.getState().transport).toBe('stopped')
    const q = room()
    await q.hear(20)
    const noise = new Float32Array(20 * EAR_RATE).map((_, i) => 0.05 * Math.sin(i * i * 0.37))
    await q.hear({ sound: noise, timeOf: () => 0 })
    expect(q.controller.getState().transport).toBe('stopped')
    expect(q.desk.getState().stage).toBe('waiting')
  }, 30000)
  it('holds steady through a long silence', async () => {
    const r = room()
    await r.hear(sing(tune, { bpm: 80, beats: 36 }))
    const { bpm } = r.controller.getState()
    await r.hear(8)
    expect(r.controller.getState().transport).toBe('playing')
    expect(r.controller.getState().bpm).toBe(bpm)
  }, 30000)
  it('offers a new key, and moves only when told', async () => {
    const r = room()
    await r.hear(sing(tune, { bpm: 80, beats: 48 }))
    expect(r.controller.band.settings.transpose).toBe(0)
    await r.hear(sing(tune, { bpm: 80, beats: 45, shift: 1, wait: 0.05 }))
    expect(r.controller.band.settings.transpose).toBe(0)
    expect(r.desk.getState().offer).toEqual({ shift: 1, name: 'Ab' })
    r.desk.takeOffer()
    expect(r.controller.band.settings.transpose).toBe(1)
  }, 30000)
})

describe('a loud stage', () => {
  it('is not led astray by its own band in the microphone', async () => {
    const r = room()
    const tune = tuneOf('What a Friend We Have in Jesus')
    const voice = sing(tune, { bpm: 88, drift: 0.94, beats: 56, seed: 4 })
    const { sound } = voice
    const peak = sound.reduce((a, v) => Math.max(a, Math.abs(v)), 0)
    const from = r.clock()
    let done = 0
    await r.hear(voice, () => {
      for (; done < r.beats.length; done++) {
        const at = Math.round((r.beats[done].t + 0.01 - from) * EAR_RATE)
        for (let i = 0; i < 6400 && at + i < sound.length; i++) {
          const bass = Math.sin((2 * Math.PI * 98 * i) / EAR_RATE) * Math.exp(-i / 4000)
          sound[at + i] += 0.25 * peak * (bass + Math.sin(i * i * 0.37) * Math.exp(-i / 500))
        }
      }
    })
    expect(worst(apart(r.beats, voice, from, r.clock() - 1.5, 4))).toBeLessThan(0.17)
  }, 30000)
})
