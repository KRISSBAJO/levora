/**
 * Sounds only played by hand. Bells, dream keys, brass, lead, shimmer and low
 * bass are made here from oscillators; the choir, glass, kora and kalimba are
 * Levora's own instruments (signatureRender.ts); the pipe organ is recorded.
 */
import type { HandSound } from '@shared/band/handKeys'
import { MAIN, STOPS, ranksOf } from '@shared/band/stops'
import { midiToHz } from './bassVoice'
import type { SignatureBank } from './signatureVoice'
import type { StudioBank } from './studioBank'
import { sustain } from './sustain'

export interface MadeVoice {
  gain: GainNode
  sources: AudioScheduledSourceNode[]
  /** Moved by the pitch and vibrato wheels, in cents. */
  tuning: AudioParam[]
  end: number
  /** How quickly it fades when let go: a time constant in seconds. */
  fall: number
  nodes: AudioNode[]
  /** Changes the organ's stops while it sounds. */
  pull?(stops: number): void
}

let pickup: Float32Array<ArrayBuffer> | null = null
/**
 * An electric piano's pickup: the nearer the swinging tine comes, the stronger
 * it hears it, and past the middle weaker again. A small swing stays round; a
 * wide one folds over, and that is the bark.
 */
export function pickupCurve(): Float32Array<ArrayBuffer> {
  if (!pickup) {
    const hears = (x: number): number => 1 / (1 + ((x - 0.25) / 0.6) ** 2)
    const slope = (hears(0.01) - hears(-0.01)) / 0.02
    pickup = new Float32Array(4097)
    // The same loudness as what goes in, while the swing is small.
    for (let i = 0; i < 4097; i++) pickup[i] = (hears(i / 2048 - 1) - hears(0)) / slope
  }
  return pickup
}

/** Longer than anyone holds a chord. */
export const LONG = 900

/** Keeps a stretched instrument within what it can sing: far notes move by octaves. */
export function fold(midi: number, low: number, high: number): number {
  while (midi < low - 9) midi += 12
  while (midi > high + 9) midi -= 12
  return midi
}

/** Time constants until a part is 80 dB down. */
const GONE = 9.2

/** Beside the other sounds. */
const TINES = 0.24

export function makeVoice(ctx: BaseAudioContext, dest: AudioNode, sound: HandSound, midi: number, v: number, start: number, bank: StudioBank, own: SignatureBank, stops = MAIN): MadeVoice | null {
  const gain = ctx.createGain()
  const voice: MadeVoice = { gain, sources: [], tuning: [], end: start + LONG, fall: 0.1, nodes: [gain] }
  const hz = midiToHz(midi)
  const env = gain.gain
  /** When a part of the note that dies early can no longer be heard; it need not run on until the rest ends. */
  const over = new Map<AudioScheduledSourceNode, number>()
  const osc = (type: OscillatorType, f: number, cents = 0, lasts = Infinity): OscillatorNode => {
    const o = ctx.createOscillator()
    // Bent 375 times a second instead of 48,000: the same to the ear, and far less work.
    o.detune.automationRate = 'k-rate'
    if (lasts < Infinity) over.set(o, start + lasts)
    o.type = type
    o.frequency.value = f
    o.detune.value = cents
    voice.sources.push(o)
    voice.tuning.push(o.detune)
    return o
  }
  const node = <T extends AudioNode>(n: T): T => {
    voice.nodes.push(n)
    return n
  }
  const part = (level: number, to: AudioNode = gain): GainNode => {
    const g = node(ctx.createGain())
    g.gain.value = level
    g.connect(to)
    return g
  }
  const pan = (p: number, to: AudioNode): StereoPannerNode => {
    const n = node(ctx.createStereoPanner())
    n.pan.value = p
    n.connect(to)
    return n
  }
  const lowpass = (f: number, q = 0.6): BiquadFilterNode => {
    const n = node(ctx.createBiquadFilter())
    n.frequency.value = f
    n.Q.value = q
    return n
  }
  const done = (): MadeVoice => {
    gain.connect(dest)
    for (const s of voice.sources) {
      if (!(s instanceof AudioBufferSourceNode)) s.start(start)
      s.stop(Math.min(voice.end, over.get(s) ?? Infinity))
    }
    return voice
  }

  switch (sound) {
    case 'bells': {
      // A struck tube: its overtones are not in tune with it, and the high ones go first.
      const ring = 2 ** ((72 - midi) / 30)
      for (const [ratio, level, t] of [[0.5, 0.22, 1.7], [1, 1, 1.3], [2, 0.42, 0.9], [2.99, 0.26, 0.55], [4.16, 0.2, 0.32], [5.43, 0.12, 0.2], [8.2, 0.07 * v, 0.07]]) {
        if (hz * ratio > 15000) continue
        const g = part(level)
        g.gain.setTargetAtTime(0, start + 0.004, t * ring)
        osc('sine', hz * ratio, 0, t * ring * GONE).connect(g)
      }
      env.setValueAtTime(0, start)
      env.linearRampToValueAtTime(0.08 * v ** 1.4, start + 0.003)
      voice.end = start + 8 * Math.max(1, ring)
      voice.fall = 0.5
      return done()
    }
    case 'dream': {
      // A glassy electric piano: a soft body, a bright tine over it, spread wide.
      for (const side of [-1, 1]) {
        const out = pan(side * 0.6, gain)
        const body = osc('sine', hz, side * 4)
        const push = node(ctx.createGain())
        push.gain.setValueAtTime(hz * (0.35 + 1.5 * v), start)
        push.gain.setTargetAtTime(hz * 0.12, start, 0.5)
        osc('sine', hz, side * 4).connect(push).connect(body.frequency)
        body.connect(out)
        const tine = part(0.16 * v, out)
        tine.gain.setTargetAtTime(0, start, 0.16)
        osc('sine', Math.min(14000, hz * 14), side * 3, 0.16 * GONE).connect(tine)
      }
      const ring = 2 ** ((60 - midi) / 28)
      env.setValueAtTime(0, start)
      env.linearRampToValueAtTime(0.11 * v ** 1.3, start + 0.003)
      env.setTargetAtTime(0, start + 0.01, 1.5 * ring)
      voice.end = start + 10 * Math.max(1, ring)
      voice.fall = 0.09
      return done()
    }
    case 'tines': {
      // A struck tine swinging past a pickup, as wide as it was hit; it settles from a bark to a bell to a hum.
      const swing = Math.min(0.72, 0.03 + 0.69 * v ** 1.7) * (midi > 72 ? 2 ** ((72 - midi) / 20) : 1)
      const ring = 2 ** ((60 - midi) / 24)
      const near = node(ctx.createWaveShaper())
      near.curve = pickupCurve()
      const low = node(ctx.createBiquadFilter())
      low.type = 'highpass'
      low.frequency.value = Math.min(120, hz * 0.6)
      low.Q.value = 0.5
      near.connect(low).connect(lowpass(Math.min(15000, 2600 + 7500 * v))).connect(gain)
      const body = part(0, near)
      body.gain.setValueAtTime(0, start)
      body.gain.linearRampToValueAtTime(swing, start + 0.0025)
      body.gain.setTargetAtTime(swing * 0.42, start + 0.004, 0.32 * ring)
      body.gain.setTargetAtTime(0, start + 0.5 * ring, 2.6 * ring)
      osc('sine', hz).connect(body)
      // The tine's own overtone, far above and out of tune with it.
      if (hz * 6.27 < 14000) {
        const bell = part(0, near)
        bell.gain.setValueAtTime(0.03 + 0.1 * v * v, start)
        bell.gain.setTargetAtTime(0, start, 0.11 * ring ** 0.5)
        osc('sine', hz * 6.27, 0, 0.11 * ring ** 0.5 * GONE).connect(bell)
      }
      // The hammer's knock on the bar.
      const knock = part(0.16 * v * v, gain)
      knock.gain.setTargetAtTime(0, start + 0.002, 0.012)
      osc('triangle', 190 + hz * 0.4, 0, 0.012 * GONE).connect(knock)
      const top = TINES * (0.55 + 0.6 * v)
      env.setValueAtTime(top, start)
      env.setTargetAtTime(top * 0.5, start + 0.01, 0.4 * ring)
      voice.end = start + 12 * Math.max(0.5, ring)
      voice.fall = 0.055
      return done()
    }
    case 'brass': {
      const f = lowpass(420, 1.1)
      const top = Math.min(12000, 1300 + hz * 2 + 5200 * v * v)
      f.frequency.setValueAtTime(420, start)
      f.frequency.exponentialRampToValueAtTime(top, start + 0.07)
      f.frequency.setTargetAtTime(top * 0.55, start + 0.09, 0.25)
      f.connect(gain)
      osc('sawtooth', hz).connect(f)
      osc('sawtooth', hz, -9).connect(pan(-0.7, f))
      osc('sawtooth', hz, 9).connect(pan(0.7, f))
      env.setValueAtTime(0, start)
      env.linearRampToValueAtTime(0.052 * (0.35 + 0.65 * v), start + 0.035)
      voice.fall = 0.07
      return done()
    }
    case 'lead': {
      const f = lowpass(Math.min(9000, hz * 2 + 1100 * v), 0.8)
      f.connect(gain)
      osc('triangle', hz).connect(f)
      osc('sawtooth', hz, 6).connect(part(0.3, f))
      osc('sine', hz / 2).connect(part(0.25, f))
      env.setValueAtTime(0, start)
      env.linearRampToValueAtTime(0.062 * (0.4 + 0.6 * v), start + 0.03)
      voice.fall = 0.09
      return done()
    }
    case 'shimmer': {
      // High, slow and far away: the key's octaves rather than the key itself.
      const f = lowpass(Math.min(12000, 2600 + hz * 3))
      f.connect(gain)
      for (const [ratio, level, side] of [[1, 0.5, 0], [2, 0.8, -0.8], [2, 0.8, 0.8], [4, 0.26, -0.5], [4, 0.26, 0.5]]) {
        if (hz * ratio > 9000) continue
        osc(ratio === 1 ? 'triangle' : 'sawtooth', hz * ratio, side * 11).connect(part(level * (ratio === 1 ? 1 : 0.35), pan(side, f)))
      }
      env.setValueAtTime(0, start)
      env.linearRampToValueAtTime(0.125 * (0.4 + 0.6 * v), start + 0.9)
      voice.fall = 0.55
      return done()
    }
    case 'sub': {
      const low = midiToHz(fold(midi, 33, 47))
      const f = lowpass(260 + 500 * v)
      f.connect(gain)
      osc('sine', low).connect(gain)
      osc('triangle', low).connect(part(0.5, f))
      osc('sawtooth', low, 5).connect(part(0.2, f))
      env.setValueAtTime(0, start)
      env.linearRampToValueAtTime(0.068 * (0.4 + 0.6 * v), start + 0.012)
      voice.fall = 0.05
      return done()
    }
    case 'pipes': {
      if (!bank.pipes?.length) return null
      // One wheel for every rank, also for those that join later.
      const tune = ctx.createConstantSource()
      tune.offset.value = 0
      voice.sources.push(tune)
      voice.tuning.push(tune.offset)
      const ranks = new Map<number, GainNode>()
      const rank = (i: number, level: number, at: number): void => {
        // Past the end of the pipes a rank breaks back an octave, as on a real organ.
        const src = sustain(ctx, bank.pipes, fold(midi + STOPS[i].at, 36, 96))
        if (!src) return
        const g = part(level)
        tune.connect(src.detune)
        src.connect(g)
        voice.sources.push(src)
        ranks.set(i, g)
        src.start(at)
      }
      ranksOf(stops).forEach((level, i) => { if (level) rank(i, level, start) })
      voice.pull = (to) => {
        const t = ctx.currentTime
        ranksOf(to).forEach((level, i) => {
          if (level && !ranks.has(i)) {
            rank(i, 0, t)
            voice.sources[voice.sources.length - 1].stop(voice.end)
          }
          ranks.get(i)?.gain.setTargetAtTime(level, t, 0.02)
        })
      }
      env.setValueAtTime(0, start)
      env.linearRampToValueAtTime(0.19 * (0.6 + 0.4 * v), start + 0.03)
      voice.fall = 0.11
      return done()
    }
    case 'choir':
    case 'softChoir':
    case 'glass':
    case 'kora':
    case 'kalimba': {
      const takes = own[sound === 'choir' ? 'choirAh' : sound === 'softChoir' ? 'choirOoh' : sound]
      if (!takes?.length) return null
      const all = takes.map((t) => t.midi)
      const want = fold(midi, Math.min(...all), Math.max(...all))
      const take = takes.reduce((a, b) => (Math.abs(b.midi - want) < Math.abs(a.midi - want) ? b : a))
      const rate = 2 ** ((want - take.midi) / 12)
      const plucked = sound === 'kora' || sound === 'kalimba'
      const f = lowpass(2200 + 9500 * v * v)
      f.connect(gain)
      const length = take.buffer.duration
      const from = Math.random() * length
      for (const side of plucked ? [0] : [-0.62, 0.62]) {
        const src = ctx.createBufferSource()
        src.buffer = take.buffer
        src.playbackRate.value = rate
        src.loop = !plucked
        src.connect(pan(side, f))
        // The two sides of the choir sing the same note at different moments.
        src.start(start, plucked ? 0 : (from + (side > 0 ? length / 2 : 0)) % length)
        voice.sources.push(src)
        voice.tuning.push(src.detune)
      }
      if (plucked) {
        env.setValueAtTime((sound === 'kora' ? 0.62 : 0.38) * v ** 1.4, start)
        voice.end = start + length / rate
        voice.fall = 0.3
      } else {
        env.setValueAtTime(0, start)
        env.linearRampToValueAtTime((sound === 'glass' ? 0.15 : 0.17) * (0.3 + 0.7 * v), start + (sound === 'glass' ? 0.4 : 0.16))
        voice.fall = 0.22
      }
      return done()
    }
    default:
      return null
  }
}
