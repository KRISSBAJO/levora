/**
 * Everything between a key played by hand and the mixer: for each layer a
 * fader, warmth, movement and width; the reverb and echo they share; the big
 * knob's tone; the organ's rotary speaker; and the two wheels that bend and
 * shake every note at once.
 */
import type { HandLayer } from '@shared/band/handPanel'
import { moveAt, type MoveId } from '@shared/band/handPlay'
import { reverbImpulse } from './mixerGraph'
import { RotarySpeaker } from './organVoice'
import { isSynth, madeShape, type Shape, type SynthId } from '@shared/band/synthPatches'
import { SynthLayer, synthReady, type SynthNote } from './synthVoice'
import { StringRing, stringsReady } from './concertTouch'

export interface LayerSetup {
  level: number
  space: number
  echo: number
  width: number
  warmth: number
  move: MoveId
  /** The dials that shape the sound itself. */
  shape?: Shape
  /** How bright, 0–1, for sounds that do not see to it themselves. */
  bright?: number
  /** The organ's ranks that are on. */
  stops?: number
}
export const PLAIN_LAYER: LayerSetup = { level: 1, space: 0, echo: 0, width: 0, warmth: 0, move: 'still' }

/** A layer of a scene, as the rig needs it. */
export const setupOf = (l: HandLayer | null, level: number): LayerSetup => (l ? {
  level, space: l.space, echo: l.echo, width: l.width, warmth: l.warmth, move: l.move,
  shape: { bright: l.bright, attack: l.attack, release: l.release, glide: l.glide },
  bright: isSynth(l.sound) ? 0.5 : l.bright,
  stops: l.stops
} : PLAIN_LAYER)

export interface HandSettings {
  level: number
  knob: number
  bend: number
  mod: number
  /** The expression pedal. */
  pedal: number
  /** The sustain pedal: how far it holds the dampers off, 0–1. */
  lift: number
  /** How much the grand's free strings sing along, and how much of its keys and pedal is heard; 0.5 as recorded. */
  strings: number
  noise: number
  /** Seconds between echoes. */
  echo: number
  scene: string
  layers: LayerSetup[]
}

/** One beat, on the audio clock. */
export interface HandBeat {
  time: number
  /** Seconds. */
  length: number
  /** From 1. */
  bar: number
  beat: number
  perBar: number
  /** 6/8 and 12/8, counted in eighths. */
  compound: boolean
  /** The band is still counting in. */
  countIn?: boolean
}

/** By hand the keys lead; the band's keys sit further back. */
const BOOST = 3
const SPACE = 1.5
const ECHO = 0.6
/** Scenes whose notes may still be ringing. */
const KEPT_SCENES = 6
const impulses = new WeakMap<BaseAudioContext, AudioBuffer>()

export class HandRig {
  private tone: Record<'keys' | 'organ', BiquadFilterNode>
  private out: GainNode[]
  private rotary: RotarySpeaker
  private fast = false
  private chains = new Map<string, Chain>()
  private setups = new Map<string, LayerSetup[]>()
  private scene: string
  private bend: ConstantSourceNode
  private shake: GainNode
  private space: GainNode
  private echo: GainNode
  private echoes: DelayNode[]
  private drift: OscillatorNode
  private lfo: OscillatorNode
  /** What the concert grand plays, for its other strings to answer. */
  private struck: GainNode
  private ring: StringRing | null = null
  private asked = false
  private closed = false

  constructor(private ctx: BaseAudioContext, keys: AudioNode, organ: AudioNode, private s: HandSettings) {
    this.scene = s.scene
    this.setups.set(s.scene, s.layers)
    const filter = (): BiquadFilterNode => {
      const f = ctx.createBiquadFilter()
      f.Q.value = 0.3
      f.frequency.value = cutoff(s.knob)
      return f
    }
    const gain = (v: number, to?: AudioNode): GainNode => {
      const g = ctx.createGain()
      g.gain.value = v
      if (to) g.connect(to)
      return g
    }
    this.struck = gain(1)
    this.tone = { keys: filter(), organ: filter() }
    this.out = [gain(loudness(s), keys), gain(loudness(s), organ)]
    this.tone.keys.connect(this.out[0])
    this.rotary = new RotarySpeaker(ctx, this.out[1])
    this.tone.organ.connect(this.rotary.input)

    // One room for every layer, each sending in as much as it likes.
    this.space = gain(SPACE)
    const room = ctx.createConvolver()
    let impulse = impulses.get(ctx)
    if (!impulse) impulses.set(ctx, (impulse = reverbImpulse(ctx, 3.4)))
    room.buffer = impulse
    const air = ctx.createBiquadFilter()
    air.type = 'highpass'
    air.frequency.value = 180
    air.Q.value = 0
    this.space.connect(air).connect(room).connect(this.tone.keys)

    // The echo answers from one side, then the other.
    this.echo = gain(ECHO)
    const dull = ctx.createBiquadFilter()
    dull.frequency.value = 3200
    dull.Q.value = 0
    this.echoes = [0, 1].map(() => {
      const d = ctx.createDelay(2)
      d.delayTime.value = s.echo
      return d
    })
    const [left, right] = this.echoes
    this.echo.connect(dull).connect(left)
    left.connect(gain(0.62, right))
    right.connect(gain(0.62, dull))
    this.echoes.forEach((d, i) => {
      const side = ctx.createStereoPanner()
      side.pan.value = i ? 0.75 : -0.75
      d.connect(side).connect(this.tone.keys)
    })

    this.bend = ctx.createConstantSource()
    this.bend.offset.value = s.bend * 100
    this.bend.start()
    this.lfo = ctx.createOscillator()
    this.lfo.frequency.value = 5.4
    this.shake = gain(s.mod * 32)
    this.lfo.connect(this.shake)
    this.lfo.start()
    for (const node of [this.bend, this.shake]) this.wheels.set(node, { params: new Set(), on: false })
    this.drift = ctx.createOscillator()
    this.drift.frequency.value = 0.55
    this.drift.start()
    this.apply(s)
    void synthReady(ctx)
  }

  /** Lets the grand's free strings sound, once the model for them is there. */
  sing(): void {
    if (this.asked) return
    this.asked = true
    void stringsReady(this.ctx).then((ok) => {
      if (ok && !this.closed) this.ring = new StringRing(this.ctx, this.struck, this.tone.keys, this.s.strings, this.s.lift)
      if (this.sparing) this.ring?.rest(true)
    })
  }
  /** What is missed least rests while the computer is short of time. */
  spare(on: boolean): void {
    this.sparing = on
    this.ring?.rest(on)
  }
  private sparing = false
  /** Frees the string of a key until the returned function is called. */
  hold(midi: number): () => void {
    const ring = this.ring
    ring?.key(midi, true)
    return () => ring?.key(midi, false)
  }
  /** Past the layers: for sounds of the piano itself, not of a note. */
  get body(): AudioNode {
    return this.tone.keys
  }
  lift(lift: number): void {
    this.ring?.lift(lift)
  }

  apply(s: HandSettings): void {
    const t = this.ctx.currentTime
    this.s = s
    this.ring?.level(s.strings, t)
    for (const g of this.out) g.gain.setTargetAtTime(loudness(s), t, 0.02)
    for (const f of [this.tone.keys, this.tone.organ]) f.frequency.setTargetAtTime(cutoff(s.knob), t, 0.03)
    for (const d of this.echoes) d.delayTime.setTargetAtTime(s.echo, t, 0.05)
    this.bend.offset.setTargetAtTime(s.bend * 100, t, 0.006)
    this.shake.gain.setTargetAtTime(s.mod * 32, t, 0.03)
    this.wheel(this.bend, s.bend !== 0)
    this.wheel(this.shake, s.mod > 0)
    const fast = s.mod > 0.5
    if (fast !== this.fast) this.rotary.set((this.fast = fast) ? 'fast' : 'slow', t)
    // Another scene has layers of its own. The old ones stay as they are until their last note ends.
    this.scene = s.scene
    this.setups.delete(s.scene)
    this.setups.set(s.scene, s.layers)
    while (this.setups.size > KEPT_SCENES) this.setups.delete(this.setups.keys().next().value!)
    for (const [key, c] of this.chains) {
      const at = key.indexOf('/')
      if (key.slice(at + 1) === s.scene) c.set(s.layers[Number(key[0])] ?? PLAIN_LAYER, t)
      else if (!c.notes) this.drop(key, c)
    }
  }

  /** Where a note of a layer goes in, and what to call when it has ended. */
  open(layer: number, organ: boolean, scene = this.scene, midi?: number): { input: AudioNode; strings: AudioNode; shape?: Shape; from: number | null; stops?: number; follow(change: (stops: number) => void): () => void; synth(id: SynthId, midi: number, velocity: number, time: number, ended: () => void): SynthNote | null; done(): void } {
    const key = `${layer}${organ ? 'o' : 'k'}/${scene}`
    let c = this.chains.get(key)
    if (!c) {
      const setup = this.setups.get(scene)?.[layer] ?? this.setups.get(this.scene)?.[layer] ?? PLAIN_LAYER
      c = new Chain(this.ctx, setup, organ ? this.tone.organ : this.tone.keys, this.space, this.echo, this.drift, this.struck)
      this.chains.set(key, c)
    }
    const chain = c
    chain.notes++
    return {
      input: chain.input,
      strings: chain.strings,
      shape: chain.shape,
      from: midi === undefined ? null : chain.after(midi),
      stops: chain.stops,
      follow: (change) => {
        chain.pulled.add(change)
        return () => void chain.pulled.delete(change)
      },
      synth: (id, ...note) => chain.synth(id, (p) => this.tune([p], false))?.on(...note) ?? null,
      done: () => {
        chain.notes--
        if (!chain.notes && scene !== this.scene && this.chains.get(key) === chain) this.drop(key, chain)
      }
    }
  }
  private drop(key: string, c: Chain): void {
    this.chains.delete(key)
    c.close()
  }

  /** Shapes every moving layer over one beat. */
  move(beat: HandBeat): void {
    for (const c of this.chains.values()) c.move(beat)
  }
  /** The beat has stopped: whatever was moving comes to rest, open. */
  rest(): void {
    for (const c of this.chains.values()) c.rest()
  }

  /** What each wheel would move, and whether it is joined to them: at rest it is not, since every join is work for every note. */
  private wheels = new Map<AudioNode, { params: Set<AudioParam>; on: boolean; off?: ReturnType<typeof setTimeout> }>()
  private wheel(node: AudioNode, turned: boolean): void {
    const w = this.wheels.get(node)
    if (!w) return
    clearTimeout(w.off)
    if (turned) {
      if (!w.on) for (const p of w.params) node.connect(p)
      w.on = true
    } else if (w.on) {
      // Once it has come to rest.
      w.off = setTimeout(() => {
        w.on = false
        for (const p of w.params) unplug(node, p)
      }, 500)
    }
  }

  /** Puts a note on the wheels until the returned function is called. */
  tune(params: AudioParam[], organ: boolean): () => void {
    const wheels = organ ? [this.bend] : [this.bend, this.shake]
    for (const node of wheels) {
      const w = this.wheels.get(node)!
      for (const p of params) {
        w.params.add(p)
        if (w.on) node.connect(p)
      }
    }
    return () => {
      for (const node of wheels) {
        const w = this.wheels.get(node)!
        for (const p of params) if (w.params.delete(p) && w.on) unplug(node, p)
      }
    }
  }

  /** Stop: reverb and echoes end here too, not some seconds later. */
  close(fade = 0.012, at = 0): void {
    const t = Math.max(at, this.ctx.currentTime)
    this.closed = true
    for (const w of this.wheels.values()) clearTimeout(w.off)
    for (const g of this.out) {
      g.gain.cancelScheduledValues(t)
      g.gain.setValueAtTime(g.gain.value, t)
      g.gain.linearRampToValueAtTime(0, t + fade)
    }
    for (const o of [this.lfo, this.drift, this.bend]) o.stop(t + fade + 0.1)
    setTimeout(() => {
      for (const c of this.chains.values()) c.close()
      this.chains.clear()
      this.rotary.close()
      this.ring?.close()
      for (const n of [...this.out, ...this.echoes, this.space, this.echo]) n.disconnect()
    }, (t - this.ctx.currentTime + fade) * 1000 + 120)
  }
}

function unplug(from: AudioNode, to: AudioParam): void {
  try {
    from.disconnect(to)
  } catch {
    /* already gone */
  }
}

let curve: Float32Array<ArrayBuffer> | null = null
/** Rounds the tops of the wave a little, as tape and valves do. */
function saturation(): Float32Array<ArrayBuffer> {
  if (!curve) {
    curve = new Float32Array(2049)
    for (let i = 0; i < 2049; i++) {
      const x = i / 1024 - 1
      curve[i] = (Math.tanh(3.2 * x + 0.25) - Math.tanh(0.25)) / 3.2
    }
  }
  return curve
}

/** One layer of one scene. */
class Chain {
  readonly input: GainNode
  /** On to the free strings, as loud as the layer. */
  readonly strings: GainNode
  notes = 0
  /** Notes that change with the stops while they sound. */
  readonly pulled = new Set<(stops: number) => void>()
  private dry: GainNode
  private dark: BiquadFilterNode
  private shine: BiquadFilterNode
  private last: number | null = null
  private warm: GainNode
  private sweep: BiquadFilterNode
  private mover: GainNode
  private pan: StereoPannerNode
  private sends: { space: GainNode; echo: GainNode; width: GainNode }
  private depth: GainNode[]
  private synths = new Map<SynthId, { layer: SynthLayer; untune(): void }>()
  private nodes: AudioNode[]
  private warmth: WaveShaperNode
  private warmOn = false
  private wideOn = false
  private setup: LayerSetup
  private moving = false

  constructor(private ctx: BaseAudioContext, s: LayerSetup, out: AudioNode, space: AudioNode, echo: AudioNode, private drift: OscillatorNode, struck: AudioNode) {
    this.setup = s
    const gain = (v: number): GainNode => {
      const g = ctx.createGain()
      g.gain.value = v
      return g
    }
    this.input = gain(fader(s.level))
    this.strings = gain(fader(s.level))
    this.strings.connect(struck)
    this.dry = gain(1 - s.warmth)
    this.warm = gain(s.warmth)
    const shaper = ctx.createWaveShaper()
    shaper.curve = saturation()
    const body = ctx.createBiquadFilter()
    body.type = 'lowshelf'
    body.frequency.value = 260
    body.gain.value = 3.5
    const soft = ctx.createBiquadFilter()
    soft.type = 'highshelf'
    soft.frequency.value = 3600
    soft.gain.value = -7
    this.sweep = ctx.createBiquadFilter()
    this.sweep.Q.value = 0.8
    this.sweep.frequency.value = 20000
    this.mover = gain(1)
    this.pan = ctx.createStereoPanner()
    this.dark = ctx.createBiquadFilter()
    this.dark.Q.value = 0
    this.dark.frequency.value = darkness(s.bright)
    this.shine = ctx.createBiquadFilter()
    this.shine.type = 'highshelf'
    this.shine.frequency.value = 2400
    this.shine.gain.value = shininess(s.bright)
    this.input.connect(this.dark).connect(this.shine)
    this.shine.connect(this.dry).connect(this.sweep)
    shaper.connect(body).connect(soft).connect(this.warm).connect(this.sweep)
    this.warmth = shaper
    this.sweep.connect(this.mover).connect(this.pan).connect(out)
    this.sends = { space: gain(send(s.space)), echo: gain(send(s.echo)), width: gain(s.width * 0.75) }
    this.pan.connect(this.sends.space).connect(space)
    this.pan.connect(this.sends.echo).connect(echo)
    // Two slowly wandering copies, one on each side.
    this.depth = []
    const sides = [-1, 1].flatMap((side) => {
      const d = ctx.createDelay(0.06)
      d.delayTime.value = side < 0 ? 0.013 : 0.019
      const depth = gain(side * 0.0024)
      drift.connect(depth).connect(d.delayTime)
      this.depth.push(depth)
      const p = ctx.createStereoPanner()
      p.pan.value = side
      this.sends.width.connect(d).connect(p).connect(out)
      return [d, p]
    })
    this.nodes = [this.input, this.dark, this.shine, this.strings, this.dry, this.warm, shaper, body, soft, this.sweep, this.mover, this.pan, ...Object.values(this.sends), ...this.depth, ...sides]
    this.wake(s)
  }

  /** Warmth and width run from when they are first turned up: with eight layers it adds up. */
  private wake(s: LayerSetup): void {
    if (s.warmth > 0 && !this.warmOn) {
      this.warmOn = true
      this.shine.connect(this.warmth)
    }
    if (s.width > 0 && !this.wideOn) {
      this.wideOn = true
      this.pan.connect(this.sends.width)
    }
  }

  set(s: LayerSetup, t: number): void {
    this.wake(s)
    const was = this.setup
    this.setup = s
    if (s.stops !== undefined && s.stops !== was.stops) for (const change of this.pulled) change(s.stops)
    if (s.shape && s.shape !== was.shape) for (const x of this.synths.values()) x.layer.shape(s.shape)
    const go = (p: AudioParam, v: number): void => { p.setTargetAtTime(v, t, 0.02) }
    go(this.input.gain, fader(s.level))
    go(this.strings.gain, fader(s.level))
    if (s === was) return
    go(this.dark.frequency, darkness(s.bright))
    go(this.shine.gain, shininess(s.bright))
    go(this.dry.gain, 1 - s.warmth)
    go(this.warm.gain, s.warmth)
    go(this.sends.space.gain, send(s.space))
    go(this.sends.echo.gain, send(s.echo))
    go(this.sends.width.gain, s.width * 0.75)
    if (s.move !== was.move) this.rest()
  }

  get shape(): Shape | undefined {
    return this.setup.shape
  }
  get stops(): number | undefined {
    return this.setup.stops
  }
  /** The note before this one, for a slide. */
  after(midi: number): number | null {
    const was = this.last
    this.last = midi
    return was
  }

  /** The synth playing one sound in this layer, or null until the engine for it is there. */
  synth(id: SynthId, tune: (p: AudioParam) => () => void): SynthLayer | null {
    const known = this.synths.get(id)
    if (known) return known.layer
    const layer = SynthLayer.at(this.ctx, id, this.setup.shape ?? madeShape(id), this.input)
    if (layer) this.synths.set(id, { layer, untune: tune(layer.cents) })
    return layer
  }

  move(b: HandBeat): void {
    const id = this.setup.move
    if (id === 'still') return
    this.moving = true
    const params = [this.mover.gain, this.sweep.frequency, this.pan.pan]
    // A new beat may arrive before the old clock's has run out.
    for (const p of params) p.cancelScheduledValues(b.time + 0.002)
    const from = (((b.bar - 1) % 2) + 2) % 2 * b.perBar + b.beat - 1
    const STEPS = 16
    for (let i = 1; i <= STEPS; i++) {
      const at = b.time + (b.length * i) / STEPS
      const m = moveAt(id, from + i / STEPS, b.perBar, b.compound)
      if (id === 'open') this.sweep.frequency.exponentialRampToValueAtTime(320 * 2 ** (m.open * 5.4), at)
      else if (id === 'sway') this.pan.pan.linearRampToValueAtTime(m.pan, at)
      else this.mover.gain.linearRampToValueAtTime(m.gain, at)
    }
  }

  rest(): void {
    if (!this.moving) return
    this.moving = false
    const t = this.ctx.currentTime
    for (const [p, v] of [[this.mover.gain, 1], [this.sweep.frequency, 20000], [this.pan.pan, 0]] as const) {
      p.cancelScheduledValues(t)
      p.setTargetAtTime(v, t, 0.08)
    }
  }

  close(): void {
    for (const x of this.synths.values()) {
      x.untune()
      x.layer.close()
    }
    this.synths.clear()
    for (const d of this.depth) {
      try {
        this.drift.disconnect(d)
      } catch {
        /* already gone */
      }
    }
    for (const n of this.nodes) n.disconnect()
  }
}

/** A fader that sounds even along its length. */
const fader = (level = 0): number => level ** 1.6
/** Half way round, both let everything through. */
const darkness = (bright = 0.5): number => (bright >= 0.5 ? 20000 : 20000 * 2 ** ((bright - 0.5) * 11.4))
const shininess = (bright = 0.5): number => Math.max(0, bright - 0.5) * 22
const send = (v: number): number => v ** 1.5
/** Open from about two thirds up; closing to something heard through a wall. */
export const cutoff = (knob: number): number => Math.min(20000, 650 * 2 ** (knob * 7.2))
const loudness = (s: HandSettings): number => BOOST * s.level * s.pedal ** 1.5 * (0.72 + 0.4 * s.knob)
