import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { App } from '../../src/renderer/src/App'
import { createBrowserBridge } from '../../src/renderer/src/bridge'
import { SettingsProvider } from '../../src/renderer/src/settings/SettingsContext'
import { PerformanceProvider } from '../../src/renderer/src/audio/PerformanceContext'
import { Guests, type GuestEngine, type GuestStage } from '../../src/renderer/src/audio/guests'
import type { GuitarNote } from '../../src/renderer/src/audio/guitarRig'
import type { HandBeat } from '../../src/renderer/src/audio/handRig'
import type { SaxNote } from '../../src/renderer/src/audio/saxRig'
import { shapeOf, Tape, wavOf, type Take } from '../../src/renderer/src/audio/tape'
import { initialLiveState, type LiveState } from '../../src/renderer/src/live/stageLogic'
import { parseChordLine } from '../../src/shared/band/harmony'

beforeEach(() => { window.localStorage.clear() })
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals() })

/** A stage with one G D Em C round, whose clock is moved by hand. */
function room(section = 'Intro') {
  let time = 0
  const strums: (GuitarNote & { at: number })[] = [], blown: [string, SaxNote][] = [], clocks: ((b: HandBeat | null) => void)[] = []
  let cut: (s: unknown) => void = () => undefined
  const engine: GuestEngine = {
    now: () => time, prepareGuitar: async () => true, setGuitar: vi.fn(), pluckGuitar: (n) => { strums.push({ ...n, at: time + n.delay! }) }, hushGuitar: vi.fn(),
    prepareSax: async () => true, setSax: vi.fn(), playSax: (n, who) => { blown.push([who!, n]) }, restSax: vi.fn(),
    onDrumHit: (l) => { cut = l as typeof cut; return () => undefined }
  }
  const state: LiveState = { ...initialLiveState({ bpm: 120, timeSignature: '4/4' }), sections: [{ name: section, bars: 8, chords: 'G | D | Em | C' }] }
  const bars = parseChordLine('G | D | Em | C')
  const stage: GuestStage = {
    getState: () => state, onClock: (l) => { clocks.push(l); return () => undefined }, displayedPattern: () => null,
    band: { chordNow: (s) => bars[(s.barInSection - 1) % 4][0], chordsFor: () => bars }
  }
  const guests = new Guests(engine, stage, () => ({ start: () => undefined, stop: () => undefined }) as never)
  const play = (count: number) => {
    state.transport = 'playing'
    for (let i = 0; i < count * 4; i++) {
      state.bar = state.barInSection = Math.floor(i / 4) + 1
      state.beat = (i % 4) + 1
      const beat = { time: time + 0.2, length: 0.5, bar: state.bar, beat: state.beat, perBar: 4, compound: false } as HandBeat
      clocks.forEach((c) => c(beat))
      for (let k = 0; k < 10; k++) { time += 0.05; for (const g of [guests['guitar'], guests['horns'].sax, guests['horns'].trumpet]) g.tick() }
    }
  }
  const stop = () => { state.transport = 'stopped'; clocks.forEach((c) => c(null)); cut(null) }
  return { guests, engine, state, strums, blown, play, stop }
}

describe('Guests', () => {
  it('play along in rehearsal, the guitar on the chords of the song', () => {
    const r = room()
    r.guests.enter('studio')
    r.play(4)
    expect(r.strums.length).toBeGreaterThan(20)
    // G, D, Em and C between them use no note outside the key of G.
    for (const n of r.strums) expect([0, 2, 4, 6, 7, 9, 11]).toContain(n.midi % 12)
    expect(r.blown.length).toBeGreaterThan(0)
  })
  it('start on the first beat of the band, not before it', () => {
    const r = room()
    r.guests.enter('studio')
    r.play(1)
    expect(r.strums[0].at).toBeCloseTo(0.2)
  })
  it('never join a service', () => {
    const r = room()
    r.guests.enter('studio')
    r.guests.enter('live-stage')
    r.play(4)
    expect([r.strums.length, r.blown.length]).toEqual([0, 0])
    r.stop()
    // Nor one that is started from Home after a rehearsal.
    r.guests.enter('studio')
    r.guests.enter('home')
    r.play(4)
    expect([r.strums.length, r.blown.length]).toEqual([0, 0])
  })
  it('stay out when a service is already playing, until one is called in', () => {
    const r = room()
    r.state.transport = 'playing'
    r.guests.enter('studio')
    expect(r.guests.getState().here).toBe(false)
    r.guests.invite('guitar')
    expect(r.guests.getState()).toMatchObject({ here: true, on: { guitar: true, sax: false, trumpet: false } })
  })
  it('fall silent when everything is cut', () => {
    const r = room()
    r.guests.enter('studio')
    r.play(2)
    r.stop()
    const before = r.strums.length + r.blown.length
    for (let i = 0; i < 20; i++) for (const g of [r.guests['guitar'], r.guests['horns'].sax]) g.tick()
    expect(r.strums.length + r.blown.length).toBe(before)
  })
  it('let one horn lead while the other listens', () => {
    const r = room('Verse')
    r.guests.enter('studio')
    r.guests.spotlight('trumpet')
    r.play(8)
    expect(new Set(r.blown.map(([who]) => who))).toEqual(new Set(['trumpet']))
  })
  it('give way to their own studio', () => {
    const r = room()
    r.guests.enter('studio')
    r.guests.enter('guitar-studio')
    r.play(4)
    expect(r.strums).toHaveLength(0)
    expect(r.blown.length).toBeGreaterThan(0)
  })
})

describe('Recording', () => {
  it('draws the loudest moments and writes a file any player can read', async () => {
    expect(shapeOf([0, 0.5, 0.25, 0], 2)).toEqual([1, 0.5])
    const wav = wavOf([new Float32Array([0, 1]), new Float32Array([0, -1])], 48000)
    const v = new DataView(await wav.arrayBuffer())
    expect([v.byteLength, v.getUint16(22, true), v.getUint32(24, true), v.getInt16(48, true), v.getInt16(50, true)]).toEqual([52, 2, 48000, 32767, -32767])
  })
  it('keeps a take, names the next one apart, and ends it after the band', async () => {
    vi.useFakeTimers()
    class Recorder {
      static isTypeSupported = () => true
      state = 'inactive'; mimeType = 'audio/webm'
      ondataavailable: ((e: { data: Blob }) => void) | null = null
      onstop: (() => void) | null = null
      start() { this.state = 'recording' }
      stop() { this.state = 'inactive'; this.ondataavailable!({ data: new Blob(['x']) }); this.onstop!() }
    }
    vi.stubGlobal('MediaRecorder', Recorder)
    const kept: Take[] = [], close = vi.fn()
    let clock: (b: unknown) => void = () => undefined
    const tape = new Tape({ ensureRunning: async () => undefined, tape: () => ({ stream: {} as MediaStream, level: () => 0.5, alive: () => true, close }) },
      { onClock: (l) => { clock = l; return () => undefined } }, { all: async () => [], set: async (_, t) => kept.push(t), delete: async () => undefined })
    await vi.advanceTimersByTimeAsync(0)
    for (let i = 0; i < 2; i++) {
      await tape.start('Praise')
      clock({})
      await vi.advanceTimersByTimeAsync(2000)
      clock(null)
      await vi.advanceTimersByTimeAsync(3000)
      expect(tape.getState().recording).not.toBeNull()
      await vi.advanceTimersByTimeAsync(1000)
      expect(tape.getState().recording).toBeNull()
    }
    expect(kept.map((t) => t.name)).toEqual(['Praise', 'Praise 2'])
    expect(close).toHaveBeenCalledTimes(2)
    vi.useRealTimers()
  })
})

describe('Rehearse', () => {
  it('has the whole band on the stage, and gives it chords', async () => {
    window.location.hash = '#/studio'
    const bridge = createBrowserBridge(window.localStorage)
    render(<SettingsProvider bridge={bridge}><PerformanceProvider><App /></PerformanceProvider></SettingsProvider>)
    expect(await screen.findByRole('heading', { name: 'Rehearse', level: 1 })).toBeInTheDocument()
    const band = within(screen.getByRole('region', { name: 'Band' }))
    expect(band.getAllByRole('button').map((b) => b.textContent)).toEqual(['Organ', 'Keys', 'Bass', 'Guitar', 'Sax', 'Trumpet', 'Percussion'])
    const sax = band.getByRole('button', { name: 'Sax' })
    await waitFor(() => expect(sax).toHaveAttribute('aria-pressed', 'true'))
    fireEvent.click(sax)
    expect(sax).toHaveAttribute('aria-pressed', 'false')
    expect(JSON.parse(window.localStorage.getItem('levora.guests')!)).toEqual({ guitar: true, sax: false, trumpet: true })
    // A horn that takes the lead comes in for it.
    fireEvent.click(screen.getByRole('button', { name: 'Sax solo' }))
    expect(sax).toHaveAttribute('aria-pressed', 'true')

    fireEvent.click(screen.getByRole('button', { name: /Give the band chords/ }))
    const pick = within(screen.getByRole('region', { name: 'Chords for the band' }))
    fireEvent.click(pick.getByRole('button', { name: 'D' }))
    await act(async () => { fireEvent.click(pick.getByRole('button', { name: /^Anthem/ })) })
    await waitFor(async () => expect((await bridge.getSettings()).band.vamp).toBe('D | A | Bm | G'))
  })
})
