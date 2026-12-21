import { describe, expect, it } from 'vitest'
import { DEFAULT_BAND } from '../../src/shared/band/settings'
import type { BassNoteSpec } from '../../src/renderer/src/audio/bassVoice'
import { PerformanceController, type PerformanceOutput } from '../../src/renderer/src/audio/performance'
import type { TickSource } from '../../src/renderer/src/audio/timer'

function manualTicks(): TickSource & { fire(): void } {
  let cb: (() => void) | null = null
  return {
    start(onTick) {
      cb = onTick
    },
    stop() {
      cb = null
    },
    fire() {
      cb?.()
    }
  }
}

class FakeOutput implements PerformanceOutput {
  clock = 0
  outputLatency = 0
  hits: { sound: string; time: number }[] = []
  bass: { note: BassNoteSpec; time: number }[] = []
  now = (): number => this.clock
  async ensureRunning(): Promise<void> {}
  idle(): void {}
  trigger(sound: string, time: number): void {
    this.hits.push({ sound, time })
  }
  playBass(note: BassNoteSpec, time: number): void {
    this.bass.push({ note, time })
  }
  stopAll(): void {}
  panic(): void {}
  onReset(): () => void {
    return () => {}
  }
}

async function setup(bassOn = true) {
  const out = new FakeOutput()
  const ticks = manualTicks()
  const pc = new PerformanceController(out, { bpm: 120, timeSignature: '4/4' }, ticks)
  pc.groove.rand = () => 0.5
  pc.setPlayIntro(false)
  pc.band.settings = { ...DEFAULT_BAND, bass: { on: bassOn, style: 'finger' } }
  pc.dispatch({
    type: 'load-song',
    song: {
      title: 'Test',
      bpm: 120,
      timeSignature: '4/4',
      feel: 'worship',
      intensity: 3,
      sections: [
        { name: 'Verse', bars: 2, chords: 'G | C' },
        { name: 'Chorus', bars: 2, chords: 'D | Em' }
      ],
      autoEnding: false
    }
  })
  const advance = async (seconds: number) => {
    const end = out.clock + seconds
    while (out.clock < end) {
      out.clock = Math.min(end, out.clock + 0.02)
      ticks.fire()
    }
    await new Promise((r) => setTimeout(r, 0))
  }
  return { out, pc, advance }
}

describe('virtual band on the shared clock', () => {
  it('plays the bass with the kick, on the section chords', async () => {
    const { out, pc, advance } = await setup()
    pc.dispatch({ type: 'play' })
    await advance(0.1)
    await advance(4.3) // two bars at 120 BPM and a beat
    const kicks = out.hits.filter((h) => h.sound === 'kick' && h.time < 2.1).map((h) => h.time)
    expect(kicks.length).toBeGreaterThan(0)
    for (const k of kicks) expect(out.bass.some((b) => Math.abs(b.time - k) < 1e-6)).toBe(true)
    // Bar 1 is G, bar 2 is C, then the chorus starts on D.
    const first = out.bass[0]
    expect(first.note.midi).toBe(31)
    expect(Math.abs(first.time - kicks[0])).toBeLessThan(1e-6)
    const t0 = kicks[0]
    const at = (t: number) => out.bass.find((b) => Math.abs(b.time - (t0 + t)) < 1e-6)?.note.midi
    expect(at(2)).toBe(36)
    expect(at(4)).toBe(38)
    expect(pc.band.chordNow(pc.getState())?.symbol).toBeDefined()
  })

  it('stays silent when the bass player is not selected, and stops with the drummer', async () => {
    const off = await setup(false)
    off.pc.dispatch({ type: 'play' })
    await off.advance(2)
    expect(off.out.hits.length).toBeGreaterThan(0)
    expect(off.out.bass).toEqual([])

    const { out, pc, advance } = await setup()
    pc.dispatch({ type: 'play' })
    await advance(1.2)
    pc.dispatch({ type: 'stop' })
    const count = out.bass.length
    await advance(2)
    expect(out.bass.length).toBe(count)
  })
})
