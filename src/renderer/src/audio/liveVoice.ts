/**
 * A key played by hand: unlike the band's notes, nobody knows how long it
 * will be held, so it sounds until it is let go.
 */
import { playConcert, type ConcertBank } from './concertGrand'
import { holds, isOwn, type HandSound } from '@shared/band/handKeys'
import { DRAWN } from '@shared/band/stops'
import { swellIn, fallOf, type Shape } from '@shared/band/synthPatches'
import { playOwn, type OwnBank } from './ownSound'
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
  /** The pedal part of the way: 1 leaves the note ringing, less lets the felt rest on it. Only for sounds that die away. */
  damp?(lift: number): void
  /** Where a sound that dies away comes out, for the strings around it. */
  out?: AudioNode
  /** Changes the organ's stops while it sounds. */
  pull?(stops: number): void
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

function playStruck(ctx: BaseAudioContext, bank: StudioBank, dest: AudioNode, sound: 'piano' | 'epiano', midi: number, velocity: number, start: number, long: (fall: number) => number): LiveVoice | null {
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
    release: (delay) => letGo(ctx, gain, src, long(0.075), start, delay),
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

/** How quickly a note goes with the felt just touching it: a time constant in seconds. */
export const halfFall = (lift: number, midi: number): number => 0.085 * 60 ** Math.max(0, Math.min(1, lift)) * (midi < 45 ? 1.5 : 1)

/** What the player has made of a sound, and where it slides from. */
export interface Shaped {
  shape?: Shape
  /** The note before it in the same layer. */
  from?: number | null
  own?: OwnBank
  /** The organ's ranks that are on. */
  stops?: number
}

/** A note as its layer shapes it: how it starts, how long it goes on, and a slide from the note before. */
export function playLiveNote(ctx: BaseAudioContext, dest: AudioNode, sound: HandSound, midi: number, velocity: number, start: number, bank: StudioBank, own: SignatureBank, drawbars: number[], concert: ConcertBank = [], more: Shaped = {}): LiveVoice {
  const { shape, from } = more
  const attack = shape?.attack ?? 0.5
  const long = (fall: number): number => fallOf(fall, shape?.release ?? 0.5)
  let v: LiveVoice
  if (Math.abs(attack - 0.5) < 0.01) v = dampedNote(ctx, dest, sound, midi, velocity, start, bank, own, drawbars, concert, long, more.own, more.stops)
  else {
    const swell = ctx.createGain()
    if (attack > 0.5) {
      swell.gain.setValueAtTime(0, start)
      swell.gain.linearRampToValueAtTime(1, start + swellIn(attack))
    } else {
      // More bite: louder as it is struck, back to itself at once.
      swell.gain.setValueAtTime(1 + (0.5 - attack) * 2.2, start)
      swell.gain.setTargetAtTime(1, start + 0.012, 0.045)
    }
    swell.connect(dest)
    v = dampedNote(ctx, swell, sound, midi, velocity, start, bank, own, drawbars, concert, long, more.own, more.stops)
    const ended = v.onEnded
    v = { ...v, out: swell, onEnded: (cb) => ended(() => { swell.disconnect(); cb() }) }
  }
  const glide = shape?.glide ?? 0
  if (glide > 0.01 && from !== null && from !== undefined && from !== midi && v.tuning.length) {
    const slide = ctx.createConstantSource()
    slide.offset.setValueAtTime((from - midi) * 100, start)
    slide.offset.setTargetAtTime(0, start, 0.32 * glide * glide)
    for (const p of v.tuning) slide.connect(p)
    slide.start(start)
    slide.stop(start + 0.32 * glide * glide * 9 + 0.05)
    slide.onended = () => slide.disconnect()
  }
  return v
}

/** For sounds that die away, the damper over the note. */
function dampedNote(ctx: BaseAudioContext, dest: AudioNode, sound: HandSound, midi: number, velocity: number, start: number, bank: StudioBank, own: SignatureBank, drawbars: number[], concert: ConcertBank, long: (fall: number) => number, mine?: OwnBank, stops?: number): LiveVoice {
  if (holds(sound)) return soundNote(ctx, dest, sound, midi, velocity, start, bank, own, drawbars, concert, long, mine, stops)
  const felt = ctx.createGain()
  felt.connect(dest)
  const v = soundNote(ctx, felt, sound, midi, velocity, start, bank, own, drawbars, concert, long, mine, stops)
  return {
    ...v,
    out: felt,
    damp: (lift) => {
      // The top strings of a grand have no dampers.
      if (sound === 'concert' && midi > 88) return
      const t = Math.max(ctx.currentTime, start + 0.03)
      if (felt.gain.cancelAndHoldAtTime) felt.gain.cancelAndHoldAtTime(t)
      else {
        felt.gain.cancelScheduledValues(t)
        felt.gain.setValueAtTime(felt.gain.value, t)
      }
      if (lift < 1) felt.gain.setTargetAtTime(0, t, halfFall(lift, midi))
    },
    onEnded: (cb) => v.onEnded(() => {
      felt.disconnect()
      cb()
    })
  }
}

function soundNote(ctx: BaseAudioContext, dest: AudioNode, sound: HandSound, midi: number, velocity: number, start: number, bank: StudioBank, own: SignatureBank, drawbars: number[], concert: ConcertBank, long: (fall: number) => number, mine?: OwnBank, stops?: number): LiveVoice {
  const v = Math.max(0.05, Math.min(1, velocity))
  if (isOwn(sound)) {
    const takes = mine?.get(sound)
    if (takes?.length) return playOwn(ctx, dest, takes, midi, v, start, (gain, src, fall, delay) => letGo(ctx, gain, src, long(fall), start, delay))
    // Its recording is not on this computer.
    sound = holds(sound) ? 'pad' : 'epiano'
  }
  if (sound === 'concert') {
    const grand = playConcert(ctx, concert, dest, midi, v, start, (gain, src, fall, delay) => letGo(ctx, gain, src, long(fall), start, delay))
    if (grand) return grand
    // Not here yet: the other piano stands in.
    sound = 'piano'
  }
  if (sound === 'piano' || sound === 'epiano') {
    const struck = playStruck(ctx, bank, dest, sound, midi, v, start, long)
    if (struck) return struck
  }
  const made = makeVoice(ctx, dest, sound, midi, v, start, bank, own, stops)
  if (made) {
    const src = { stop: (when?: number) => made.sources.forEach((s) => s.stop(when)) }
    return {
      src,
      gain: made.gain,
      end: made.end,
      tuning: made.tuning,
      pull: made.pull,
      release: (delay) => letGo(ctx, made.gain, src, long(made.fall), start, delay),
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
    ? playOrganNote(ctx, dest, { midi, duration: LONG, velocity: v, drawbars, stops: stops ?? DRAWN }, start, bank)
    // An instrument that is not ready yet borrows the nearest one that is.
    : playKeysNote(ctx, dest, { midi, duration: LONG, velocity: soft, voice: sound === 'piano' || sound === 'epiano' || sound === 'strings' ? sound : holds(sound) ? 'pad' : 'epiano' }, start, bank)
  const src = { stop: (when?: number) => h.stop(when ?? ctx.currentTime) }
  return { src, gain: h.gain, end: h.end, tuning: h.tuning ?? [], pull: 'pull' in h ? (h.pull as LiveVoice['pull']) : undefined, release: (delay) => letGo(ctx, h.gain, src, long(FALL[sound] ?? 0.1), start, delay), onEnded: (cb) => h.onEnded(cb) }
}
