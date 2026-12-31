/**
 * A saxophone, or a trumpet, played by hand: one breath, one note at a time, and up to two
 * more players beside it. The notes are real recordings, held for as long as
 * there is breath; how hard it blows, its vibrato and its growl are live.
 */
import { isTrumpet, saxOf, type EffectId, type SaxSetup, type WindId } from '@shared/band/sax'
import { TAKES as SAX_TAKES, type SaxTake } from './sax/index'
import { SHORTS, TAKES as TRUMPET_TAKES } from './trumpet/index'
import alto from './sax/alto.ogg?url'
import tenor from './sax/tenor.ogg?url'
import soprano from './sax/soprano.ogg?url'
import open from './trumpet/open.ogg?url'
import straight from './trumpet/straight.ogg?url'
import harmon from './trumpet/harmon.ogg?url'
import { Doze, Joint } from './doze'
import { hallImpulse } from './mixerGraph'

export type SaxBank = Partial<Record<WindId, AudioBuffer>>
const FILES: Record<WindId, string> = { alto, tenor, soprano, open, straight, harmon }
const TAKES: Record<WindId, SaxTake[]> = { ...SAX_TAKES, ...TRUMPET_TAKES }
export async function loadSax(id: WindId): Promise<AudioBuffer> {
  const file = await fetch(FILES[id])
  if (!file.ok) throw Error('Recording is missing')
  const buffer = await new OfflineAudioContext(1, 1, 48000).decodeAudioData(await file.arrayBuffer())
  const last = TAKES[id].at(-1)!
  if (buffer.duration < last[2] + last[4]) throw Error('Recording is cut short')
  return buffer
}
/** The recording for a note: near in pitch, right in strength, and a neighbour's when the same note comes again. */
export function saxTake(id: WindId, midi: number, hard: boolean, but?: SaxTake): SaxTake {
  const cost = (t: SaxTake): number => Math.abs(t[0] - midi) + (t[1] === (hard ? 1 : 0) ? 0 : 3.4) + (t === but ? 1.5 : 0)
  return TAKES[id].reduce((a, b) => (cost(b) < cost(a) ? b : a))
}

export interface SaxNote {
  midi: number
  /** The other players' notes, if any. */
  under?: number[]
  /** 0–1: how hard it is blown. */
  velocity: number
  /** Seconds from now. */
  delay?: number
  slur?: boolean
  /** How long it lasts; without it, until it is ended. */
  seconds?: number
  how?: 'scoop' | 'fall' | 'grace' | 'shake'
}
interface Voice { src: AudioBufferSourceNode; gain: GainNode; wave: GainNode; take: SaxTake; midi: number; from: number; peak: number }

const LEVEL: Record<WindId, number> = { alto: 1.35, tenor: 1.5, soprano: 1.15, open: 1.5, straight: 1.4, harmon: 1.4 }
/** Above this much breath the strong recordings speak. */
const EDGE = 0.66
const PLACE = [0, -0.34, 0.34]
/** A trumpet's note this short is a real short one, whole. */
const QUICK = 0.34
const LATE = [0, 0.011, 0.019]
const CENTS = [0, -5, 6]

export class SaxRig {
  private players: (Voice | null)[] = [null, null, null]
  private force = 0.6
  private pushed = 0
  private closed = false
  private nodes: AudioNode[] = []
  private running: AudioScheduledSourceNode[] = []
  private seats: AudioNode[] = []
  private air: GainNode
  private bright: BiquadFilterNode
  private warm: BiquadFilterNode
  private edge: BiquadFilterNode
  private rough: GainNode
  private roughBase: GainNode
  private cup: BiquadFilterNode
  private cupTop: BiquadFilterNode
  private burnIn: GainNode
  private burn: GainNode
  private wobble: GainNode
  private echoIn: GainNode
  private echoBack: GainNode
  private echoTime: DelayNode[]
  private roomIn: GainNode
  private room: ConvolverNode
  private ownRoom: Joint
  private doze: Doze
  private wind: GainNode
  private hiss: AudioBuffer
  private out: GainNode

  constructor(private ctx: BaseAudioContext, dest: AudioNode, private bank: SaxBank, private setup: SaxSetup, level: number, echo: number, private shared = false) {
    const keep = <T extends AudioNode>(n: T): T => { this.nodes.push(n); return n }
    const gain = (v = 1): GainNode => { const g = keep(ctx.createGain()); g.gain.value = v; return g }
    const eq = (type: BiquadFilterType, frequency: number, q = 0.7, db = 0): BiquadFilterNode => {
      const f = keep(ctx.createBiquadFilter())
      f.type = type; f.frequency.value = frequency; f.Q.value = q; f.gain.value = db
      return f
    }
    const turnings = (hz: number): OscillatorNode => { const o = keep(ctx.createOscillator()); o.frequency.value = hz; o.start(); this.running.push(o); return o }

    // Breath: louder is also brighter.
    this.air = gain()
    this.bright = eq('lowpass', 9000, 0.5)
    this.warm = eq('lowshelf', 300)
    this.edge = eq('highshelf', 2600)
    for (const where of PLACE) {
      if (ctx.createStereoPanner) { const p = keep(ctx.createStereoPanner()); p.pan.value = where; p.connect(this.air); this.seats.push(p) } else this.seats.push(this.air)
    }
    // Growl: the player's own voice humming into the horn.
    this.roughBase = gain()
    this.rough = gain(0)
    turnings(74).connect(this.rough)
    turnings(29).connect(this.rough)
    this.rough.connect(this.roughBase.gain)
    this.burnIn = gain(0)
    this.burn = gain(0)
    const curve = keep(ctx.createWaveShaper())
    curve.curve = Float32Array.from({ length: 1025 }, (_, i) => Math.tanh((i / 512 - 1) * 4 + 0.25) - Math.tanh(0.25))
    curve.oversample = '4x'
    const sum = gain()
    // The cup over the bell: shut, only a hum of the middle comes past it.
    this.cup = eq('peaking', 700, 1.6)
    this.cupTop = eq('lowpass', 20000, 0.9)
    const toned = this.air.connect(this.bright).connect(this.warm).connect(this.edge).connect(this.cup).connect(this.cupTop)
    toned.connect(this.roughBase).connect(sum)
    this.roughBase.connect(this.burnIn).connect(curve).connect(eq('bandpass', 1500, 0.5)).connect(this.burn).connect(sum)
    // Vibrato, a little uneven, as a jaw is.
    this.wobble = gain()
    const uneven = gain(0.35)
    turnings(0.37).connect(uneven)
    const jaw = turnings(5.1)
    uneven.connect(jaw.frequency)
    jaw.connect(this.wobble)

    this.hiss = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate)
    const h = this.hiss.getChannelData(0)
    for (let i = 0; i < h.length; i++) h[i] = Math.random() * 2 - 1
    const noise = keep(ctx.createBufferSource())
    noise.buffer = this.hiss; noise.loop = true; noise.start(); this.running.push(noise)
    this.wind = gain(0)
    noise.connect(eq('bandpass', 3100, 0.7)).connect(this.wind).connect(sum)

    this.out = gain(level)
    sum.connect(this.out)
    this.echoIn = gain(0)
    this.echoBack = gain(0.3)
    const left = keep(ctx.createDelay(2)), right = keep(ctx.createDelay(2))
    this.echoTime = [left, right]
    const sides = keep(ctx.createChannelMerger(2)), echoes = gain(0.75)
    sum.connect(this.echoIn).connect(left).connect(sides, 0, 0)
    left.connect(right).connect(sides, 0, 1)
    right.connect(eq('lowpass', 2700, 0.5)).connect(this.echoBack).connect(left)
    sides.connect(echoes).connect(this.out)
    this.roomIn = gain(0)
    this.room = keep(ctx.createConvolver())
    this.ownRoom = new Joint(this.room, this.out)
    sum.connect(this.roomIn)
    echoes.connect(this.roomIn)
    this.roomIn.connect(eq('highpass', 220)).connect(this.room)
    this.doze = new Doze(this.out, dest, () => (this.players.some((s) => s) ? null : this.setup.effects.echo.on ? 12 : 4))
    this.setEcho(echo)
    this.apply(setup, 0)
    this.blow(this.force, 0)
  }

  private go(p: AudioParam, v: number, glide: number, at = this.ctx.currentTime): void {
    if (!glide) { p.value = v; return }
    p.cancelScheduledValues(at)
    p.setTargetAtTime(v, at, glide)
  }
  apply(setup: SaxSetup, glide = 0.02): void {
    if (setup.sax !== this.setup.sax) this.hush()
    this.setup = setup
    const on = (id: EffectId): number => (setup.effects[id].on ? setup.effects[id].amount : 0)
    const reed = !isTrumpet(setup.sax)
    this.go(this.warm.gain, (reed ? 3.5 : 2.5) - setup.tone * 6, glide)
    this.go(this.edge.gain, (setup.tone - 0.5) * 13, glide)
    const g = on('growl')
    this.go(this.rough.gain, g * 0.42, glide)
    this.go(this.roughBase.gain, 1 - g * 0.3, glide)
    this.go(this.burnIn.gain, g ? 2 + g * 9 : 0, glide)
    this.go(this.burn.gain, g * 0.3, glide)
    this.go(this.echoIn.gain, on('echo') * 0.7, glide)
    this.go(this.echoBack.gain, 0.14 + on('echo') * 0.42, glide)
    // Its own hall, or none while it shares the band's.
    const own = !this.shared && on('reverb') > 0
    if (own && !this.room.buffer) this.room.buffer = hallImpulse(this.ctx)
    this.ownRoom.set(own)
    this.go(this.roomIn.gain, own ? on('reverb') ** 1.4 * 0.8 : 0, glide)
    if (!on('wah')) { this.go(this.cup.gain, 0, glide); this.go(this.cupTop.frequency, 20000, glide) }
    this.wave()
    for (let i = setup.players; i < 3; i++) this.end(i)
  }
  /** In cents, with what the player adds on top. */
  private get waving(): number { const v = this.setup.effects.vibrato; return Math.min(60, (v.on ? 5 + v.amount * 34 : 0) + this.pushed * 40) }
  private wave(): void { for (const p of this.players) if (p) this.go(p.wave.gain, this.waving, 0.08) }
  /** Extra vibrato from a wheel, 0–1. */
  vibrato(v: number): void { this.pushed = v; this.wave() }
  share(on: boolean): void { this.shared = on }
  setLevel(level: number): void { this.out.gain.setTargetAtTime(level, this.ctx.currentTime, 0.02) }
  setEcho(seconds: number): void { this.echoTime.forEach((d) => d.delayTime.setTargetAtTime(Math.min(1.9, seconds), this.ctx.currentTime, 0.05)) }

  /** How hard it is blown, 0–1, at any moment of the note. */
  blow(v: number, glide = 0.035, at = this.ctx.currentTime): void {
    const was = this.force > EDGE
    this.force = Math.max(0.04, Math.min(1, v))
    this.go(this.air.gain, 0.1 + this.force ** 1.55 * 0.98, glide, at)
    this.go(this.bright.frequency, 1300 + this.force ** 2 * 13500, glide, at)
    // The reed changes its voice when pushed, so the other recording takes over under the same breath.
    const hard = this.force > EDGE + (was ? -0.05 : 0.05)
    this.players.forEach((p, i) => { if (p && at <= this.ctx.currentTime && p.from < at && hard !== (p.take[1] === 1) && hard !== was) this.sound(i, p.midi, at, hard, 0.14) })
  }

  /** Blows a note. The one before ends as it begins: tongued apart, or slurred into it. */
  play(n: SaxNote): boolean {
    if (this.closed || !this.bank[this.setup.sax]) return false
    this.doze.stir()
    const at = this.ctx.currentTime + Math.max(0, n.delay ?? 0)
    this.blow(n.velocity, n.slur ? 0.03 : 0.012, at)
    const all = [n.midi, ...(n.under ?? [])].slice(0, this.setup.players)
    for (let i = 0; i < 3; i++) {
      if (all[i] === undefined) { this.end(i, at); continue }
      const joined = !!n.slur && !!this.players[i]
      const from = at + (joined ? LATE[i] / 2 : LATE[i])
      const quick = !joined && !!n.seconds && n.seconds < QUICK && !n.how
      this.sound(i, all[i], from, n.velocity > EDGE, joined ? 0.028 : 0, n.how, quick)
      if (n.seconds) this.lasts(i, from + Math.max(0.05, n.seconds), n.how === 'fall')
    }
    this.wah(at, n.seconds)
    this.go(this.wind.gain, 0.0035 + (1 - this.force) * 0.0055, 0.03, at)
    if (n.seconds) {
      this.wind.gain.setTargetAtTime(0, at + n.seconds, 0.03)
      // A long note is never flat: it opens, then comes away.
      if (n.seconds > 1) {
        const loud = (v: number): number => 0.1 + Math.min(1, v) ** 1.55 * 0.98
        this.air.gain.setTargetAtTime(loud(this.force * 1.24), at + 0.2, n.seconds * 0.22)
        this.air.gain.setTargetAtTime(loud(this.force * 0.72), at + n.seconds * 0.72, n.seconds * 0.14)
      }
    }
    this.pad(at)
    return true
  }
  /** The hand opens the cup as the note speaks, and closes it as it leaves. */
  private wah(at: number, seconds?: number): void {
    const { on, amount } = this.setup.effects.wah
    if (!on) return
    const top = this.cupTop.frequency, hum = this.cup.frequency, lift = this.cup.gain
    for (const p of [top, hum, lift]) p.cancelScheduledValues(at)
    const shut = 1500 - amount * 950
    top.setTargetAtTime(shut, at, 0.006); hum.setTargetAtTime(480, at, 0.006); lift.setTargetAtTime(4 + amount * 7, at, 0.006)
    const opens = at + 0.05
    top.setTargetAtTime(9000, opens, 0.075); hum.setTargetAtTime(1500, opens, 0.075); lift.setTargetAtTime(3 + amount * 3, opens, 0.12)
    if (seconds && seconds > 0.3) { top.setTargetAtTime(shut, at + seconds * 0.72, 0.09); hum.setTargetAtTime(480, at + seconds * 0.72, 0.09) }
  }
  /** Sets where a note ends. One slurred on from it takes over before it is gone. */
  private lasts(i: number, until: number, fall: boolean): void {
    const p = this.players[i]
    if (!p) return
    p.gain.gain.setTargetAtTime(0, until, fall ? 0.11 : 0.03)
    if (fall) p.src.detune.setTargetAtTime(-900, until, 0.2)
    try { p.src.stop(until + (fall ? 1 : 0.27)) } catch { /* already ended */ }
  }
  /** The soft knock of the pads closing. */
  private pad(at: number): void {
    const { ctx } = this
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain()
    s.buffer = this.hiss
    f.type = 'bandpass'; f.frequency.value = 420 + Math.random() * 260; f.Q.value = 1.4
    g.gain.setValueAtTime(0.03, at)
    g.gain.setTargetAtTime(0, at + 0.002, 0.007)
    s.connect(f).connect(g).connect(this.out)
    s.start(at, Math.random() * 0.8, 0.07)
    s.onended = () => { s.disconnect(); f.disconnect(); g.disconnect() }
  }
  private sound(i: number, midi: number, at: number, hard: boolean, join: number, how?: SaxNote['how'], quick = false): void {
    const { ctx } = this
    const id = this.setup.sax
    const was = this.players[i]
    const { lo, hi } = saxOf(id)
    if (midi < lo - 5 || midi > hi + 7) return this.end(i, at)
    const take = saxTake(id, midi, hard, was?.take)
    const whole = quick && id === 'open' ? this.short(midi, hard) : null
    const [root, start] = whole ? [whole[0], whole[2]] : [take[0], take[2]]
    const [, , , loopFrom, loopTo] = take
    const src = ctx.createBufferSource()
    src.buffer = this.bank[id]!
    if (!whole) {
      src.loop = true
      src.loopStart = start + loopFrom
      src.loopEnd = start + loopTo
    }
    const rate = 2 ** ((midi - root) / 12)
    src.playbackRate.setValueAtTime(rate, at)
    const off = CENTS[i] + (Math.random() - 0.5) * 4
    src.detune.setValueAtTime(off, at)
    if (join && was && was.midi !== midi) {
      // Between two fingerings the pitch leans for a moment.
      src.detune.setValueAtTime(off + Math.max(-120, Math.min(120, (was.midi - midi) * 40)), at)
      src.detune.setTargetAtTime(off, at, 0.011)
    } else if (how === 'scoop') {
      src.detune.setValueAtTime(off - 170, at)
      src.detune.setTargetAtTime(off, at + 0.03, 0.055)
    } else if (how === 'grace') {
      src.detune.setValueAtTime(off - 200, at)
      src.detune.setTargetAtTime(off, at + 0.055, 0.007)
    }
    if (how === 'shake') {
      // Up to the next note the lips can find, and back, faster and wider as it goes.
      const from = at + 0.32
      for (let k = 0; k < 40; k++) src.detune.setTargetAtTime(off + (k % 2 ? 0 : 130 + Math.min(70, k * 8)), from + k * 0.076, 0.013)
    }
    const wave = ctx.createGain()
    // A singer's vibrato arrives after the note does.
    wave.gain.setValueAtTime(0, at)
    wave.gain.setTargetAtTime(this.waving, at + (join === 0.14 ? 0 : 0.24), join === 0.14 ? 0.03 : 0.17)
    this.wobble.connect(wave).connect(src.detune)
    const gain = ctx.createGain()
    const peak = LEVEL[id] * (i ? 0.62 : 1) / Math.sqrt(1 + (this.setup.players - 1) * 0.42)
    if (join) {
      gain.gain.setValueAtTime(0, at)
      gain.gain.linearRampToValueAtTime(peak, at + join)
    } else gain.gain.setValueAtTime(peak, at)
    src.connect(gain).connect(this.seats[i])
    // A slurred note has no tongue: it begins where the recording already sings.
    if (whole) src.start(at, start, whole[3])
    else src.start(at, start + (join ? Math.min(loopFrom, 0.24) : 0))
    this.end(i, at, join ? join * 0.42 : 0.012)
    const me: Voice = { src, gain, wave, take, midi, from: at, peak }
    src.onended = () => { src.disconnect(); gain.disconnect(); wave.disconnect(); if (this.players[i] === me) this.players[i] = null }
    this.players[i] = me
  }
  private lastShort: (typeof SHORTS)[number] | null = null
  /** The nearest real short note, never the same one twice running. */
  private short(midi: number, hard: boolean): (typeof SHORTS)[number] {
    const cost = (t: (typeof SHORTS)[number]): number => Math.abs(t[0] - midi) + (t[1] === (hard ? 1 : 0) ? 0 : 3.4) + (t === this.lastShort ? 1.5 : 0)
    return (this.lastShort = SHORTS.reduce((a, b) => (cost(b) < cost(a) ? b : a)))
  }
  private end(i: number, at = this.ctx.currentTime, fall = 0.028): void {
    const p = this.players[i]
    if (!p) return
    this.players[i] = null
    const when = Math.max(at, p.from + 0.002, this.ctx.currentTime)
    const g = p.gain.gain as AudioParam & { cancelAndHoldAtTime?(t: number): AudioParam }
    if (g.cancelAndHoldAtTime) g.cancelAndHoldAtTime(when)
    else g.cancelScheduledValues(when)
    g.setTargetAtTime(0, when, fall)
    try { p.src.stop(when + fall * 9) } catch { /* already ended */ }
  }
  /** The breath ends. `fall` lets the pitch drop away with it. */
  rest(delay = 0, fall = false): void {
    const at = this.ctx.currentTime + Math.max(0, delay)
    this.players.forEach((p, i) => {
      if (p && fall) {
        p.src.detune.cancelScheduledValues(at)
        p.src.detune.setTargetAtTime(-900, at, 0.2)
        this.end(i, at, 0.11)
      } else this.end(i, at)
    })
    this.go(this.wind.gain, 0, 0.03, at)
  }
  /** Semitones, by the lip or a wheel. */
  bend(semitones: number): void {
    const t = this.ctx.currentTime
    for (const p of this.players) if (p) { p.src.detune.cancelScheduledValues(t); p.src.detune.setTargetAtTime(semitones * 100, t, 0.015) }
  }
  hush(fall = 0.03): void { for (let i = 0; i < 3; i++) this.end(i, undefined, fall); this.go(this.wind.gain, 0, 0.02) }
  /** Ends every note, echo and reverb, over `fade` seconds or at once. */
  close(fade = 0): void {
    if (this.closed) return
    this.closed = true
    const end = (): void => {
      this.doze.end()
      for (const s of [...this.players.filter((p) => p !== null).map((p) => p.src), ...this.running]) { try { s.stop() } catch { /* already ended */ } }
      for (const n of this.nodes) n.disconnect()
    }
    if (fade <= 0) return end()
    this.out.gain.cancelScheduledValues(this.ctx.currentTime)
    this.out.gain.setTargetAtTime(0, this.ctx.currentTime, fade / 4)
    setTimeout(end, fade * 1000 + 60)
  }
}
