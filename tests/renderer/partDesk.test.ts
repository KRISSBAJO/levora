import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PartDesk } from '../../src/renderer/src/audio/partDesk'
import { PerformanceController, type PerformanceOutput } from '../../src/renderer/src/audio/performance'
import { DEFAULT_BAND } from '../../src/shared/band/settings'
import { newLayer, type HandScene } from '../../src/shared/band/handPanel'
import type { HandPart } from '../../src/shared/band/handPart'

const scene: HandScene = { knob: 1, layers: [newLayer('piano'), null, null, null, null, null, null, null] }
const SONG = { title: 'First', key: 'G', bpm: 60, timeSignature: '4/4', feel: 'worship', intensity: 2, autoEnding: true, sections: [{ name: 'Verse', bars: 2, chords: 'G | C' }, { name: 'Chorus', bars: 2, chords: 'G | D' }] }

/** A stage and a desk on one made-up clock. */
function studio(saved: unknown[] = []) {
  let clock = 0
  const ticks = new Set<() => void>()
  const source = () => {
    let cb: (() => void) | null = null
    const stop = (): void => { if (cb) ticks.delete(cb); cb = null }
    return { start: (f: () => void) => { cb = f; ticks.add(f) }, stop, dispose: stop } as never
  }
  const band: { midi: number; time: number }[] = []
  const out: PerformanceOutput = {
    now: () => clock, outputLatency: 0, ensureRunning: async () => undefined, idle: () => undefined, trigger: () => undefined, stopAll: () => undefined, panic: () => undefined,
    onReset: () => () => undefined, playKeys: (n, time) => void band.push({ midi: n.midi, time }), holdPad: () => undefined
  }
  const pc = new PerformanceController(out, { bpm: 60, timeSignature: '4/4' }, source())
  pc.band.settings = { ...DEFAULT_BAND, keys: { ...DEFAULT_BAND.keys, on: true } }
  const heard: { midi: number; at: number; until: number | null }[] = []
  const kept = new Map<string, HandPart>()
  const desk = new PartDesk({
    outputLatency: 0, ensureRunning: async () => undefined, prepareConcert: async () => true, idle: () => undefined,
    part: {
      now: () => clock, moveHand: () => undefined, restHand: () => undefined, tune: () => undefined,
      playHand: (_s, midi, _v, delay = 0) => {
        const n = { midi, at: clock + delay, until: null as number | null }
        heard.push(n)
        return { release: (d = 0) => { n.until ??= clock + d } }
      }
    }
  }, pc, { all: async () => saved, set: async (id, p) => void kept.set(id, p), delete: async (id) => void kept.delete(id) }, source)
  const advance = async (seconds: number): Promise<void> => {
    for (const end = clock + seconds; clock < end - 1e-9; clock += 0.02) {
      ticks.forEach((t) => t())
      await vi.advanceTimersByTimeAsync(20)
    }
  }
  const load = (song: object): void => pc.dispatch({ type: 'load-song', song: song as never })
  load(SONG)
  return { pc, desk, heard, kept, band, advance, load, now: () => clock }
}
const play = async (s: ReturnType<typeof studio>, midi: number, length: number): Promise<void> => {
  const end = s.desk.note(midi, 0.7, 0, undefined, 'verse', scene)
  await s.advance(length)
  end?.()
}

describe('Recording a part', () => {
  beforeEach(() => void vi.useFakeTimers())
  afterEach(() => void vi.useRealTimers())

  it('on my own: starts with the first note and plays back as it was played', async () => {
    const s = studio()
    await s.advance(0.1)
    s.desk.record(false)
    await s.advance(3)
    await play(s, 60, 0.5)
    await play(s, 64, 1)
    const part = s.desk.finish()!
    expect(part.notes.map((n) => [n.bar, Math.round(n.beat * 10) / 10, Math.round(n.length * 10) / 10])).toEqual([[1, 0, 0.5], [1, 0.5, 1]])
    expect([...s.kept.keys()]).toEqual([part.id])
    await s.desk.hear(part.id)
    await s.advance(6)
    expect(s.heard.map((n) => n.midi)).toEqual([60, 64])
    expect(s.heard[1].at - s.heard[0].at).toBeCloseTo(0.5, 1)
    expect(s.heard[1].until! - s.heard[1].at).toBeCloseTo(1, 1)
    expect(s.desk.getState().hearing).toBeNull()
  })

  it('keeps nothing when nothing was played', () => {
    const s = studio()
    s.desk.record(false)
    expect(s.desk.finish()).toBeNull()
    expect(s.desk.getState()).toMatchObject({ parts: [], recording: null })
  })

  it('with the band: starts it, rests its keys, and gives it the part in time, in the key of the day', async () => {
    const s = studio()
    await s.advance(0.1)
    s.desk.record(true)
    // One bar of count, then the third beat of the first bar.
    while (!(s.pc.getState().transport === 'playing' && s.pc.getState().beat === 3)) await s.advance(0.02)
    await play(s, 67, 1)
    expect(s.band).toEqual([])
    const part = s.desk.finish()!
    expect(s.pc.getState().transport).toBe('stopped')
    expect(part).toMatchObject({ withBand: true, song: 'First', tonic: 7 })
    expect(part.notes[0]).toMatchObject({ section: 0, visit: 0, bar: 1, midi: 67 })
    expect(part.notes[0].beat).toBeCloseTo(2, 0)

    s.desk.give(part.id, true)
    await s.advance(0.5)
    s.load({ ...SONG, key: 'A', sections: SONG.sections.map((x, i) => ({ ...x, chords: ['A | D', 'A | E'][i] })) })
    s.pc.dispatch({ type: 'play' })
    const from = s.now()
    await s.advance(5)
    expect(s.heard.map((n) => n.midi)).toEqual([69])
    expect(s.heard[0].at - from).toBeCloseTo(2, 0)
    expect(s.band).toEqual([])
    // Taken back, the band's own keys return.
    s.desk.give(part.id, false)
    await s.advance(5)
    expect(s.band.length).toBeGreaterThan(0)
  })

  it('stopping the band lets every note of the part go', async () => {
    const s = studio()
    await s.advance(0.1)
    s.desk.record(true)
    while (s.pc.getState().transport !== 'playing') await s.advance(0.02)
    await play(s, 60, 3)
    const part = s.desk.finish()!
    s.desk.give(part.id, true)
    s.heard.length = 0
    s.pc.dispatch({ type: 'play' })
    await s.advance(1.5)
    expect(s.heard).toHaveLength(1)
    expect(s.heard[0].until).toBeNull()
    s.pc.dispatch({ type: 'stop' })
    await s.advance(0.1)
    expect(s.heard[0].until).toBeLessThanOrEqual(s.now())
  })

  it('a song has one part at most, and only that song', async () => {
    const s = studio()
    for (let i = 0; i < 2; i++) {
      s.desk.record(false)
      await play(s, 60 + i, 0.3)
      s.desk.finish()
    }
    const [b, a] = s.desk.getState().parts
    s.desk.give(a.id, true)
    s.desk.give(b.id, true)
    expect(s.desk.getState().parts.map((p) => p.given)).toEqual([true, false])
    expect(s.desk.givenFor('First')?.id).toBe(b.id)
    expect(s.desk.givenFor('Second')).toBeNull()
    s.desk.remove(b.id)
    expect(s.desk.givenFor('First')).toBeNull()
  })

  it('leaves out what it cannot read', async () => {
    const s = studio([null, { id: 'x' }, 7])
    await s.advance(0.1)
    expect(s.desk.getState()).toMatchObject({ ready: true, parts: [] })
  })
})
