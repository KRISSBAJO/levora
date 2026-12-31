import {
  CHANNEL_IDS,
  EQ_HIGH_HZ,
  EQ_LOW_HZ,
  channelGates,
  dbToGain,
  delaySeconds,
  defaultMixer,
  DEFAULT_ROUTING,
  outputPlan,
  type ChannelId,
  type MixerSettings,
  type OutputPlan,
  type RoutingSettings
} from '@shared/mixer'

const BANDS = ['low', 'mid', 'high'] as const
type Band = (typeof BANDS)[number]
/** The tone controls in use. One that is flat changes nothing, so it is left out until it is first turned. */
interface Tone {
  bands: Partial<Record<Band, BiquadFilterNode>>
  first: AudioNode
  out: GainNode
}

interface Strip {
  input: GainNode
  tone: Tone
  /** When the tone controls just added have taken over. */
  toneAt: number
  shaped: GainNode
  comp: DynamicsCompressorNode
  compWet: GainNode
  compDry: GainNode
  pan: StereoPannerNode
  fader: GainNode
  gate: GainNode
  reverbSend: GainNode
  delaySend: GainNode
  /** A player's own share of the room, on top of what the mixer sends. */
  room: GainNode
  meter: AnalyserNode
}

export interface MixerLevels {
  /** Peak 0–1 (1 = full scale) since the last read. */
  channels: Record<ChannelId, number>
  click: number
  main: [number, number]
  monitor: [number, number]
  /** Limiter gain reduction, dB (0 or negative). */
  reduction: number
}

const SMOOTH = 0.015
/** How long added tone controls run unheard before they take over, and how long that takes, seconds. */
const WARM = 0.05
const SWAP = 0.02

/** Deterministic noise for the reverb tail. */
function noise(seed: number): () => number {
  let s = seed >>> 0 || 1
  return () => {
    s ^= s << 13
    s ^= s >>> 17
    s ^= s << 5
    return ((s >>> 0) / 0xffffffff) * 2 - 1
  }
}

/** A stereo room tail: decorrelated noise falling 60 dB over `seconds`. */
export function reverbImpulse(ctx: BaseAudioContext, seconds: number): AudioBuffer {
  const rate = ctx.sampleRate
  const length = Math.max(1, Math.floor(rate * seconds))
  const buffer = ctx.createBuffer(2, length, rate)
  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch)
    const rand = noise(0x5eed + ch * 7919)
    const k = 6.91 / seconds // e^(-k t) reaches -60 dB at t = seconds
    const preDelay = Math.floor(rate * 0.012)
    for (let i = preDelay; i < length; i++) data[i] = rand() * Math.exp((-k * i) / rate) * 0.5
  }
  return buffer
}

const halls = new WeakMap<BaseAudioContext, AudioBuffer>()
/** The hall the hand-played instruments bring along, worked out once. */
export function hallImpulse(ctx: BaseAudioContext): AudioBuffer {
  let hall = halls.get(ctx)
  if (!hall) halls.set(ctx, (hall = reverbImpulse(ctx, 3.2)))
  return hall
}

/**
 * The mixer inside the audio context.
 *
 * drums: voice → channel (EQ → compressor → pan → fader → mute/solo) → master
 *        channel → reverb and delay sends → returns → master
 * master fader → limiter → house mix
 * click → click fader → mute → (house mix if routed there) and musicians' mix
 * house mix and musicians' mix → device outputs (merger) → panic gate → device
 *
 * The panic gate sits after everything, so Panic silences every output at once.
 */
export class MixerGraph {
  readonly strips: Record<ChannelId, Strip>
  readonly click: GainNode
  private clickGate: GainNode
  private clickMeter: AnalyserNode
  private clickToMain: GainNode
  readonly master: GainNode
  /** What the house hears, for recording: it stays joined however the outputs are set. */
  readonly tape: GainNode
  private limiter: DynamicsCompressorNode
  private main: GainNode
  private mainMeters: [AnalyserNode, AnalyserNode]
  private monitor: GainNode
  private monitorDrums: GainNode
  private monitorLimiter: DynamicsCompressorNode
  private monitorMeters: [AnalyserNode, AnalyserNode]
  private reverbIn: GainNode
  private convolver: ConvolverNode
  private reverbTone: BiquadFilterNode
  private reverbReturn: GainNode
  private delayIn: GainNode
  private delay: DelayNode
  private delayTone: BiquadFilterNode
  private delayFeedback: GainNode
  private delayReturn: GainNode
  readonly gate: GainNode
  private outputNodes: AudioNode[] = []
  private mixer: MixerSettings = defaultMixer()
  private routing: RoutingSettings = DEFAULT_ROUTING
  private reverbSize = 0

  /** Panic: what is still going round in the room and the echo is thrown away, so none of it is heard when the sound comes back. */
  emptyRoom(): void {
    const room = this.ctx.createConvolver()
    room.buffer = this.convolver.buffer
    this.reverbIn.disconnect()
    this.convolver.disconnect()
    this.reverbIn.connect(room).connect(this.reverbTone)
    this.convolver = room
    const echo = this.ctx.createDelay(2.5)
    echo.delayTime.value = delaySeconds(this.mixer.delay, this.bpm)
    this.delayIn.disconnect()
    this.delayFeedback.disconnect()
    this.delay.disconnect()
    this.delayIn.connect(echo).connect(this.delayTone)
    this.delayFeedback.connect(echo)
    this.delay = echo
  }
  private bpm = 72
  private buf = new Float32Array(2048)
  plan: OutputPlan

  constructor(
    private ctx: AudioContext,
    volumes: { master: number; click: number }
  ) {
    const gain = (v = 1): GainNode => {
      const g = ctx.createGain()
      g.gain.value = v
      return g
    }
    const analyser = (): AnalyserNode => {
      const a = ctx.createAnalyser()
      a.fftSize = 2048 // ~43 ms: longer than the gap between meter reads, so no hit is missed
      return a
    }

    this.master = gain(volumes.master)
    this.limiter = ctx.createDynamicsCompressor()
    this.limiter.knee.value = 0
    this.limiter.ratio.value = 20
    this.limiter.attack.value = 0.001
    this.limiter.release.value = 0.1
    // Web Audio's compressor threshold isn't a hard peak ceiling. Reserve
    // 3 dB after its automatic makeup gain for simultaneous band transients.
    this.main = gain(dbToGain(-3))
    // Web Audio clamps WaveShaper inputs at unity. A smooth knee catches
    // overshoots while leaving the body of the signal at unity gain.
    const safety=ctx.createWaveShaper()
    safety.curve=Float32Array.from({length:4097},(_,i)=>{
      const x=i/2048-1
      const excess=Math.max(0,Math.abs(x)-.85)
      return x-Math.sign(x)*excess*excess/.3
    })
    this.master.connect(this.limiter).connect(safety).connect(this.main)
    this.tape = gain(dbToGain(-3))
    safety.connect(this.tape)
    this.mainMeters = [analyser(), analyser()]

    // Effects.
    this.reverbIn = gain()
    this.convolver = ctx.createConvolver()
    this.reverbTone = ctx.createBiquadFilter()
    this.reverbTone.type = 'lowpass'
    this.reverbReturn = gain(0)
    this.reverbIn.connect(this.convolver).connect(this.reverbTone).connect(this.reverbReturn).connect(this.master)
    this.delayIn = gain()
    this.delay = ctx.createDelay(2.5)
    this.delayTone = ctx.createBiquadFilter()
    this.delayTone.type = 'lowpass'
    this.delayTone.frequency.value = 4500
    this.delayFeedback = gain(0)
    this.delayReturn = gain(0)
    this.delayIn.connect(this.delay).connect(this.delayTone)
    this.delayTone.connect(this.delayFeedback).connect(this.delay)
    this.delayTone.connect(this.delayReturn).connect(this.master)

    // Channels.
    const strips = {} as Record<ChannelId, Strip>
    for (const id of CHANNEL_IDS) {
      const s: Strip = {
        input: gain(),
        tone: this.makeTone([], null),
        toneAt: 0,
        shaped: gain(),
        comp: ctx.createDynamicsCompressor(),
        compWet: gain(0),
        compDry: gain(1),
        pan: ctx.createStereoPanner(),
        fader: gain(),
        gate: gain(),
        reverbSend: gain(0),
        delaySend: gain(0),
        room: gain(0),
        meter: analyser()
      }
      s.comp.attack.value = 0.005
      s.comp.release.value = 0.12
      s.comp.knee.value = 6
      s.input.connect(s.tone.first)
      s.tone.out.connect(s.shaped)
      // The compressor and the sends join in only while they are used: see use().
      s.comp.connect(s.compWet).connect(s.pan)
      s.shaped.connect(s.compDry).connect(s.pan)
      s.pan.connect(s.fader).connect(s.gate)
      s.gate.connect(this.master)
      s.gate.connect(s.meter)
      s.reverbSend.connect(this.reverbIn)
      s.delaySend.connect(this.delayIn)
      s.room.connect(this.reverbIn)
      strips[id] = s
    }
    this.strips = strips

    // Click and the musicians' mix.
    this.click = gain(volumes.click)
    this.clickGate = gain()
    this.clickMeter = analyser()
    this.clickToMain = gain(1)
    this.click.connect(this.clickGate)
    this.clickGate.connect(this.clickMeter)
    this.clickGate.connect(this.clickToMain).connect(this.master)
    this.monitor = gain()
    this.monitorDrums = gain(this.routing.monitorDrums)
    this.monitorDrums.connect(this.monitor) // main → monitorDrums is made in connectOutputs
    this.clickGate.connect(this.monitor)
    this.monitorLimiter = ctx.createDynamicsCompressor()
    this.monitorLimiter.threshold.value = -1
    this.monitorLimiter.knee.value = 0
    this.monitorLimiter.ratio.value = 20
    this.monitorLimiter.attack.value = 0.001
    this.monitorMeters = [analyser(), analyser()]

    this.gate = gain()
    this.gate.channelInterpretation = 'discrete'
    this.plan = outputPlan(this.routing, this.deviceChannels())
    this.connectOutputs()
    this.applyMixer(this.mixer)
  }

  /** Channels the output device offers. */
  deviceChannels(): number {
    return this.ctx.destination.maxChannelCount || 2
  }

  /* ---------- settings ---------- */

  private makeTone(wanted: readonly Band[], eq: MixerSettings['channels'][ChannelId]['eq'] | null): Tone {
    const out = this.ctx.createGain()
    const bands: Tone['bands'] = {}
    let first: AudioNode = out
    let last: AudioNode | null = null
    for (const band of BANDS) {
      if (!wanted.includes(band)) continue
      const f = this.ctx.createBiquadFilter()
      f.type = band === 'low' ? 'lowshelf' : band === 'mid' ? 'peaking' : 'highshelf'
      f.frequency.value = band === 'low' ? EQ_LOW_HZ : band === 'mid' ? (eq?.midFreq ?? 1000) : EQ_HIGH_HZ
      if (band === 'mid') f.Q.value = 1
      f.gain.value = eq?.[band] ?? 0
      bands[band] = f
      if (last) last.connect(f)
      else first = f
      last = f
    }
    last?.connect(out)
    return { bands, first, out }
  }

  /**
   * Brings in the tone controls `eq` turns that this channel has not used yet.
   * They start flat beside the old ones, sounding just the same, and take over
   * without a click; only then are they turned.
   */
  private growTone(s: Strip, was: MixerSettings['channels'][ChannelId]['eq'], eq: typeof was): void {
    const old = s.tone
    const wanted = BANDS.filter((b) => old.bands[b] || eq[b] !== 0)
    if (wanted.every((b) => old.bands[b])) return
    const next = this.makeTone(wanted, { ...was, ...Object.fromEntries(wanted.filter((b) => !old.bands[b]).map((b) => [b, 0])) })
    const from = Math.max(this.ctx.currentTime + WARM, s.toneAt)
    s.toneAt = from + SWAP
    next.out.gain.value = 0
    next.out.gain.setValueAtTime(0, from)
    next.out.gain.linearRampToValueAtTime(1, s.toneAt)
    old.out.gain.setValueAtTime(1, from)
    old.out.gain.linearRampToValueAtTime(0, s.toneAt)
    s.input.connect(next.first)
    next.out.connect(s.shaped)
    s.tone = next
    setTimeout(() => {
      s.input.disconnect(old.first)
      old.out.disconnect()
    }, (s.toneAt - this.ctx.currentTime) * 1000 + 500)
  }

  private used = new Set<AudioNode>()
  private leaving = new Map<AudioNode, ReturnType<typeof setTimeout>>()
  /** Joins `to` while it is heard, and lets it go once it has faded: at zero it would be worked out for nothing. */
  private use(from: AudioNode, to: AudioNode, on: boolean): void {
    if (this.used.has(to) === on) return
    if (on) {
      this.used.add(to)
      clearTimeout(this.leaving.get(to))
      if (!this.leaving.delete(to)) from.connect(to)
      return
    }
    this.used.delete(to)
    this.leaving.set(to, setTimeout(() => {
      this.leaving.delete(to)
      from.disconnect(to)
    }, 500))
  }

  applyMixer(m: MixerSettings): void {
    const before = this.mixer
    this.mixer = m
    const t = this.ctx.currentTime
    const set = (p: AudioParam, v: number): void => void p.setTargetAtTime(v, t, SMOOTH)
    const gates = channelGates(m)
    for (const id of CHANNEL_IDS) {
      const c = m.channels[id]
      const s = this.strips[id]
      this.growTone(s, before.channels[id].eq, c.eq)
      const turn = Math.max(t, s.toneAt)
      for (const b of BANDS) s.tone.bands[b]?.gain.setTargetAtTime(c.eq[b], turn, SMOOTH)
      s.tone.bands.mid?.frequency.setTargetAtTime(c.eq.midFreq, turn, SMOOTH)
      this.use(s.shaped, s.comp, c.comp.on)
      this.use(s.gate, s.reverbSend, c.reverb > 0)
      this.use(s.gate, s.delaySend, c.delay > 0)
      set(s.comp.threshold, c.comp.threshold)
      set(s.comp.ratio, c.comp.ratio)
      // Make-up gain keeps a compressed channel about as loud as before.
      const makeUp = c.comp.on ? dbToGain(Math.min(9, (-c.comp.threshold * (1 - 1 / c.comp.ratio)) / 3)) : 0
      set(s.compWet.gain, makeUp)
      set(s.compDry.gain, c.comp.on ? 0 : 1)
      set(s.pan.pan, c.pan)
      set(s.fader.gain, dbToGain(c.volume))
      set(s.gate.gain, gates[id])
      set(s.reverbSend.gain, c.reverb)
      set(s.delaySend.gain, c.delay)
    }
    if (m.reverb.size !== this.reverbSize || !this.convolver.buffer) {
      this.reverbSize = m.reverb.size
      this.convolver.buffer = reverbImpulse(this.ctx, m.reverb.size)
    }
    set(this.reverbTone.frequency, m.reverb.tone)
    set(this.reverbReturn.gain, m.reverb.level)
    set(this.delay.delayTime, delaySeconds(m.delay, this.bpm))
    set(this.delayFeedback.gain, m.delay.feedback)
    set(this.delayReturn.gain, m.delay.level)
    this.limiter.threshold.setValueAtTime(m.ceiling, t)
    set(this.clickGate.gain, m.clickMute ? 0 : 1)
  }

  /** How much of a channel a player puts in the room the whole band shares. */
  shareRoom(id: ChannelId, amount: number): void {
    const s = this.strips[id]
    this.use(s.gate, s.room, amount > 0)
    s.room.gain.setTargetAtTime(amount, this.ctx.currentTime, SMOOTH)
  }

  setTempo(bpm: number): void {
    if (bpm === this.bpm) return
    this.bpm = bpm
    if (this.mixer.delay.division !== 'ms') this.delay.delayTime.setTargetAtTime(delaySeconds(this.mixer.delay, bpm), this.ctx.currentTime, 0.05)
  }

  setMaster(v: number): void {
    this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.02)
  }

  setClick(v: number): void {
    this.click.gain.setTargetAtTime(v, this.ctx.currentTime, 0.02)
  }

  applyRouting(r: RoutingSettings): void {
    const changed = JSON.stringify(r) !== JSON.stringify(this.routing)
    this.routing = r
    this.monitorDrums.gain.setTargetAtTime(r.monitorDrums, this.ctx.currentTime, SMOOTH)
    const plan = outputPlan(r, this.deviceChannels())
    if (!changed && JSON.stringify(plan) === JSON.stringify(this.plan)) return
    this.plan = plan
    this.connectOutputs()
  }

  /** Re-reads what the device offers (after a device change). */
  refreshDevice(): void {
    const plan = outputPlan(this.routing, this.deviceChannels())
    if (JSON.stringify(plan) === JSON.stringify(this.plan)) return
    this.plan = plan
    this.connectOutputs()
  }

  private connectOutputs(): void {
    const ctx = this.ctx
    for (const n of this.outputNodes) n.disconnect()
    this.main.disconnect()
    this.monitorLimiter.disconnect()
    this.gate.disconnect()
    // Meter taps and the drums in the musicians' mix (disconnect() removes them too).
    const mainSplit = ctx.createChannelSplitter(2)
    this.main.connect(mainSplit)
    mainSplit.connect(this.mainMeters[0], 0)
    mainSplit.connect(this.mainMeters[1], 1)
    this.main.connect(this.monitorDrums)
    const monSplit = ctx.createChannelSplitter(2)
    this.monitorLimiter.connect(monSplit)
    monSplit.connect(this.monitorMeters[0], 0)
    monSplit.connect(this.monitorMeters[1], 1)
    this.outputNodes = [mainSplit, monSplit]

    const plan = this.plan
    // Without an output of its own, nobody hears the musicians' mix.
    this.monitor.disconnect()
    if (plan.monitor.length) this.monitor.connect(this.monitorLimiter)
    this.clickToMain.gain.setValueAtTime(plan.clickInMain ? 1 : 0, ctx.currentTime)
    const dest = ctx.destination
    dest.channelCount = plan.channels
    dest.channelCountMode = 'explicit'
    dest.channelInterpretation = plan.channels > 2 ? 'discrete' : 'speakers'
    this.gate.channelCount = plan.channels
    this.gate.channelCountMode = 'explicit'
    const merger = ctx.createChannelMerger(plan.channels)
    this.outputNodes.push(merger)

    const route = (from: AudioNode, outs: number[]): void => {
      if (outs.length === 0) return
      if (outs.length === 1) {
        // Mono: fold left and right together.
        const mono = ctx.createGain()
        mono.channelCount = 1
        mono.channelCountMode = 'explicit'
        mono.channelInterpretation = 'speakers'
        from.connect(mono).connect(merger, 0, outs[0])
        this.outputNodes.push(mono)
        return
      }
      const split = ctx.createChannelSplitter(2)
      from.connect(split)
      split.connect(merger, 0, outs[0])
      split.connect(merger, 1, outs[1])
      this.outputNodes.push(split)
    }
    route(this.main, plan.foh)
    route(this.monitorLimiter, plan.monitor)
    merger.connect(this.gate).connect(dest)
  }

  /* ---------- meters ---------- */

  private peak(a: AnalyserNode): number {
    if (this.buf.length !== a.fftSize) this.buf = new Float32Array(a.fftSize)
    a.getFloatTimeDomainData(this.buf)
    let p = 0
    for (let i = 0; i < this.buf.length; i++) {
      const v = Math.abs(this.buf[i])
      if (v > p) p = v
    }
    return p
  }

  levels(): MixerLevels {
    const channels = {} as Record<ChannelId, number>
    for (const id of CHANNEL_IDS) channels[id] = this.peak(this.strips[id].meter)
    return {
      channels,
      click: this.peak(this.clickMeter),
      main: [this.peak(this.mainMeters[0]), this.peak(this.mainMeters[1])],
      monitor: this.plan.monitor.length ? [this.peak(this.monitorMeters[0]), this.peak(this.monitorMeters[1])] : [0, 0],
      reduction: typeof this.limiter.reduction === 'number' ? this.limiter.reduction : 0
    }
  }
}
