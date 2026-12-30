import { describe, expect, it, vi } from 'vitest'
import { BeatScheduler } from '../../src/renderer/src/audio/scheduler'
import { SampleBank, type BufferLike } from '../../src/renderer/src/audio/sampleBank'
import { GroovePlayer, builtInSource, partHits, type Hit } from '../../src/renderer/src/audio/grooveEngine'
import { builtInGrooves } from '../../src/shared/builtinGrooves'
import { PART_IDS, sanitizeGroove, stepsPerBar } from '../../src/shared/groove'
import { TIME_SIGNATURES } from '../../src/shared/types'
import { PerformanceController, type PerformanceOutput } from '../../src/renderer/src/audio/performance'
import { DRUM_SOUNDS, renderSound } from '../../src/renderer/src/audio/synthKit'
import { initialLiveState, liveReducer, type LiveState } from '../../src/renderer/src/live/stageLogic'
import { createTickSource, type TickSource } from '../../src/renderer/src/audio/timer'

/* ---------- test doubles ---------- */

function manualTicks(): TickSource & { fire(): void; running: boolean } {
  let cb: (() => void) | null = null
  return {
    running: false,
    start(onTick) {
      cb = onTick
      this.running = true
    },
    stop() {
      cb = null
      this.running = false
    },
    fire() {
      cb?.()
    }
  }
}

/** Deterministic pseudo-random numbers for timer jitter. */
function rng(seed: number): () => number {
  let s = seed
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 0xffffffff)
}

class FakeOutput implements PerformanceOutput {
  clock = 0
  outputLatency = 0
  hits: { sound: string; time: number; bus: string }[] = []
  stopped = 0
  panicked = 0
  idled = 0
  private resetListener: ((n: number) => void) | null = null
  now(): number {
    return this.clock
  }
  async ensureRunning(): Promise<void> {}
  idle(): void {
    this.idled++
  }
  trigger(sound: string, time: number, opts: { bus: string }): void {
    this.hits.push({ sound, time, bus: opts.bus })
  }
  stopAll(): void {
    this.stopped++
  }
  panic(): void {
    this.panicked++
  }
  onReset(l: (n: number) => void): () => void {
    this.resetListener = l
    return () => {}
  }
  reset(now: number): void {
    this.clock = now
    this.resetListener?.(now)
  }
}

/* ---------- scheduler ---------- */

describe('BeatScheduler', () => {
  it('schedules beats exactly on the grid, ahead of time', () => {
    let now = 0
    const ticks = manualTicks()
    const times: number[] = []
    const s = new BeatScheduler({ now: () => now, ticks, lookahead: 0.1, onBeat: (b) => (times.push(b.time), 0.5) })
    s.start(1)
    expect(times).toEqual([])
    now = 0.95
    ticks.fire()
    expect(times).toEqual([1])
    now = 1.45
    ticks.fire()
    expect(times).toEqual([1, 1.5])
  })

  it('runs a four-hour service at 72 BPM with jittery timers and no drift', () => {
    let now = 0
    const ticks = manualTicks()
    const period = 60 / 72
    const times: number[] = []
    const s = new BeatScheduler({ now: () => now, ticks, lookahead: 0.12, onBeat: (b) => (times.push(b.time), period) })
    s.start(0.06)
    const rand = rng(42)
    const end = 4 * 60 * 60
    while (now < end) {
      // The wake-up timer fires every 20 ms, up to 80 ms late.
      now += 0.02 + rand() * 0.08
      ticks.fire()
    }
    const expected = Math.floor((end - 0.06) / period) + 1
    expect(times.length).toBeGreaterThanOrEqual(expected)
    expect(s.stats.late).toBe(0)
    // Every beat lands exactly on the grid: no accumulated error.
    let worst = 0
    times.forEach((t, n) => (worst = Math.max(worst, Math.abs(t - (0.06 + n * period)))))
    expect(worst).toBeLessThan(1e-9)
  })

  it('re-anchors on a tempo change without a gap or a jump', () => {
    let now = 0
    const ticks = manualTicks()
    const times: number[] = []
    let period = 0.5
    const s = new BeatScheduler({ now: () => now, ticks, onBeat: (b) => (times.push(b.time), b.index >= 3 ? (period = 0.4) : period) })
    s.start(0)
    for (; now < 3; now += 0.01) ticks.fire()
    // Beats 0–3 are 0.5 s apart, after beat 3 the gap is 0.4 s.
    expect(times.slice(0, 6).map((t) => +t.toFixed(6))).toEqual([0, 0.5, 1, 1.5, 1.9, 2.3])
  })

  it('misses no beat in a busy moment that was announced, and Stop still stops at once', () => {
    let now = 0
    let tick = (): void => {}
    const beats: { time: number; late: boolean }[] = []
    const s = new BeatScheduler({ now: () => now, ticks: { start: (f) => { tick = f }, stop: () => {} }, onBeat: (b) => { beats.push(b); return 0.4 } })
    s.start(0.05)
    for (; now < 2; now += 0.02) tick()
    s.bookAhead(1.2)
    now += 1.1 // nothing runs meanwhile
    tick()
    expect(s.stats.late).toBe(0)
    // Back to booking only a little ahead, on the same grid.
    for (; now < 5; now += 0.02) tick()
    expect(beats.at(-1)!.time).toBeLessThan(now + 0.13)
    beats.forEach((b, i) => expect(b.time).toBeCloseTo(0.05 + i * 0.4, 9))
    const n = beats.length
    s.stop()
    s.bookAhead(2)
    expect(beats).toHaveLength(n)
  })

  it('marks beats missed during a system stall as late instead of playing them all at once', () => {
    let now = 0
    const ticks = manualTicks()
    const beats: { time: number; late: boolean }[] = []
    const s = new BeatScheduler({ now: () => now, ticks, onBeat: (b) => (beats.push(b), 0.5) })
    s.start(0.05)
    now = 0.02
    ticks.fire()
    now = 3 // the computer froze for three seconds
    ticks.fire()
    const late = beats.filter((b) => b.late)
    expect(late.length).toBeGreaterThanOrEqual(5)
    expect(beats.filter((b) => !b.late).every((b) => b.time >= 2.98 || b.time < 0.2)).toBe(true)
    // After the stall the grid is unchanged.
    expect(beats[beats.length - 1].time % 0.5).toBeCloseTo(0.05, 9)
  })

  it('stops when the beat handler says so', () => {
    let now = 0
    const ticks = manualTicks()
    let count = 0
    const s = new BeatScheduler({ now: () => now, ticks, onBeat: () => (++count === 3 ? null : 0.5) })
    s.start(0)
    for (; now < 5; now += 0.05) ticks.fire()
    expect(count).toBe(3)
    expect(s.isRunning).toBe(false)
    expect(ticks.running).toBe(false)
  })
})

/* ---------- sample bank ---------- */

describe('SampleBank', () => {
  const buf = (seconds: number) => ({ length: seconds * 48000, numberOfChannels: 2 })

  it('counts decoded memory and evicts least recently used unpinned samples', () => {
    const oneSecond = SampleBank.bytesOf(buf(1))
    const bank = new SampleBank<BufferLike>(oneSecond * 3)
    bank.add('kit-kick', buf(1), { pinned: true })
    bank.add('a', buf(1))
    bank.add('b', buf(1))
    bank.get('a') // a is now more recent than b
    bank.add('c', buf(1))
    expect(bank.has('kit-kick')).toBe(true)
    expect(bank.has('a')).toBe(true)
    expect(bank.has('b')).toBe(false)
    expect(bank.stats()).toMatchObject({ samples: 3, bytes: oneSecond * 3, evictions: 1 })
  })

  it('decodes once and reuses the loaded sample', async () => {
    const bank = new SampleBank<BufferLike>()
    let decodes = 0
    const decode = async () => (decodes++, buf(0.5))
    await bank.load('snare', async () => new ArrayBuffer(8), decode)
    await bank.load('snare', async () => new ArrayBuffer(8), decode)
    expect(decodes).toBe(1)
  })
})

/* ---------- synth kit ---------- */

describe('synth kit', () => {
  it('renders every sound, normalised and ending in silence', () => {
    for (const sound of DRUM_SOUNDS) {
      const data: Float32Array[] = []
      renderSound(sound, 48000, (_ch, len) => {
        const d = new Float32Array(len)
        data.push(d)
        return { getChannelData: () => d }
      })
      const d = data[0]
      const peak = d.reduce((m, v) => Math.max(m, Math.abs(v)), 0)
      expect(peak, sound).toBeGreaterThan(0.5)
      expect(peak, sound).toBeLessThanOrEqual(0.9001)
      expect(Math.abs(d[d.length - 1]), sound).toBeLessThan(0.01)
      expect(d.every(Number.isFinite), sound).toBe(true)
    }
  })
})

/* ---------- groove engine ---------- */

describe('groove engine', () => {
  const playing = (patch: Partial<LiveState> = {}): LiveState => ({
    ...initialLiveState({ bpm: 72, timeSignature: '4/4' }),
    transport: 'playing',
    ...patch
  })
  /** A drummer with no randomness and no intro, unless asked. */
  const player = (intro = false) => {
    const p = new GroovePlayer(builtInSource, () => 0.5)
    p.playIntro = intro
    return p
  }
  const sounds = (hits: Hit[]) => hits.map((h) => h.sound)

  it('has a worship and a praise groove for every time signature, all complete', () => {
    const all = builtInGrooves()
    for (const sig of TIME_SIGNATURES) {
      for (const feel of ['worship', 'praise'] as const) {
        const g = all.find((x) => x.timeSignature === sig && x.feel === feel)
        expect(g, `${sig} ${feel}`).toBeDefined()
        for (const part of PART_IDS) {
          const pattern = g!.parts[part]!
          expect(pattern, `${g!.name} ${part}`).toBeDefined()
          for (const t of pattern.tracks) expect(t.steps).toHaveLength(pattern.bars * stepsPerBar(g!))
          // Survives validation unchanged.
          expect({ ...sanitizeGroove(g), updatedAt: undefined }).toEqual({ ...g, updatedAt: undefined })
        }
      }
    }
  })

  it('clicks during the count-in with an accent on one', () => {
    const s = { ...initialLiveState({ bpm: 72, timeSignature: '4/4' }), transport: 'count-in' as const, countInLeft: 4 }
    expect(player().hitsForBeat(null, s, { metronome: false })).toEqual([{ sound: 'clickAccent', at: 0, velocity: 1, bus: 'click' }])
  })

  it('plays kick on one and the backbeat on two and four', () => {
    const p = player()
    const beat = (b: number) => sounds(p.hitsForBeat(null, playing({ beat: b, intensity: 3 }), { metronome: false }))
    expect(beat(1)).toContain('kick')
    expect(beat(2)).toContain('snare')
    expect(beat(3)).not.toContain('snare')
    expect(beat(4)).toContain('snare')
  })

  it('shapes the groove by intensity: cross-stick when soft, Main B with ride when strong', () => {
    const soft2 = sounds(player().hitsForBeat(null, playing({ beat: 2, intensity: 1 }), { metronome: false }))
    expect(soft2).toContain('rim')
    expect(soft2).not.toContain('snare')
    const p = player()
    const hits = p.hitsForBeat(null, playing({ beat: 1, intensity: 5 }), { metronome: false })
    expect(p.current?.part).toBe('mainB')
    expect(sounds(hits)).toContain('ride')
    const soft = player().hitsForBeat(null, playing({ beat: 1, intensity: 1 }), { metronome: false })
    const loud = player().hitsForBeat(null, playing({ beat: 1, intensity: 3 }), { metronome: false })
    expect(loud.find((h) => h.sound === 'kick')!.velocity).toBeGreaterThan(soft.find((h) => h.sound === 'kick')!.velocity)
  })

  it('skips the automatic intro when rehearsing from a later section', () => {
    const p = player(true)
    p.hitsForBeat(null, playing({ bar: 1, beat: 1, sectionIndex: 2 }), { metronome: false })
    expect(p.current?.part).toBe('mainA')
  })

  it('plays the intro first, then crashes into the groove', () => {
    const p = player(true)
    p.hitsForBeat(null, playing({ bar: 1, beat: 1 }), { metronome: false })
    expect(p.current?.part).toBe('intro')
    const last = playing({ bar: 1, beat: 4 })
    const pickup = p.hitsForBeat(null, last, { metronome: false })
    expect(sounds(pickup).filter((s) => s === 'snare').length).toBe(4)
    const next = p.hitsForBeat(last, playing({ bar: 2, beat: 1 }), { metronome: false })
    expect(p.current?.part).toBe('mainA')
    expect(sounds(next)).toContain('crash')
    // The crash replaces the hi-hat on one.
    expect(next.some((h) => h.sound === 'hatClosed' && h.at === 0)).toBe(false)
  })

  it('stops for a break and crashes back in on the next bar', () => {
    const p = player()
    p.hitsForBeat(null, playing({ beat: 1, activeEvent: 'break' }), { metronome: false })
    expect(p.hitsForBeat(null, playing({ beat: 2, activeEvent: 'break' }), { metronome: false })).toEqual([])
    const prev = playing({ beat: 4, activeEvent: 'break' })
    expect(sounds(p.hitsForBeat(prev, playing({ bar: 2, beat: 1 }), { metronome: false }))).toContain('crash')
  })

  it('plays the groove then toms in a fill bar', () => {
    const p = player()
    const b1 = p.hitsForBeat(null, playing({ beat: 1, activeEvent: 'fill', intensity: 3 }), { metronome: false })
    expect(sounds(b1)).toContain('kick')
    const b4 = p.hitsForBeat(null, playing({ beat: 4, activeEvent: 'fill', intensity: 3 }), { metronome: false })
    expect(b4.filter((h) => h.sound.startsWith('tom')).length).toBe(4)
  })

  it('switches grooves only on the downbeat', () => {
    const custom = { ...builtInSource('4/4', 'worship'), id: 'mine', name: 'Mine' }
    const p = player()
    p.hitsForBeat(null, playing({ beat: 1 }), { metronome: false })
    p.source = () => custom
    p.hitsForBeat(null, playing({ beat: 3 }), { metronome: false })
    expect(p.current?.groove.name).toBe('Soft Worship 4/4')
    p.hitsForBeat(null, playing({ bar: 2, beat: 1 }), { metronome: false })
    expect(p.current?.groove.name).toBe('Mine')
  })

  it('swings off-beat steps and keeps humanization within its range', () => {
    const g = { ...builtInSource('4/4', 'praise'), swing: 0.3, humanizeMs: 10, humanizeVelocity: 0 }
    const hits = partHits(g, 'mainA', 0, 0, 3, Math.random)
    expect(hits.find((h) => h.sound === 'hatClosed' && h.at > 0.25 && h.at < 0.5)?.at).toBeCloseTo((1 + 0.3) / 4)
    for (const h of hits) expect(Math.abs(h.shift ?? 0)).toBeLessThanOrEqual(0.01)
  })

  it('backbeats on the fourth eighth in 6/8', () => {
    const p = player()
    const at = (beat: number) =>
      sounds(p.hitsForBeat(null, { ...playing({ beat, intensity: 3 }), timeSignature: '6/8' }, { metronome: false }))
    expect(at(1)).toContain('kick')
    expect(at(4)).toContain('snare')
  })

  it('adds the metronome click when asked', () => {
    const hits = player().hitsForBeat(null, playing({ beat: 1 }), { metronome: true })
    expect(hits.filter((h) => h.bus === 'click')).toHaveLength(1)
  })
})

/* ---------- performance controller ---------- */

describe('PerformanceController', () => {
  async function setup(bpm = 120) {
    const out = new FakeOutput()
    const ticks = manualTicks()
    const pc = new PerformanceController(out, { bpm, timeSignature: '4/4' }, ticks)
    pc.groove.rand = () => 0.5 // no humanization: exact times
    pc.setPlayIntro(false)
    const advance = async (seconds: number) => {
      const end = out.clock + seconds
      while (out.clock < end) {
        out.clock = Math.min(end, out.clock + 0.02)
        ticks.fire()
      }
      await new Promise((r) => setTimeout(r, 0))
    }
    return { out, ticks, pc, advance }
  }

  it('plays the groove on the audio clock after Play', async () => {
    const { out, pc, advance } = await setup(120)
    pc.dispatch({ type: 'play' })
    await advance(0.01)
    await advance(2)
    const kicks = out.hits.filter((h) => h.sound === 'kick').map((h) => +h.time.toFixed(4))
    // 120 BPM: beats every 0.5 s from 0.07 (start at 0.01 + 0.06).
    expect(kicks.slice(0, 2)).toEqual([0.07, 1.07])
    expect(pc.getState().bar).toBe(2)
  })

  it('counts in, then the groove starts on the bar after', async () => {
    const { out, pc, advance } = await setup(120)
    pc.dispatch({ type: 'count-in' })
    await advance(0.01)
    await advance(2.2)
    const clicks = out.hits.filter((h) => h.bus === 'click')
    expect(clicks.length).toBe(4)
    expect(out.hits.find((h) => h.sound === 'kick')?.time).toBeCloseTo(0.07 + 4 * 0.5, 6)
  })

  it('stop silences now and stops scheduling', async () => {
    const { out, pc, ticks, advance } = await setup()
    pc.dispatch({ type: 'play' })
    await advance(1)
    pc.dispatch({ type: 'stop' })
    const n = out.hits.length
    await advance(2)
    expect(out.stopped).toBe(1)
    expect(out.hits.length).toBe(n)
    expect(ticks.running).toBe(false)
    expect(pc.getSnapshot().transport).toBe('stopped')
  })

  it('panic uses the emergency path even when locked', async () => {
    const { out, pc, advance } = await setup()
    pc.dispatch({ type: 'play' })
    await advance(1)
    pc.dispatch({ type: 'lock', locked: true })
    pc.dispatch({ type: 'panic' })
    expect(out.panicked).toBe(1)
    expect(pc.getState().transport).toBe('stopped')
  })

  it('shows queued actions immediately', async () => {
    const { pc, advance } = await setup()
    pc.dispatch({ type: 'play' })
    await advance(0.5)
    pc.dispatch({ type: 'event', event: 'fill' })
    expect(pc.getSnapshot().queuedEvent).toBe('fill')
  })

  it('the ending stops the performance by itself and lets the crash ring', async () => {
    const { out, pc, advance } = await setup(120)
    pc.dispatch({ type: 'play' })
    await advance(0.3)
    pc.dispatch({ type: 'event', event: 'ending' })
    await advance(5)
    expect(pc.getState().transport).toBe('stopped')
    expect(out.hits.some((h) => h.sound === 'crash')).toBe(true)
    expect(out.stopped).toBe(0)
    expect(out.idled).toBe(1)
  })

  it('keeps the musical position when the audio device is rebuilt', async () => {
    const { out, pc, advance } = await setup(120)
    pc.dispatch({ type: 'play' })
    await advance(3)
    const bar = pc.getState().bar
    out.reset(0) // new device, clock starts from zero
    await advance(1)
    expect(pc.getState().bar).toBeGreaterThanOrEqual(bar)
    const after = out.hits.filter((h) => h.time < 2 && h.sound === 'kick')
    expect(after.length).toBeGreaterThan(0)
  })

  it('the stage reducer and controller agree on bars', () => {
    let s = liveReducer(initialLiveState({ bpm: 120, timeSignature: '3/4' }), { type: 'play' })
    for (let i = 0; i < 3; i++) s = liveReducer(s, { type: 'tick' })
    expect([s.bar, s.beat]).toEqual([2, 1])
  })
})

describe('The timekeeper', () => {
  it('shuts its worker down when closed, and starts a new one if needed again', () => {
    const made: { ended: boolean; sent: string[] }[] = []
    class FakeWorker {
      ended = false
      sent: string[] = []
      onmessage: (() => void) | null = null
      constructor() { made.push(this) }
      postMessage(m: { cmd: string }): void { this.sent.push(m.cmd) }
      terminate(): void { this.ended = true }
    }
    vi.stubGlobal('Worker', FakeWorker)
    const make = URL.createObjectURL, drop = URL.revokeObjectURL
    URL.createObjectURL = () => 'blob:x'
    URL.revokeObjectURL = () => undefined
    try {
      const t = createTickSource()
      t.start(() => undefined)
      t.stop()
      expect(made.map((w) => w.ended)).toEqual([false])
      t.close!()
      expect(made.map((w) => w.ended)).toEqual([true])
      t.start(() => undefined)
      expect(made).toHaveLength(2)
      expect(made[1].sent).toEqual(['start'])
      t.close!()
    } finally {
      URL.createObjectURL = make
      URL.revokeObjectURL = drop
      vi.unstubAllGlobals()
    }
  })
})
