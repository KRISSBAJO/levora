import { describe, expect, it } from 'vitest'
import { DEFAULT_BAND } from '../../src/shared/band/settings'
import { parseChord } from '../../src/shared/band/harmony'
import type { BassNoteSpec } from '../../src/renderer/src/audio/bassVoice'
import type { KeysNoteSpec } from '../../src/renderer/src/audio/keysVoice'
import type { OrganNoteSpec } from '../../src/renderer/src/audio/organVoice'
import type { PercHitSpec } from '../../src/renderer/src/audio/percVoice'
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
  keys: { note: KeysNoteSpec; time: number }[] = []
  organ: { note: OrganNoteSpec; time: number }[] = []
  rotary: { speed: string; time: number }[] = []
  perc: { hit: PercHitSpec; time: number }[] = []
  now = (): number => this.clock
  async ensureRunning(): Promise<void> {}
  idle(): void {}
  trigger(sound: string, time: number): void {
    this.hits.push({ sound, time })
  }
  playBass(note: BassNoteSpec, time: number): void {
    this.bass.push({ note, time })
  }
  playKeys(note: KeysNoteSpec, time: number): void {
    this.keys.push({ note, time })
  }
  playOrgan(note: OrganNoteSpec, time: number): void {
    this.organ.push({ note, time })
  }
  playPerc(hit: PercHitSpec, time: number): void {
    this.perc.push({ hit, time })
  }
  silenced: string[] = []
  silence(group: string): void {
    this.silenced.push(group)
  }
  setRotary(speed: string, time: number): void {
    this.rotary.push({ speed, time })
  }
  stopAll(): void {}
  panic(): void {}
  onReset(): () => void {
    return () => {}
  }
}

async function setup(bassOn = true, keysOn = false, organOn = false, percOn = false) {
  const out = new FakeOutput()
  const ticks = manualTicks()
  const pc = new PerformanceController(out, { bpm: 120, timeSignature: '4/4' }, ticks)
  pc.groove.rand = () => 0.5
  pc.setPlayIntro(false)
  pc.band.settings = { ...DEFAULT_BAND, bass: { on: bassOn, style: 'finger' }, keys: { on: keysOn, sound: 'piano', padUnder: false }, organ: { ...DEFAULT_BAND.organ, on: organOn, style: 'worship' }, percussion: { ...DEFAULT_BAND.percussion, on: percOn } }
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

  it('plays the keys on the same chords and clock as the bass, and stops with Stop', async () => {
    const { out, pc, advance } = await setup(true, true)
    pc.dispatch({ type: 'play' })
    await advance(0.1)
    await advance(4.3)
    expect(out.keys.length).toBeGreaterThan(0)
    const t0 = out.hits.find((h) => h.sound === 'kick')!.time
    const chordAt = (t: number) =>
      [...new Set(out.keys.filter((k) => Math.abs(k.time - (t0 + t)) < 1e-6).map((k) => k.note.midi % 12))].sort((a, b) => a - b)
    expect(chordAt(0)).toEqual([2, 7, 11]) // G
    expect(chordAt(2)).toEqual([0, 4, 7]) // C
    expect(chordAt(4)).toEqual([2, 6, 9]) // D, the chorus
    // With the bass playing, the keys stay above its register.
    expect(Math.min(...out.keys.map((k) => k.note.midi))).toBeGreaterThanOrEqual(48)
    pc.dispatch({ type: 'stop' })
    const count = out.keys.length
    await advance(2)
    expect(out.keys.length).toBe(count)

    const off = await setup(true, false)
    off.pc.dispatch({ type: 'play' })
    await off.advance(2)
    expect(off.out.keys).toEqual([])
  })

  it('plays the organ with the drawbars set, and sets the rotary speaker on the bar', async () => {
    const { out, pc, advance } = await setup(false, false, true)
    pc.dispatch({ type: 'play' })
    await advance(0.1)
    await advance(2.2)
    expect(out.organ.length).toBeGreaterThan(0)
    const t0 = out.hits.find((h) => h.sound === 'kick')!.time
    const first = out.organ.filter((o) => Math.abs(o.time - t0) < 1e-6)
    expect(first.length).toBeGreaterThan(0)
    expect(first.every((o) => o.note.drawbars.join('') === '888000000')).toBe(true)
    // No bass guitar: the organ plays G on the pedals.
    expect(first.some((o) => o.note.midi === 43)).toBe(true)
    expect(out.rotary[0]).toEqual({ speed: 'slow', time: t0 })
    pc.dispatch({ type: 'stop' })
    const count = out.organ.length
    await advance(2)
    expect(out.organ.length).toBe(count)
  })

  it('plays the hand drums with the drummer even with no chords, and stops with Panic', async () => {
    const { out, pc, advance } = await setup(false, false, false, true)
    pc.dispatch({ type: 'load-song', song: { title: 'No chords', bpm: 120, timeSignature: '4/4', feel: 'worship', intensity: 3, sections: [{ name: 'Verse', bars: 4 }], autoEnding: false } })
    pc.dispatch({ type: 'play' })
    await advance(0.1)
    await advance(2.1)
    const t0 = out.hits.find((h) => h.sound === 'kick')!.time
    expect(out.perc.length).toBeGreaterThan(0)
    expect(out.perc.every((p) => p.time >= t0 - 1e-6)).toBe(true)
    expect(out.perc.some((p) => Math.abs(p.time - t0) < 1e-6)).toBe(true)
    pc.dispatch({ type: 'panic' })
    const count = out.perc.length
    await advance(2)
    expect(out.perc.length).toBe(count)
  })

  it('transposes the band, lets the operator take a musician out, and follows a live chord', async () => {
    const { out, pc, advance } = await setup(true, true)
    pc.band.settings = { ...pc.band.settings, transpose: 2 }
    pc.dispatch({ type: 'play' })
    await advance(0.1)
    await advance(1.0)
    const t0 = out.hits.find((h) => h.sound === 'kick')!.time
    // G + 2 = A: the bass plays A (33), the keys an A chord.
    expect(out.bass.find((b) => Math.abs(b.time - t0) < 1e-6)?.note.midi).toBe(33)
    expect([...new Set(out.keys.filter((k) => Math.abs(k.time - t0) < 1e-6).map((k) => k.note.midi % 12))].sort((a, b) => a - b)).toEqual([1, 4, 9])

    pc.band.setMuted('bass', true)
    expect(out.silenced).toContain('bass')
    const bassCount = out.bass.length
    await advance(1.5)
    expect(out.bass.length).toBe(bassCount)
    expect(out.keys.length).toBeGreaterThan(0)
    pc.band.setMuted('bass', false)

    pc.band.settings = { ...pc.band.settings, transpose: 1 }
    expect(pc.band.chordsFor({ sections: [{ name: 'V', bars: 2, chords: 'G | C' }], sectionIndex: 0 }).flat().map((c) => c.symbol)).toEqual(['Ab', 'Db'])

    pc.band.settings = { ...pc.band.settings, followLive: true, transpose: 0 }
    pc.band.liveChord = parseChord('F')
    const from = out.clock
    await advance(1.2)
    const later = out.keys.filter((k) => k.time > from + 0.3)
    expect(later.length).toBeGreaterThan(0)
    expect(later.every((k) => [0, 5, 9].includes(k.note.midi % 12))).toBe(true)
    expect(pc.band.chordNow(pc.getState())?.symbol).toBe('F')
  })
})
