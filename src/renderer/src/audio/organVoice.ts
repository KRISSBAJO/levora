/**
 * The virtual organ's sound, synthesized: a tonewheel organ whose nine
 * drawbars mix sine partials at 16′ 5⅓′ 8′ 4′ 2⅔′ 2′ 1⅗′ 1⅓′ 1′, through a
 * rotary speaker (a spinning horn for the highs, a drum for the lows).
 */
import { sustain } from './sustain'
import type { StudioBank } from './studioBank'
import { DRAWN, MAIN, barsOf, tonesOf } from '@shared/band/stops'
import { midiToHz } from './bassVoice'

export interface OrganNoteSpec {
  midi: number
  /** Seconds the key is held. */
  duration: number
  /** 0–1: the volume (expression) pedal. */
  velocity: number
  /** The nine drawbars, 0–8. */
  drawbars: number[]
  swell?: 'rise' | 'fall'
  /** Played by hand: the stops that are on, which can change while it sounds. */
  stops?: number
}

export interface OrganVoiceHandle {
  gain: GainNode
  end: number
  releaseAt: number
  stop(when: number): void
  onEnded(cb: () => void): void
  extend(until: number): void
  /** Pitch, in cents, for the wheels. */
  tuning?: AudioParam[]
  /** Changes its drawbars while it sounds, from the player's stops. */
  pull?(stops: number): void
}

/**
 * Drawbar footages as harmonics of the 16′ sub-octave, so one oscillator at
 * half the key's pitch carries all nine: 16′=1, 5⅓′=3, 8′=2, 4′=4, 2⅔′=6, 2′=8, 1⅗′=10, 1⅓′=12, 1′=16.
 */
const HARMONIC = [1, 3, 2, 4, 6, 8, 10, 12, 16]

const waves = new WeakMap<BaseAudioContext, Map<string, PeriodicWave>>()

function organWave(ctx: BaseAudioContext, drawbars: number[]): PeriodicWave {
  let byBars = waves.get(ctx)
  if (!byBars) waves.set(ctx, (byBars = new Map()))
  const key = drawbars.join('')
  let w = byBars.get(key)
  if (!w) {
    const imag = new Float32Array(17)
    drawbars.forEach((b, n) => {
      // Each drawbar step is about 3 dB.
      if (b > 0) imag[HARMONIC[n]] += Math.pow(10, ((b - 8) * 3) / 20)
    })
    if (imag.every((x) => x === 0)) imag[2] = 0.0001
    w = ctx.createPeriodicWave(new Float32Array(17), imag, { disableNormalization: false })
    byBars.set(key, w)
  }
  return w
}

/** The stops that are not drawbars, as one wave: each as loud whatever else is on. */
function toneWave(ctx: BaseAudioContext, stops: number): PeriodicWave {
  const imag = new Float32Array(17)
  tonesOf(stops).forEach((t, n) => { imag[HARMONIC[n]] = t })
  return ctx.createPeriodicWave(new Float32Array(17), imag, { disableNormalization: true })
}

export function playOrganNote(ctx: BaseAudioContext, dest: AudioNode, n: OrganNoteSpec, start: number, bank?: StudioBank): OrganVoiceHandle {
  const v = Math.max(0.05, Math.min(1, n.velocity))
  const hold = Math.max(0.03, n.duration)
  const osc = ctx.createOscillator()
  osc.setPeriodicWave(organWave(ctx, n.drawbars))
  osc.frequency.setValueAtTime(midiToHz(n.midi) / 2, start)
  osc.detune.automationRate = 'k-rate'
  const gain = ctx.createGain()
  const peak = 0.065 * (0.35 + 0.65 * v)
  gain.gain.setValueAtTime(0, start)
  if (n.swell === 'rise') {
    gain.gain.linearRampToValueAtTime(peak * 0.45, start + 0.006)
    gain.gain.linearRampToValueAtTime(peak * 1.2, start + hold)
  } else if (n.swell === 'fall') {
    gain.gain.linearRampToValueAtTime(peak, start + 0.006)
    gain.gain.linearRampToValueAtTime(peak * 0.25, start + hold)
  } else gain.gain.linearRampToValueAtTime(peak, start + 0.006)
  // Keep drawbar harmonics and key click under the recorded pipe rank.
  const registration=Math.max(0,...n.drawbars)/8
  const live=n.stops!==undefined
  const pipe=live ? sustain(ctx,bank?.pipes,n.midi) : registration && sustain(ctx,bank?.pipes,n.midi)
  const rank=ctx.createGain(),bars=ctx.createGain()
  if(pipe){
    // By hand the recorded rank is the Main stop, and the bars are heard clearly beside it.
    rank.gain.value=live && !(n.stops! & MAIN) ? 0 : 2.25*registration
    bars.gain.value=live && !(n.stops! & DRAWN) ? 0 : .38
    pipe.connect(rank).connect(gain)
    osc.connect(bars).connect(gain)
    pipe.start(start)
  }else{
    if(live && !(n.stops! & DRAWN))bars.gain.value=0
    osc.connect(bars).connect(gain)
  }
  // The other stops, on a wave of their own.
  const tones=live ? ctx.createOscillator() : null
  if(tones){
    tones.setPeriodicWave(toneWave(ctx,n.stops!))
    tones.frequency.value=midiToHz(n.midi)/2
    tones.detune.automationRate='k-rate'
    const beside=ctx.createGain()
    beside.gain.value=pipe ? .45 : 1
    tones.connect(beside).connect(gain)
    tones.start(start)
  }
  gain.connect(dest)

  // The key click of a tonewheel organ.
  const len = Math.floor(ctx.sampleRate * 0.006)
  const buf = ctx.createBuffer(1, len, ctx.sampleRate)
  const d = buf.getChannelData(0)
  for (let k = 0; k < len; k++) d[k] = (Math.random() * 2 - 1) * (1 - k / len)
  const click = ctx.createBufferSource()
  click.buffer = buf
  const cg = ctx.createGain()
  cg.gain.value = 0.02 * v
  click.connect(cg).connect(dest)
  click.start(start)

  let releaseAt = start + hold
  gain.gain.setTargetAtTime(0, releaseAt, 0.008)
  let end = releaseAt + 0.06
  osc.start(start)
  osc.stop(end)
  if(pipe)pipe.stop(end)
  tones?.stop(end)
  let ended: (() => void) | null = null
  osc.onended = () => {
    if(pipe)pipe.disconnect()
    osc.disconnect()
    rank.disconnect()
    bars.disconnect()
    gain.disconnect()
    cg.disconnect()
    ended?.()
  }
  const handle: OrganVoiceHandle = {
    gain,
    tuning: [osc.detune, ...(pipe ? [pipe.detune] : []), ...(tones ? [tones.detune] : [])],
    end,
    releaseAt,
    pull(stops) {
      const t=ctx.currentTime
      osc.setPeriodicWave(organWave(ctx,barsOf(stops)))
      tones?.setPeriodicWave(toneWave(ctx,stops))
      bars.gain.setTargetAtTime(stops & DRAWN ? (pipe ? .38 : 1) : 0,t,.008)
      rank.gain.setTargetAtTime(stops & MAIN ? 2.25 : 0,t,.012)
    },
    stop(when) {
      try {
        if(pipe)pipe.stop(when)
        tones?.stop(when)
        osc.stop(when)
        click.stop(when)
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
      gain.gain.setTargetAtTime(0, releaseAt, 0.008)
      end = releaseAt + 0.06
      if(pipe)pipe.stop(end)
      tones?.stop(end)
      osc.stop(end)
      handle.releaseAt = releaseAt
      handle.end = end
    }
  }
  return handle
}

const SPEED = { slow: { horn: 0.83, drum: 0.7 }, fast: { horn: 6.75, drum: 5.9 } }

/**
 * The rotary speaker. The horn spins up and down quickly, the heavy drum
 * slowly, which is what makes the change of speed sound alive.
 */
export class RotarySpeaker {
  readonly input: GainNode
  private hornLfo: OscillatorNode
  private drumLfo: OscillatorNode
  private depths: { param: AudioParam; amount: number }[] = []

  constructor(
    private ctx: BaseAudioContext,
    dest: AudioNode
  ) {
    this.input = ctx.createGain()
    // A little valve drive before the speaker.
    const drive = ctx.createWaveShaper()
    const curve = new Float32Array(1024)
    for (let k = 0; k < curve.length; k++) {
      const x = (k / (curve.length - 1)) * 2 - 1
      curve[k] = Math.tanh(1.6 * x) / Math.tanh(1.6)
    }
    drive.curve = curve
    this.input.connect(drive)

    const lfo = (hz: number): OscillatorNode => {
      const o = ctx.createOscillator()
      o.frequency.value = hz
      o.start()
      return o
    }
    this.hornLfo = lfo(SPEED.slow.horn)
    this.drumLfo = lfo(SPEED.slow.drum)
    const out = ctx.createGain()
    out.connect(dest)

    const rotor = (filterType: BiquadFilterType, lfoNode: OscillatorNode, am: number, pan: number, vibrato: number): void => {
      const f = ctx.createBiquadFilter()
      f.type = filterType
      f.frequency.value = 800
      const delay = ctx.createDelay(0.01)
      delay.delayTime.value = 0.003
      const amp = ctx.createGain()
      amp.gain.value = 1 - am
      const panner = ctx.createStereoPanner()
      drive.connect(f).connect(delay).connect(amp).connect(panner).connect(out)
      const mod = (param: AudioParam, amount: number): void => {
        const g = ctx.createGain()
        g.gain.value = amount
        lfoNode.connect(g).connect(param)
        this.depths.push({ param: g.gain, amount })
      }
      mod(amp.gain, am)
      mod(panner.pan, pan)
      mod(delay.delayTime, vibrato)
    }
    rotor('highpass', this.hornLfo, 0.3, 0.7, 0.0007)
    rotor('lowpass', this.drumLfo, 0.2, 0.3, 0.0002)
  }

  /** Takes the speaker away for good. Its motors would turn on unheard otherwise. */
  close(): void {
    this.hornLfo.stop()
    this.drumLfo.stop()
    this.input.disconnect()
  }

  /** Changes the speed at `time`; 'off' stops the swirl (a stationary speaker). */
  set(speed: 'slow' | 'fast' | 'off', time: number): void {
    const t = Math.max(time, this.ctx.currentTime)
    for (const d of this.depths) d.param.setTargetAtTime(speed === 'off' ? 0 : d.amount, t, 0.05)
    if (speed === 'off') return
    this.hornLfo.frequency.setTargetAtTime(SPEED[speed].horn, t, speed === 'fast' ? 0.35 : 0.6)
    this.drumLfo.frequency.setTargetAtTime(SPEED[speed].drum, t, speed === 'fast' ? 1.2 : 1.8)
  }
}
