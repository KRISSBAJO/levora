/**
 * A guitar played by hand: six strings that each sound one note at a time, an
 * amplifier with a speaker cabinet for the electric, and five pedals. The
 * strings are real recordings; everything after them is worked out here.
 */
import { OPEN, type GuitarId, type GuitarSetup, type PedalId } from '@shared/band/guitar'
import { TAKES, type Take } from './guitar/index'
import electric from './guitar/electric.ogg?url'
import nylon from './guitar/nylon.ogg?url'
import steel from './guitar/steel.flac?url'
import { Doze, Joint } from './doze'
import { hallImpulse } from './mixerGraph'

export type GuitarBank = Partial<Record<GuitarId, AudioBuffer>>
/** The raw electric has nothing above 12 kHz, and the steel's loops need its own rate. */
const FILES: Record<GuitarId, [string, number]> = { electric: [electric, 24000], nylon: [nylon, 48000], steel: [steel, 44100] }
export async function loadGuitar(id: GuitarId): Promise<AudioBuffer> {
  const [url, rate] = FILES[id]
  const file = await fetch(url)
  if (!file.ok) throw Error('Guitar recording is missing')
  const buffer = await new OfflineAudioContext(1, 1, rate).decodeAudioData(await file.arrayBuffer())
  const last = TAKES[id].at(-1)!
  if (buffer.duration < last[2] + last[4]) throw Error('Guitar recording is cut short')
  return buffer
}

/** The recording for a note: near in pitch, right in strength, and not the same one twice running. */
export function takeFor(id: GuitarId, midi: number, hard: boolean, turn: number): Take {
  const all = TAKES[id]
  const cost = (t: Take): number => Math.abs(t[0] - midi) + (t[1] === (hard ? 1 : 0) || id !== 'electric' ? 0 : 1.6)
  const least = Math.min(...all.map(cost))
  const equal = all.filter((t) => cost(t) - least < 0.01 && t[0] === all.find((x) => cost(x) - least < 0.01)![0])
  return equal[turn % equal.length]
}

export interface GuitarNote {
  string: number
  midi: number
  /** 0–1. */
  velocity: number
  /** Seconds from now. */
  delay?: number
  /** 0 rings, 1 is palm-muted, 2 is only a scratch. */
  mute?: 0 | 1 | 2
}
interface Sounding { src: AudioBufferSourceNode; gain: GainNode; tone: BiquadFilterNode; root: number; cents: number; midi: number; from: number; bend: number }

const LEVEL: Record<GuitarId, number> = { electric: 1.15, steel: 1.5, nylon: 1.7 }
/** A valve's curve: it leans to one side, so it warms before it bites. */
const valve = (push: number): Float32Array<ArrayBuffer> => Float32Array.from({ length: 2049 }, (_, i) => {
  const x = i / 1024 - 1
  return (Math.tanh(x * push + 0.12) - Math.tanh(0.12)) / Math.tanh(push)
})

export class GuitarRig {
  private strings: (Sounding | null)[] = [null, null, null, null, null, null]
  private turn = 0
  private closed = false
  private nodes: AudioNode[] = []
  private running: AudioScheduledSourceNode[] = []
  private input: GainNode
  private pick: BiquadFilterNode
  private driveDry: GainNode
  private driveIn: GainNode
  private driveOut: GainNode
  private driveTone: BiquadFilterNode
  private ampIn: GainNode
  private ampWet: GainNode
  private ampDry: GainNode
  private treble: BiquadFilterNode
  private bass: BiquadFilterNode
  private tremDepth: GainNode
  private tremBase: GainNode
  private chorusWet: GainNode
  private chorusDepth: GainNode[] = []
  private echoIn: GainNode
  private echoTime: DelayNode[] = []
  private echoBack: GainNode
  private roomIn: GainNode
  private room: ConvolverNode
  private ownRoom: Joint
  private doze: Doze
  private out: GainNode

  constructor(private ctx: BaseAudioContext, dest: AudioNode, private bank: GuitarBank, private setup: GuitarSetup, level: number, echo: number, private shared = false) {
    const keep = <T extends AudioNode>(n: T): T => { this.nodes.push(n); return n }
    const gain = (v = 1): GainNode => { const g = keep(ctx.createGain()); g.gain.value = v; return g }
    const eq = (type: BiquadFilterType, frequency: number, q = 0.7, db = 0): BiquadFilterNode => {
      const f = keep(ctx.createBiquadFilter())
      f.type = type; f.frequency.value = frequency; f.Q.value = q; f.gain.value = db
      return f
    }
    const shape = (push: number): WaveShaperNode => { const w = keep(ctx.createWaveShaper()); w.curve = valve(push); w.oversample = '4x'; return w }
    const turnings = (hz: number): OscillatorNode => { const o = keep(ctx.createOscillator()); o.frequency.value = hz; o.start(); this.running.push(o); return o }

    this.input = gain()
    this.pick = eq('peaking', 700, 0.8)
    this.input.connect(this.pick)

    // The drive pedal, beside the clean signal.
    this.driveDry = gain()
    this.driveIn = gain(0)
    this.driveOut = gain(0)
    this.driveTone = eq('lowpass', 3200)
    const mids = gain()
    this.pick.connect(this.driveDry).connect(mids)
    this.pick.connect(this.driveIn).connect(eq('highpass', 160, 0.6)).connect(shape(5)).connect(this.driveTone).connect(this.driveOut).connect(mids)

    // The amplifier, for the electric only: valves, tone and a speaker in a box.
    this.ampIn = gain()
    this.ampWet = gain()
    this.ampDry = gain(0)
    const joined = gain()
    this.bass = eq('lowshelf', 180)
    this.treble = eq('highshelf', 2600)
    mids.connect(this.ampIn).connect(shape(2.4)).connect(eq('highpass', 85)).connect(eq('peaking', 420, 0.8, -3)).connect(eq('peaking', 2700, 1.1, 5)).connect(eq('lowpass', 5200, 0.9)).connect(eq('lowpass', 6200, 0.6)).connect(this.ampWet).connect(joined)
    mids.connect(eq('highpass', 62)).connect(eq('peaking', 230, 0.9, -1.5)).connect(this.ampDry).connect(joined)
    const shaped = joined.connect(this.bass).connect(this.treble)

    this.tremBase = gain()
    this.tremDepth = gain(0)
    turnings(5.2).connect(this.tremDepth).connect(this.tremBase.gain)
    shaped.connect(this.tremBase)

    const wide = keep(ctx.createChannelMerger(2))
    const sum = gain()
    this.tremBase.connect(sum)
    this.chorusWet = gain(0)
    ;[0.011, 0.0165].forEach((time, side) => {
      const d = keep(ctx.createDelay(0.05))
      d.delayTime.value = time
      const depth = gain(0)
      this.chorusDepth.push(depth)
      turnings(side ? 0.83 : 0.61).connect(depth).connect(d.delayTime)
      this.tremBase.connect(d).connect(wide, 0, side)
    })
    wide.connect(this.chorusWet).connect(sum)

    this.out = gain(level)
    sum.connect(this.out)
    // Echoes go from one side to the other, darker each time.
    this.echoIn = gain(0)
    this.echoBack = gain(0.3)
    const left = keep(ctx.createDelay(2)), right = keep(ctx.createDelay(2))
    this.echoTime = [left, right]
    const sides = keep(ctx.createChannelMerger(2)), dark = eq('lowpass', 2900, 0.5)
    sum.connect(this.echoIn).connect(left).connect(sides, 0, 0)
    left.connect(right).connect(sides, 0, 1)
    right.connect(dark).connect(this.echoBack).connect(left)
    const echoes = gain(0.8)
    sides.connect(echoes).connect(this.out)
    this.roomIn = gain(0)
    this.room = keep(ctx.createConvolver())
    this.ownRoom = new Joint(this.room, this.out)
    sum.connect(this.roomIn)
    echoes.connect(this.roomIn)
    this.roomIn.connect(eq('highpass', 190)).connect(this.room)
    this.doze = new Doze(this.out, dest, () => (this.strings.some((s) => s) ? null : this.setup.pedals.echo.on ? 12 : 4))
    this.setEcho(echo)
    this.apply(setup, 0)
  }

  /** The pedals and knobs. Everything glides, so nothing clicks while notes ring. */
  apply(setup: GuitarSetup, glide = 0.02): void {
    this.setup = setup
    const t = this.ctx.currentTime
    const go = (p: AudioParam, v: number): void => { if (glide) { p.cancelScheduledValues(t); p.setTargetAtTime(v, t, glide) } else p.value = v }
    const on = (id: PedalId): number => (setup.pedals[id].on ? setup.pedals[id].amount : 0)
    const el = setup.guitar === 'electric'
    const { drive } = setup.pedals
    go(this.driveDry.gain, drive.on ? 0.12 : 1)
    go(this.driveIn.gain, drive.on ? 1.2 + drive.amount ** 2 * 26 : 0)
    // More drive is thicker, not louder.
    go(this.driveOut.gain, drive.on ? 0.42 - drive.amount * 0.16 : 0)
    go(this.driveTone.frequency, 2400 + setup.tone * 3200)
    const push = 0.5 + setup.gain ** 1.6 * 9
    go(this.ampIn.gain, push)
    go(this.ampWet.gain, el ? 0.4 / push ** 0.8 : 0)
    go(this.ampDry.gain, el ? 0 : 1)
    go(this.bass.gain, el ? 1.5 - setup.tone * 3 : 1 - setup.tone * 4)
    go(this.treble.gain, (setup.tone - 0.5) * (el ? 15 : 13))
    // By the neck a string sounds round; by the bridge, thin and sharp.
    go(this.pick.gain, el ? [5, 0.5, -3.5][setup.pickup] : 0)
    go(this.pick.frequency, el ? [480, 700, 620][setup.pickup] : 700)
    const trem = on('tremolo') * 0.48
    go(this.tremDepth.gain, trem)
    go(this.tremBase.gain, 1 - trem)
    go(this.chorusWet.gain, on('chorus') ? 0.35 + on('chorus') * 0.5 : 0)
    this.chorusDepth.forEach((d) => go(d.gain, 0.0006 + on('chorus') * 0.0021))
    go(this.echoIn.gain, on('echo') * 0.75)
    go(this.echoBack.gain, 0.16 + on('echo') * 0.42)
    this.hall(on('reverb'), go)
  }
  /** Its own hall, or none while it shares the band's. */
  private hall(amount: number, go: (p: AudioParam, v: number) => void): void {
    const own = !this.shared && amount > 0
    if (own && !this.room.buffer) this.room.buffer = hallImpulse(this.ctx)
    this.ownRoom.set(own)
    go(this.roomIn.gain, own ? amount ** 1.4 * 0.8 : 0)
  }
  share(on: boolean): void { this.shared = on }
  setLevel(level: number): void { this.out.gain.setTargetAtTime(level, this.ctx.currentTime, 0.02) }
  setEcho(seconds: number): void { this.echoTime.forEach((d) => d.delayTime.setTargetAtTime(Math.min(1.9, seconds), this.ctx.currentTime, 0.05)) }

  /** Plucks a string. Whatever it was sounding stops, as on a guitar. */
  pluck(n: GuitarNote): boolean {
    const id = this.setup.guitar
    const buffer = this.bank[id]
    if (this.closed || !buffer || !(n.string in this.strings)) return false
    this.doze.stir()
    const { ctx } = this
    const at = ctx.currentTime + Math.max(0, n.delay ?? 0)
    const v = Math.max(0.05, Math.min(1, n.velocity))
    const mute = n.mute ?? 0
    const [root, , start, loopFrom, loopTo, fade, cents] = takeFor(id, mute === 2 ? 52 + n.string * 4 : n.midi, v > 0.62, this.turn++)
    const midi = mute === 2 ? root : n.midi
    // No two plucks of a string are quite the same.
    const off = -cents + (Math.random() - 0.5) * 3
    const rate = 2 ** ((midi - root + off / 100) / 12)
    const src = ctx.createBufferSource()
    src.buffer = buffer
    src.playbackRate.value = rate
    src.loop = true
    src.loopStart = start + loopFrom
    src.loopEnd = start + loopTo
    const tone = ctx.createBiquadFilter()
    tone.type = mute === 2 ? 'bandpass' : 'lowpass'
    tone.Q.value = mute === 2 ? 0.8 : 0.4
    tone.frequency.value = mute === 2 ? 1500 + n.string * 260 : mute ? 620 + v * 900 : (id === 'electric' ? 2600 : 1900) + v * v * 13000
    const gain = ctx.createGain()
    const peak = LEVEL[id] * v ** 1.5 * (mute === 2 ? 0.75 : mute ? 1.05 : 1)
    if (this.setup.swell && !mute) {
      gain.gain.setValueAtTime(0, at)
      gain.gain.linearRampToValueAtTime(peak * 1.25, at + 0.55)
    } else gain.gain.setValueAtTime(peak, at)
    const loops = at + loopFrom / rate
    let end = loops + 6 / (fade * rate)
    if (mute) {
      const fall = mute === 2 ? 0.016 : 0.075
      gain.gain.setTargetAtTime(0, at + (mute === 2 ? 0.004 : 0.03), fall)
      end = at + fall * 8
    } else gain.gain.setTargetAtTime(0, Math.max(loops, at + 0.56), 1 / (fade * rate))
    src.connect(tone).connect(gain)
    let last: AudioNode = gain
    // An acoustic is close enough to hear its strings side by side.
    if (id !== 'electric' && ctx.createStereoPanner) {
      const pan = ctx.createStereoPanner()
      pan.pan.value = (n.string - 2.5) * 0.09
      last = gain.connect(pan)
    }
    last.connect(this.input)
    src.start(at, start)
    src.stop(end)
    this.stop(n.string, at - ctx.currentTime, 0.006)
    const me: Sounding = { src, gain, tone, root, cents: off, midi, from: at, bend: 0 }
    src.onended = () => {
      src.disconnect(); tone.disconnect(); gain.disconnect(); last.disconnect()
      if (this.strings[n.string] === me) this.strings[n.string] = null
    }
    this.strings[n.string] = me
    return true
  }
  /** Lets a string go quiet, as when a finger leaves it. */
  stop(string: number, delay = 0, fall = 0.045): void {
    const s = this.strings[string]
    if (!s) return
    this.strings[string] = null
    const at = Math.max(this.ctx.currentTime + delay, s.from + 0.002)
    const g = s.gain.gain as AudioParam & { cancelAndHoldAtTime?(t: number): AudioParam }
    if (g.cancelAndHoldAtTime) g.cancelAndHoldAtTime(at)
    else g.cancelScheduledValues(at)
    g.setTargetAtTime(0, at, fall)
    try { s.src.stop(at + fall * 8) } catch { /* already ended */ }
  }
  private retune(s: Sounding, glide: number): void {
    s.src.playbackRate.setTargetAtTime(2 ** ((s.midi + s.bend - s.root + s.cents / 100) / 12), this.ctx.currentTime, glide)
  }
  /** A finger slides to another fret without a new pluck. */
  slide(string: number, midi: number): void {
    const s = this.strings[string]
    if (s) { s.midi = midi; s.bend = 0; this.retune(s, 0.014) }
  }
  /** Semitones up, by pushing a string across the neck. */
  bend(string: number, semitones: number): void {
    const s = this.strings[string]
    if (s) { s.bend = semitones; this.retune(s, 0.012) }
  }
  hush(fall = 0.05): void { for (const i of OPEN.keys()) this.stop(i, 0, fall) }
  /** Ends every note, echo and reverb, over `fade` seconds or at once. */
  close(fade = 0): void {
    if (this.closed) return
    this.closed = true
    const end = (): void => {
      this.doze.end()
      for (const s of [...this.strings.filter((x) => x !== null).map((s) => s.src), ...this.running]) { try { s.stop() } catch { /* already ended */ } }
      for (const n of this.nodes) n.disconnect()
    }
    if (fade <= 0) return end()
    this.out.gain.cancelScheduledValues(this.ctx.currentTime)
    this.out.gain.setTargetAtTime(0, this.ctx.currentTime, fade / 4)
    setTimeout(end, fade * 1000 + 60)
  }
}
