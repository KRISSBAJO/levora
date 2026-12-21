/**
 * The virtual bass guitar's sound, synthesized (no recorded samples yet):
 * fingerstyle (round, warm), slap (bright thumb attack) and pick. Each note
 * is a small Web Audio graph started at an exact audio-clock time.
 */
export type BassTone = 'finger' | 'slap' | 'pick'

export interface BassNoteSpec {
  /** MIDI note (E1 = 28, the low E string). */
  midi: number
  /** Seconds the note is held. */
  duration: number
  /** 0–1. */
  velocity: number
  tone: BassTone
  /** A slide into the note from this many semitones below (gospel runs). */
  slideFrom?: number
}

export interface BassVoiceHandle {
  gain: GainNode
  end: number
  stop(when: number): void
  onEnded(cb: () => void): void
}

const waves = new WeakMap<BaseAudioContext, Record<BassTone, PeriodicWave>>()

/** Harmonic recipes: a plucked string is strong in the low harmonics, slap adds the upper ones. */
function wavesFor(ctx: BaseAudioContext): Record<BassTone, PeriodicWave> {
  let w = waves.get(ctx)
  if (!w) {
    const make = (amps: number[]): PeriodicWave => {
      const real = new Float32Array(amps.length + 1)
      const imag = new Float32Array([0, ...amps])
      return ctx.createPeriodicWave(real, imag)
    }
    w = {
      finger: make([1, 0.42, 0.2, 0.1, 0.05, 0.025]),
      slap: make([1, 0.7, 0.55, 0.45, 0.35, 0.28, 0.2, 0.15, 0.1]),
      pick: make([1, 0.55, 0.38, 0.25, 0.16, 0.1, 0.06])
    }
    waves.set(ctx, w)
  }
  return w
}

export const midiToHz = (midi: number): number => 440 * Math.pow(2, (midi - 69) / 12)

export function playBassNote(ctx: BaseAudioContext, dest: AudioNode, n: BassNoteSpec, start: number): BassVoiceHandle {
  const v = Math.max(0.05, Math.min(1, n.velocity))
  const hz = midiToHz(n.midi)
  const osc = ctx.createOscillator()
  osc.setPeriodicWave(wavesFor(ctx)[n.tone])
  if (n.slideFrom) {
    osc.frequency.setValueAtTime(midiToHz(n.midi - n.slideFrom), start)
    osc.frequency.exponentialRampToValueAtTime(hz, start + 0.06)
  } else osc.frequency.setValueAtTime(hz, start)
  // A sine an octave below fills out the low end like a real bass cabinet.
  const sub = ctx.createOscillator()
  sub.type = 'sine'
  sub.frequency.setValueAtTime(hz, start)
  const subGain = ctx.createGain()
  subGain.gain.value = n.tone === 'slap' ? 0.35 : 0.6

  const filter = ctx.createBiquadFilter()
  filter.type = 'lowpass'
  filter.Q.value = n.tone === 'slap' ? 2.5 : 0.9
  const open = n.tone === 'slap' ? 2600 + v * 2400 : n.tone === 'pick' ? 1500 + v * 1300 : 650 + v * 900
  const closed = n.tone === 'slap' ? 900 : n.tone === 'pick' ? 800 : 420
  filter.frequency.setValueAtTime(open, start)
  filter.frequency.setTargetAtTime(closed, start + 0.01, n.tone === 'slap' ? 0.06 : 0.12)

  const gain = ctx.createGain()
  const peak = 0.55 * v * v + 0.05
  const hold = Math.max(0.05, n.duration)
  const release = 0.06
  gain.gain.setValueAtTime(0, start)
  gain.gain.linearRampToValueAtTime(peak, start + (n.tone === 'finger' ? 0.008 : 0.003))
  // A plucked string fades while it is held.
  gain.gain.setTargetAtTime(peak * (n.tone === 'slap' ? 0.35 : 0.6), start + 0.02, n.tone === 'slap' ? 0.15 : 0.4)
  gain.gain.setTargetAtTime(0, start + hold, release / 3)
  const end = start + hold + release + 0.02

  osc.connect(filter)
  sub.connect(subGain).connect(filter)
  filter.connect(gain).connect(dest)

  // The thumb or pick hitting the string.
  let click: AudioBufferSourceNode | null = null
  if (n.tone !== 'finger') {
    const len = Math.floor(ctx.sampleRate * 0.012)
    const buf = ctx.createBuffer(1, len, ctx.sampleRate)
    const d = buf.getChannelData(0)
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len / 5))
    click = ctx.createBufferSource()
    click.buffer = buf
    const hp = ctx.createBiquadFilter()
    hp.type = 'highpass'
    hp.frequency.value = n.tone === 'slap' ? 1800 : 2500
    const cg = ctx.createGain()
    cg.gain.value = (n.tone === 'slap' ? 0.35 : 0.12) * v
    click.connect(hp).connect(cg).connect(dest)
    click.start(start)
  }

  osc.start(start)
  sub.start(start)
  osc.stop(end)
  sub.stop(end)
  return {
    gain,
    end,
    stop(when) {
      try {
        osc.stop(when)
        sub.stop(when)
        click?.stop(when)
      } catch {
        /* already stopped */
      }
    },
    onEnded(cb) {
      osc.onended = () => {
        osc.disconnect()
        sub.disconnect()
        subGain.disconnect()
        filter.disconnect()
        gain.disconnect()
        cb()
      }
    }
  }
}
