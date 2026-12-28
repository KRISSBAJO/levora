import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AFTERS, closeTempos, findKey, glide, keyLabel, leadingChord, padNotes, readKey, type After, type SongKey } from '../../src/shared/band/flow'
import { sanitizeSetlist, songItem } from '../../src/shared/setlist'
import { PerformanceController, type PerformanceOutput } from '../../src/renderer/src/audio/performance'
import { describeNext, initialLiveState, liveReducer, nextUp, type LiveAction, type LiveState, type StageSong } from '../../src/renderer/src/live/stageLogic'
import { DEFAULT_BAND } from '../../src/shared/band/settings'

const song = (title: string, more: Partial<StageSong> = {}): StageSong => ({
  title, key: 'G', bpm: 72, timeSignature: '4/4', feel: 'worship', intensity: 2, autoEnding: true,
  sections: [{ name: 'Verse', bars: 2, chords: 'G | D' }], ...more
})
const run = (s: LiveState, ...a: LiveAction[]): LiveState => a.reduce(liveReducer, s)
const ticks = (s: LiveState, n: number): LiveState => run(s, ...Array<LiveAction>(n).fill({ type: 'tick' }))
const onStage = (after: After, next: StageSong | null, first = song('First')): LiveState =>
  run(initialLiveState({ bpm: 90, timeSignature: '4/4' }), { type: 'load-song', song: first }, { type: 'onward', onward: { after, song: next } }, { type: 'play' })

describe('keys and tempos', () => {
  it('reads a key as people write it, or hears it in the chords', () => {
    expect(['G', 'Bb minor', 'F#m', 'C major', 'Cmaj', 'eb'].map((k) => keyLabel(readKey(k)!))).toEqual(['G', 'Bb minor', 'F# minor', 'C', 'C', 'Eb'])
    expect(readKey('unknown')).toBeNull()
    expect(keyLabel(findKey('', ['D G | A D'])!)).toBe('D')
    expect(findKey('', [])).toBeNull()
  })
  it('leads home with the dominant and holds a chord without a third', () => {
    expect([0, 5, 7, 10, 3].map((tonic) => leadingChord({ tonic, minor: false }))).toEqual(['G7', 'C7', 'D7', 'F7', 'Bb7'])
    for (let tonic = 0; tonic < 12; tonic++) {
      const notes = padNotes({ tonic, minor: false })
      expect(notes[0] % 12).toBe(tonic)
      expect(notes[0]).toBeGreaterThanOrEqual(41)
      expect(notes[0]).toBeLessThanOrEqual(52)
      expect(notes.some((n) => [3, 4].includes((n - tonic + 120) % 12))).toBe(false)
    }
  })
  it('glides evenly between close tempos only', () => {
    expect(closeTempos(72, 80)).toBe(true)
    expect(closeTempos(72, 128)).toBe(false)
    const g = [1, 2, 3, 4].map((b) => glide(70, 84, b, 4))
    expect(g).toEqual([...g].sort((a, b) => a - b))
    expect(g[0]).toBeGreaterThan(70)
    expect(g[3]).toBeLessThan(84)
  })
})

describe('what happens when a song ends', () => {
  it('stop: ends and waits, as before', () => {
    const s = ticks(onStage('stop', song('Second')), 12)
    expect(s).toMatchObject({ transport: 'stopped', songTitle: 'First', pad: null })
  })
  it('straight on, close tempos: a fill in the old song, then bar 1 of the next with no gap', () => {
    const start = onStage('straight', song('Second', { key: 'A', bpm: 80, sections: [{ name: 'Chorus', bars: 4, chords: 'A' }] }))
    expect(nextUp(start)).toMatchObject({ name: 'Second', bars: 2 })
    const link = ticks(start, 8)
    expect(link).toMatchObject({ transport: 'playing', songTitle: 'First', activeEvent: 'fillLong', beat: 1, joining: 72 })
    expect(describeNext(link)).toBe('Next bar: Second')
    const bpms = [0, 1, 2, 3].map((n) => ticks(link, n).bpm)
    expect(bpms[0]).toBeGreaterThan(72)
    expect(bpms[3]).toBeLessThan(80)
    const next = ticks(link, 4)
    expect(next).toMatchObject({ transport: 'playing', songTitle: 'Second', bar: 1, beat: 1, bpm: 80, joining: null, activeEvent: null, pad: null, songNo: 1 })
    expect(keyLabel(next.songKey!)).toBe('A')
  })
  it('straight on, far tempos: ends under a pad, counts one bar at the new speed, then plays', () => {
    const start = onStage('straight', song('Fast', { key: 'D', bpm: 130, timeSignature: '6/8' }))
    const end = ticks(start, 8)
    expect(end).toMatchObject({ activeEvent: 'ending', bpm: 72 })
    expect(keyLabel(end.pad!)).toBe('G')
    const count = ticks(end, 4)
    expect(count).toMatchObject({ transport: 'count-in', countInLeft: 6, bpm: 130, songTitle: 'Fast' })
    expect(keyLabel(count.pad!)).toBe('D')
    expect(ticks(count, 6)).toMatchObject({ transport: 'playing', bar: 1, beat: 1, pad: null })
  })
  it('pad: the chord comes in with the ending and holds; the next song waits for Play', () => {
    const start = onStage('pad', song('Second', { key: 'Bb' }))
    expect(ticks(start, 7).pad).toBeNull()
    expect(keyLabel(ticks(start, 8).pad!)).toBe('G')
    const s = ticks(start, 12)
    expect(s).toMatchObject({ transport: 'stopped', songTitle: 'Second', songNo: 1 })
    expect(keyLabel(s.pad!)).toBe('Bb')
    expect(describeNext(s)).toMatch(/Holding Bb/)
    expect(run(s, { type: 'play' })).toMatchObject({ transport: 'playing', pad: null })
  })
  it('pad after the last song simply holds', () => {
    const s = ticks(onStage('pad', null), 12)
    expect(s).toMatchObject({ transport: 'stopped', songTitle: 'First' })
    expect(keyLabel(s.pad!)).toBe('G')
  })
  it('straight on after the last song ends normally', () => {
    expect(ticks(onStage('straight', null), 12)).toMatchObject({ transport: 'stopped', pad: null })
  })
  it('Ending moves on early, and out of a held section', () => {
    const held = song('Prayer', { autoEnding: false, sections: [{ name: 'Free', bars: 2, hold: true }] })
    const s = run(ticks(onStage('straight', song('Second', { bpm: 75 }), held), 21), { type: 'event', event: 'ending' })
    expect(s.songTitle).toBe('Prayer')
    expect(ticks(s, 3)).toMatchObject({ songTitle: 'Prayer', activeEvent: 'fillLong' })
    expect(ticks(s, 7)).toMatchObject({ songTitle: 'Second', bar: 1, transport: 'playing' })
  })
  it('works while the stage is locked, and changing your mind in the last bar is safe', () => {
    const locked = run(onStage('straight', song('Second')), { type: 'lock', locked: true })
    expect(ticks(locked, 12)).toMatchObject({ songTitle: 'Second', transport: 'playing', locked: true })
    const link = ticks(onStage('straight', song('Second')), 9)
    expect(ticks(run(link, { type: 'onward', onward: { after: 'stop', song: song('Second') } }), 3)).toMatchObject({ transport: 'stopped', songTitle: 'First' })
  })
  it('Stop and Panic end the pad too, even with nothing playing', () => {
    const holding = ticks(onStage('pad', song('Second')), 12)
    for (const type of ['stop', 'panic'] as const) expect(run(holding, { type: 'lock', locked: true }, { type })).toMatchObject({ pad: null, transport: 'stopped' })
  })
  it('a prayer slot has no key, so the pad stays where it is', () => {
    const prayer = song('Prayer', { key: '', sections: [{ name: 'Free', bars: 4, hold: true }] })
    expect(keyLabel(ticks(onStage('pad', prayer), 12).pad!)).toBe('G')
  })
  it('is saved with the service, and nonsense is dropped', () => {
    const items = [...AFTERS, 'later'].map((after) => ({ ...songItem('x'), after }))
    expect(sanitizeSetlist({ id: 's', name: 'S', items }).items.map((i) => i.after)).toEqual([undefined, 'pad', 'straight', undefined])
  })
})

/** A stage on a made-up clock: beats are asked for as the clock runs. */
function stage(first: StageSong, after: After, next: StageSong | null) {
  let clock = 0
  let tick = (): void => undefined
  let reset = (_: number): void => undefined
  const hits: { sound: string; time: number; bus: string }[] = []
  const keys: { midi: number; time: number }[] = []
  const pads: { key: SongKey | null; at: number; fade: number }[] = []
  const calls: string[] = []
  const out: PerformanceOutput = {
    now: () => clock, outputLatency: 0, ensureRunning: async () => undefined, idle: () => void calls.push('idle'),
    trigger: (sound, time, o) => void hits.push({ sound, time, bus: o.bus }), stopAll: () => void calls.push('stopAll'), panic: () => void calls.push('panic'),
    onReset: (l) => { reset = l; return () => undefined },
    playKeys: (n, time) => void keys.push({ midi: n.midi, time }),
    holdPad: (key, at, fade) => void pads.push({ key, at, fade })
  }
  const pc = new PerformanceController(out, { bpm: 72, timeSignature: '4/4' }, { start: (cb: () => void) => { tick = cb }, stop: () => undefined, dispose: () => undefined } as never)
  pc.band.settings = { ...DEFAULT_BAND, keys: { ...DEFAULT_BAND.keys, on: true } }
  pc.dispatch({ type: 'load-song', song: first })
  pc.dispatch({ type: 'onward', onward: { after, song: next } })
  const advance = async (seconds: number): Promise<void> => {
    for (const end = clock + seconds; clock < end; clock += 0.02) {
      tick()
      await vi.advanceTimersByTimeAsync(20)
    }
  }
  return { pc, hits, keys, pads, calls, advance, reset: (n: number) => reset(n), now: () => clock }
}

describe('on the clock', () => {
  beforeEach(() => void vi.useFakeTimers())
  afterEach(() => void vi.useRealTimers())
  it('straight on: beats run through the change with no gap, speeding up smoothly', async () => {
    const s = stage(song('First'), 'straight', song('Second', { key: 'A', bpm: 84, sections: [{ name: 'V', bars: 8, chords: 'A | E' }] }))
    const beats: { time: number; song: string }[] = []
    s.pc.onClock((b) => { if (b) beats.push({ time: b.time, song: s.pc.getState().songTitle }) })
    const told: string[] = []
    s.pc.onFollow((w) => told.push(w))
    s.pc.dispatch({ type: 'play' })
    await s.advance(18)
    const at = beats.findIndex((b) => b.song === 'Second')
    expect(at).toBe(12)
    const gaps = beats.slice(1).map((b, i) => b.time - beats[i].time)
    for (const g of gaps.slice(0, 8)) expect(g).toBeCloseTo(60 / 72, 6)
    for (let i = 8; i < 12; i++) expect(gaps[i]).toBeLessThan(gaps[i - 1])
    for (const g of gaps.slice(12)) expect(g).toBeCloseTo(60 / 84, 6)
    // The new song lands with a crash, and its first chord is in its own key.
    const one = beats[at].time
    expect(s.hits.some((h) => h.sound === 'crash' && Math.abs(h.time - one) < 0.03)).toBe(true)
    expect(new Set(s.keys.filter((k) => Math.abs(k.time - one) < 0.03).map((k) => k.midi % 12))).toEqual(new Set([9, 1, 4]))
    // The bar before it leans there on E7, then runs up into the new chord.
    const lean = s.keys.filter((k) => k.time >= beats[8].time - 0.01 && k.time < beats[10].time - 0.01).map((k) => k.midi % 12)
    expect(lean.length).toBeGreaterThan(0)
    expect(lean.every((pc) => [4, 8, 11, 2].includes(pc))).toBe(true)
    expect(told).toEqual(['ready', 'heard'])
    expect(s.pads).toEqual([])
    s.pc.dispose()
  })
  it('pad: holds after the band stops, keeps the device awake, and leaves when the next song starts', async () => {
    const s = stage(song('First'), 'pad', song('Second', { key: 'D' }))
    s.pc.dispatch({ type: 'play' })
    await s.advance(14)
    expect(s.pc.getSnapshot()).toMatchObject({ transport: 'stopped', songTitle: 'Second' })
    expect(s.pads.map((p) => p.key && keyLabel(p.key))).toEqual(['G', 'D'])
    // Time to breathe before it moves to the new key.
    expect(s.pads[1].at - s.pads[0].at).toBeGreaterThan(8)
    expect(s.calls).not.toContain('idle')
    // The audio device goes away and comes back: so does the pad.
    s.reset(s.now())
    expect(s.pads[2]).toMatchObject({ key: { tonic: 2 } })
    s.pc.dispatch({ type: 'play' })
    expect(s.pads.at(-1)?.key).toBeNull()
    await s.advance(1)
    expect(s.pc.getSnapshot().transport).toBe('playing')
    s.pc.dispose()
  })
  it('the pad follows the transposition, and can be held by itself', async () => {
    const s = stage(song('First'), 'stop', null)
    s.pc.band.settings = { ...s.pc.band.settings, transpose: 2 }
    s.pc.dispatch({ type: 'pad' })
    await s.advance(0.1)
    expect(s.pads.map((p) => p.key && keyLabel(p.key))).toEqual(['A'])
    s.pc.dispatch({ type: 'pad' })
    expect(s.pads.at(-1)?.key).toBeNull()
    expect(s.calls).toContain('idle')
    s.pc.dispatch({ type: 'pad' })
    s.pc.dispatch({ type: 'panic' })
    expect(s.calls).toContain('panic')
    await s.advance(0.1)
    expect(s.pads.at(-1)?.key).toBeNull()
    s.pc.dispose()
  })
  it('in free play the pad takes the key of the band\'s own chords, not the last song\'s', async () => {
    const s = stage(song('First', { key: 'A' }), 'pad', null)
    s.pc.band.settings = { ...s.pc.band.settings, vamp: 'D G | A D' }
    s.pc.dispatch({ type: 'load-song', song: null })
    expect(keyLabel(s.pc.padKey(s.pc.getState()))).toBe('D')
    s.pc.dispatch({ type: 'play' })
    await s.advance(2)
    s.pc.dispatch({ type: 'event', event: 'ending' })
    await s.advance(8)
    expect(s.pads.map((p) => p.key && keyLabel(p.key))).toEqual(['D'])
    s.pc.dispose()
  })
})
