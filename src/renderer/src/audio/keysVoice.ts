/**
 * The virtual keyboard's synthesis and sample fallback:
 * grand piano, electric piano, worship pad and strings. Each note is a small
 * Web Audio graph started at an exact audio-clock time.
 */
import { sustain } from './sustain'
import type { StudioBank } from './studioBank'
import { midiToHz } from './bassVoice'

export type KeysVoiceName = 'piano' | 'epiano' | 'pad' | 'strings'

export interface KeysNoteSpec {
  midi: number
  /** Seconds the key is held. */
  duration: number
  /** 0–1. */
  velocity: number
  voice: KeysVoiceName
  sectionStrings?:boolean
  hymnLead?:boolean
  /** Level rises across the note (fills). */
  swell?: boolean
}

export interface KeysVoiceHandle {
  gain: GainNode
  end: number
  /** When the release starts. */
  releaseAt: number
  stop(when: number): void
  onEnded(cb: () => void): void
  /** Holds a pad or string note longer instead of playing it again. */
  extend(until: number): void
  /** Pitch, in cents, for the wheels. */
  tuning?: AudioParam[]
}

const pianoWaves = new WeakMap<BaseAudioContext, PeriodicWave>()

/** A hammered string: strong fundamental, harmonics falling away, a little of the 2nd and 3rd. */
function pianoWave(ctx: BaseAudioContext): PeriodicWave {
  let w = pianoWaves.get(ctx)
  if (!w) {
    const amps = [1, 0.55, 0.32, 0.18, 0.12, 0.08, 0.05, 0.035, 0.02, 0.012]
    w = ctx.createPeriodicWave(new Float32Array(amps.length + 1), new Float32Array([0, ...amps]))
    pianoWaves.set(ctx, w)
  }
  return w
}

const RELEASE: Record<KeysVoiceName, number> = { piano: 0.14, epiano: 0.18, pad: 1.1, strings: 0.45 }

export function playKeysNote(ctx: BaseAudioContext, dest: AudioNode, n: KeysNoteSpec, start: number, bank?: StudioBank): KeysVoiceHandle {
  const v = Math.max(0.05, Math.min(1, n.velocity))
  const hz = midiToHz(n.midi)
  const hold = Math.max(0.05, n.duration)
  const release = RELEASE[n.voice]
  const gain = ctx.createGain()
  const sources: (OscillatorNode | AudioBufferSourceNode)[] = []
  const nodes: AudioNode[] = [gain]
  const osc = (type: OscillatorType | PeriodicWave, freq: number, detuneCents = 0): OscillatorNode => {
    const o = ctx.createOscillator()
    if (typeof type === 'string') o.type = type as OscillatorType
    else o.setPeriodicWave(type as PeriodicWave)
    o.frequency.setValueAtTime(freq, start)
    o.detune.value = detuneCents
    o.detune.automationRate = 'k-rate'
    sources.push(o)
    return o
  }
  let peak: number
  let releaseAt = start + hold

  const section = n.voice==='strings' && sustain(ctx,bank?.bowed,n.midi)
  if(section){
    sources.push(section)
    const pan=ctx.createStereoPanner()
    pan.pan.value=n.midi<55?.23:-.22
    section.connect(pan).connect(gain)
    nodes.push(pan)
    peak=(n.sectionStrings?.096:.19)*(.33+.67*v)
    gain.gain.setValueAtTime(0,start)
    gain.gain.linearRampToValueAtTime(peak*(n.swell?.32:1),start+Math.min(.065,hold*.42))
    if(n.swell)gain.gain.linearRampToValueAtTime(peak*1.25,start+hold)
  } else if (n.voice === 'piano') {
    // Two slightly detuned strings per key, a filter that closes as the note dies, a hammer knock.
    const filter = ctx.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.setValueAtTime(Math.min(16000, hz * (3 + 9 * v)), start)
    filter.frequency.setTargetAtTime(Math.min(8000, hz * 2.2), start + 0.01, 0.35)
    nodes.push(filter)
    osc(pianoWave(ctx), hz, -1.5).connect(filter)
    osc(pianoWave(ctx), hz, 1.8).connect(filter)
    filter.connect(gain)
    peak = 0.16 * v * v + 0.02
    const tau = Math.max(0.35, 1.6 - (n.midi - 48) * 0.03) // low notes ring longer
    gain.gain.setValueAtTime(0, start)
    gain.gain.linearRampToValueAtTime(peak, start + 0.004)
    gain.gain.setTargetAtTime(peak * 0.3, start + 0.01, 0.12)
    gain.gain.setTargetAtTime(0.0001, start + 0.15, tau)
    const len = Math.floor(ctx.sampleRate * 0.02)
    const buf = ctx.createBuffer(1, len, ctx.sampleRate)
    const d = buf.getChannelData(0)
    for (let k = 0; k < len; k++) d[k] = (Math.random() * 2 - 1) * Math.exp(-k / (len / 6))
    const knock = ctx.createBufferSource()
    knock.buffer = buf
    const bp = ctx.createBiquadFilter()
    bp.type = 'bandpass'
    bp.frequency.value = Math.min(5000, hz * 4)
    const kg = ctx.createGain()
    kg.gain.value = 0.05 * v
    knock.connect(bp).connect(kg).connect(dest)
    knock.start(start)
  } else if (n.voice === 'epiano') {
    // A tine: a sine whose bell-like brightness (FM) fades quickly into a soft tone.
    const carrier = osc('sine', hz)
    const mod = osc('sine', hz)
    const modGain = ctx.createGain()
    modGain.gain.setValueAtTime(hz * (0.6 + 2.2 * v), start)
    modGain.gain.setTargetAtTime(hz * 0.15, start + 0.005, 0.18)
    mod.connect(modGain).connect(carrier.frequency)
    nodes.push(modGain)
    carrier.connect(gain)
    peak = 0.17 * v * v + 0.02
    gain.gain.setValueAtTime(0, start)
    gain.gain.linearRampToValueAtTime(peak, start + 0.003)
    gain.gain.setTargetAtTime(peak * 0.45, start + 0.01, 0.3)
    gain.gain.setTargetAtTime(0.0001, start + 0.4, 1.4)
  } else {
    // Pad: two detuned saws, dark and slow. Strings: three saws, brighter, with vibrato.
    const strings = n.voice === 'strings'
    const filter = ctx.createBiquadFilter()
    filter.type = 'lowpass'
    filter.Q.value = 0.6
    filter.frequency.value = strings ? 1100 + 1800 * v : 700 + 900 * v
    if(strings){
      filter.frequency.setValueAtTime(680,start)
      filter.frequency.exponentialRampToValueAtTime(1250+2000*v,start+Math.min(.27,hold))
      filter.frequency.setTargetAtTime(980+850*v,start+hold*.7,.18)
    }
    nodes.push(filter)
    const detunes = strings ? [-9, 0, 9] : [-7, 7]
    for (const dc of detunes) osc('sawtooth', hz, dc).connect(filter)
    if (!strings) osc('triangle', hz / 2).connect(filter)
    if (strings) {
      const lfo = osc('sine', 4.7+(n.midi%7)*.13)
      const depth = ctx.createGain()
      depth.gain.setValueAtTime(0,start)
      depth.gain.linearRampToValueAtTime(4.5,start+.42)
      lfo.connect(depth)
      for (const s of sources.slice(0, 2)) depth.connect(s.detune)
      nodes.push(depth)
    }
    filter.connect(gain)
    peak = (n.sectionStrings ? .025 : strings ? 0.075 : 0.07) * (0.4 + 0.6 * v)
    const attack = strings ? 0.18 : 0.6
    gain.gain.setValueAtTime(0, start)
    if (n.swell) {
      gain.gain.linearRampToValueAtTime(peak * 0.35, start + Math.min(attack, hold / 2))
      gain.gain.linearRampToValueAtTime(peak * 1.25, start + hold)
    } else gain.gain.linearRampToValueAtTime(peak, start + Math.min(attack, hold))
  }

  gain.gain.setTargetAtTime(0, releaseAt, release / 4)
  gain.connect(dest)
  let end = releaseAt + release + 0.05
  for (const s of sources) {
    s.start(start)
    s.stop(end)
  }
  let ended: (() => void) | null = null
  sources[0].onended = () => {
    for (const s of sources) s.disconnect()
    for (const node of nodes) node.disconnect()
    ended?.()
  }
  const handle: KeysVoiceHandle = {
    gain,
    tuning: sources.map((s) => s.detune),
    end,
    releaseAt,
    stop(when) {
      try {
        for (const s of sources) s.stop(when)
      } catch {
        /* already stopped */
      }
    },
    onEnded(cb) {
      ended = cb
    },
    extend(until) {
      if (until <= releaseAt) return
      gain.gain.cancelScheduledValues(releaseAt)
      gain.gain.setValueAtTime(peak, releaseAt)
      releaseAt = until
      gain.gain.setTargetAtTime(0, releaseAt, release / 4)
      end = releaseAt + release + 0.05
      for (const s of sources) s.stop(end)
      handle.releaseAt = releaseAt
      handle.end = end
    }
  }
  return handle
}
