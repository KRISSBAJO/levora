/**
 * The pad held between songs. It has no beat and no end: it sounds until it
 * is let go, and slides to another key by one chord fading under the next.
 */
import { padNotes, type SongKey } from '@shared/band/flow'
import { midiToHz } from './bassVoice'
import { reverbImpulse } from './mixerGraph'

/** Beside the band: under a speaking voice, and enough to sing to. */
const LEVEL = 0.105

interface Chord {
  gain: GainNode
  sources: OscillatorNode[]
  nodes: AudioNode[]
  /** When it lets go, once that is settled. */
  until: number
}

export class HoldPad {
  private bus: GainNode
  private tail: ConvolverNode
  private chord: Chord | null = null
  private leaving = new Set<Chord>()

  constructor(private ctx: BaseAudioContext, dest: AudioNode) {
    this.bus = ctx.createGain()
    this.bus.connect(dest)
    this.tail = ctx.createConvolver()
    this.tail.buffer = reverbImpulse(ctx, 3)
    this.tail.connect(this.bus)
  }

  /** Holds a key from `at`, taking `fade` seconds to arrive; whatever was held leaves as it does. */
  hold(key: SongKey, at: number, fade: number): void {
    const { ctx } = this
    const start = Math.max(at, ctx.currentTime)
    this.release(start, fade * 1.2)
    const gain = ctx.createGain()
    // Equal power, so the change of key has no dip and no bump.
    gain.gain.setValueAtTime(0, 0)
    gain.gain.setValueCurveAtTime(CURVE, start, fade)
    const tone = ctx.createBiquadFilter()
    tone.frequency.value = 850
    tone.Q.value = 0.4
    tone.connect(gain)
    gain.connect(this.bus)
    const send = ctx.createGain()
    send.gain.value = 0.9
    gain.connect(send).connect(this.tail)
    const nodes: AudioNode[] = [gain, tone, send]
    const sources: OscillatorNode[] = []
    const osc = (type: OscillatorType, hz: number, cents = 0): OscillatorNode => {
      const o = ctx.createOscillator()
      o.type = type
      o.frequency.value = hz
      o.detune.value = cents
      o.start(start)
      sources.push(o)
      return o
    }
    // The light in the sound comes and goes, slowly enough not to be noticed.
    const sway = ctx.createGain()
    sway.gain.value = 260
    osc('sine', 0.07).connect(sway).connect(tone.frequency)
    nodes.push(sway)
    padNotes(key).forEach((midi, i) => {
      const hz = midiToHz(midi)
      const level = ctx.createGain()
      level.gain.value = LEVEL * [1, 0.7, 0.75, 0.42, 0.5, 0.3][i]
      const pan = ctx.createStereoPanner()
      pan.pan.value = [0, -0.25, 0.25, 0.55, -0.55, 0.1][i]
      level.connect(pan).connect(tone)
      osc('sawtooth', hz, -5 - i).connect(level)
      // Softer than the first, so the two shimmer together without ever cancelling out.
      const second = ctx.createGain()
      second.gain.value = 0.45
      osc('sawtooth', hz, 5 + i).connect(second).connect(level)
      // Each note breathes at its own pace, so the chord is never still.
      const breath = ctx.createGain()
      breath.gain.value = level.gain.value * 0.2
      osc('sine', 0.09 + i * 0.023).connect(breath).connect(level.gain)
      nodes.push(level, pan, breath, second)
      if (i === 0) {
        const low = ctx.createGain()
        low.gain.value = LEVEL * 0.55
        osc('sine', hz).connect(low).connect(gain)
        nodes.push(low)
      }
    })
    this.chord = { gain, sources, nodes, until: Infinity }
  }

  /** Lets go from `at`, taking `fade` seconds. */
  release(at: number, fade: number): void {
    const start = Math.max(at, this.ctx.currentTime)
    // One still waiting to leave leaves now too: a change of key can be overtaken by the next song.
    const going = [...this.leaving].filter((c) => c.until > start)
    if (this.chord) going.push(this.chord)
    this.chord = null
    for (const c of going) {
      c.until = start
      this.leaving.add(c)
      const g = c.gain.gain
      if (g.cancelAndHoldAtTime) g.cancelAndHoldAtTime(start)
      else {
        g.cancelScheduledValues(start)
        g.setValueAtTime(g.value, start)
      }
      g.setTargetAtTime(0, start, fade / 4)
      c.sources[0].onended = () => {
        this.leaving.delete(c)
        for (const n of [...c.sources, ...c.nodes]) n.disconnect()
      }
      for (const o of c.sources) o.stop(start + fade * 1.8)
    }
  }

  /** Ends it all, reverb too. */
  close(fade = 0): void {
    const now = this.ctx.currentTime
    this.bus.gain.setValueAtTime(1, now)
    this.bus.gain.linearRampToValueAtTime(0, now + Math.max(0.004, fade))
    this.release(now, Math.max(0.004, fade) / 1.8)
    setTimeout(() => { this.tail.disconnect(); this.bus.disconnect() }, fade * 1000 + 60)
  }
}

const CURVE = Float32Array.from({ length: 65 }, (_, i) => Math.sin((i / 64) * (Math.PI / 2)))
