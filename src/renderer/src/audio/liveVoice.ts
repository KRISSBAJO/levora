/**
 * A key played by hand: unlike the band's notes, nobody knows how long it
 * will be held, so it sounds until it is let go.
 */
import { playConcert, type ConcertBank } from './concertGrand'
import { holds, type HandSound } from '@shared/band/handKeys'
import { LONG, makeVoice } from './handVoices'
import type { SignatureBank } from './signatureVoice'
import { playKeysNote } from './keysVoice'
import { playOrganNote } from './organVoice'
import type { StudioBank } from './studioBank'

export interface LiveVoice {
  src: { stop(when?: number): void }
  gain: GainNode
  /** When it would end by itself. */
  end: number
  /** Pitch, in cents, for the wheels. */
  tuning: AudioParam[]
  release(delay?: number): void
  onEnded(cb: () => void): void
}

interface Ringing {
  buffer: AudioBuffer
  /** Where the tail begins, and how fast it dies away (per second). */
  tail: number
  fade: number
}
const ringing = new WeakMap<AudioBuffer, Ringing>()

/**
 * The recordings last three seconds; a held string rings longer. The last part
 * is evened out and joined to itself so it can go round, and the gain then
 * carries on dying away at the speed the recording did.
 */
export function ring(ctx: BaseAudioContext, take: AudioBuffer): Ringing {
  const known = ringing.get(take)
  if (known) return known
  const rate = take.sampleRate
  const from = take.getChannelData(0)
  const end = from.length
  const tail = Math.floor(end - 1.25 * rate)
  const join = Math.floor(0.45 * rate)
  const rms = (a: number, b: number): number => {
    let s = 0
    for (let i = a; i < b; i++) s += from[i] * from[i]
    return Math.sqrt(s / (b - a)) + 1e-7
  }
  const half = Math.floor(rate / 2)
  const fade = Math.max(0.45, Math.min(4, Math.log(rms(tail - half, tail) / rms(end - half, end)) / ((end - tail) / rate)))
  const buffer = ctx.createBuffer(1, end, rate)
  const to = buffer.getChannelData(0)
  const even = (i: number): number => from[i] * Math.exp((fade * (i - tail)) / rate)
  for (let i = 0; i < end; i++) {
    const into = i - (end - join)
    if (i < tail) to[i] = from[i]
    else if (into < 0) to[i] = even(i)
    else {
      const x = ((into / join) * Math.PI) / 2
      to[i] = even(i) * Math.cos(x) + even(tail - join + into) * Math.sin(x)
    }
  }
  const made = { buffer, tail: tail / rate, fade }
  ringing.set(take, made)
  return made
}

const VOLUME = { piano: 0.45, epiano: 0.23 }

function playStruck(ctx: BaseAudioContext, bank: StudioBank, dest: AudioNode, sound: 'piano' | 'epiano', midi: number, velocity: number, start: number): LiveVoice | null {
  const takes = bank[sound]
  if (!takes?.length) return null
  const near = takes.reduce((a, b) => (Math.abs(b.midi - midi) < Math.abs(a.midi - midi) ? b : a))
  // The recordings cover the middle of the keyboard; the ends are stretched further than the band ever needs.
  if (Math.abs(near.midi - midi) > 14) return null
  const { buffer, tail, fade } = ring(ctx, near.buffer)
  const rate = 2 ** ((midi - near.midi) / 12)
  const src = ctx.createBufferSource()
  src.buffer = buffer
  src.playbackRate.value = rate
  src.loop = true
  src.loopStart = tail
  src.loopEnd = buffer.duration
  const tone = ctx.createBiquadFilter()
  tone.Q.value = 0.55
  tone.frequency.setValueAtTime(3400 + velocity * velocity * 10100, start)
  tone.frequency.exponentialRampToValueAtTime(1600 + velocity * 3200, start + 0.42)
  const gain = ctx.createGain()
  const pan = ctx.createStereoPanner()
  pan.pan.value = Math.max(-0.22, Math.min(0.22, (midi - 60) * 0.011))
  gain.gain.setValueAtTime(VOLUME[sound] * Math.max(0.01, velocity) ** 1.3, start)
  gain.gain.setTargetAtTime(0, start + tail / rate, 1 / (fade * rate))
  src.connect(tone).connect(gain).connect(pan).connect(dest)
  src.start(start)
  const end = start + tail / rate + 6 / (fade * rate)
  src.stop(end)
  return {
    src,
    gain,
    end,
    tuning: [src.detune],
    release: (delay) => letGo(ctx, gain, src, 0.075, start, delay),
    onEnded: (cb) => {
      src.onended = () => {
        for (const n of [src, tone, gain, pan]) n.disconnect()
        cb()
      }
    }
  }
}

/** The damper comes down: fades from wherever the note has got to. */
function letGo(ctx: BaseAudioContext, gain: GainNode, src: { stop(when?: number): void }, fall: number, start: number, delay = 0): void {
  // Never before the note has had a moment to speak, or a quick tap would be silent.
  const at = Math.max(ctx.currentTime + delay, start + 0.03)
  try {
    if (gain.gain.cancelAndHoldAtTime) gain.gain.cancelAndHoldAtTime(at)
    else {
      gain.gain.cancelScheduledValues(at)
      gain.gain.setValueAtTime(gain.gain.value, at)
    }
    gain.gain.setTargetAtTime(0, at, fall)
    src.stop(at + fall * 7)
  } catch {
    /* already ended */
  }
}

const FALL: Partial<Record<HandSound, number>> = { piano: 0.075, epiano: 0.06, organ: 0.012, pad: 0.28, strings: 0.12 }

export function playLiveNote(ctx: BaseAudioContext, dest: AudioNode, sound: HandSound, midi: number, velocity: number, start: number, bank: StudioBank, own: SignatureBank, drawbars: number[], concert: ConcertBank = []): LiveVoice {
  const v = Math.max(0.05, Math.min(1, velocity))
  if (sound === 'concert') {
    const grand = playConcert(ctx, concert, dest, midi, v, start, (gain, src, fall, delay) => letGo(ctx, gain, src, fall, start, delay))
    if (grand) return grand
    // Not here yet: the other piano stands in.
    sound = 'piano'
  }
  if (sound === 'piano' || sound === 'epiano') {
    const struck = playStruck(ctx, bank, dest, sound, midi, v, start)
    if (struck) return struck
  }
  const made = makeVoice(ctx, dest, sound, midi, v, start, bank, own)
  if (made) {
    const src = { stop: (when?: number) => made.sources.forEach((s) => s.stop(when)) }
    return {
      src,
      gain: made.gain,
      end: made.end,
      tuning: made.tuning,
      release: (delay) => letGo(ctx, made.gain, src, made.fall, start, delay),
      onEnded: (cb) => {
        made.sources[0].onended = () => {
          for (const n of [...made.sources, ...made.nodes]) n.disconnect()
          cb()
        }
      }
    }
  }
  // Four held notes of a pad are far more sound than four of a piano dying away.
  const soft = sound === 'pad' ? v * 0.7 : v
  const h = sound === 'organ'
    ? playOrganNote(ctx, dest, { midi, duration: LONG, velocity: v, drawbars }, start, bank)
    // An instrument that is not ready yet borrows the nearest one that is.
    : playKeysNote(ctx, dest, { midi, duration: LONG, velocity: soft, voice: sound === 'piano' || sound === 'epiano' || sound === 'strings' ? sound : holds(sound) ? 'pad' : 'epiano' }, start, bank)
  const src = { stop: (when?: number) => h.stop(when ?? ctx.currentTime) }
  return { src, gain: h.gain, end: h.end, tuning: h.tuning ?? [], release: (delay) => letGo(ctx, h.gain, src, FALL[sound] ?? 0.1, start, delay), onEnded: (cb) => h.onEnded(cb) }
}
