/**
 * Plays a pack so it can be heard before it is added: its drummer, a bass
 * player and its keys, moving through what is inside. Nothing is saved, and
 * the church's own kit is back the moment it stops.
 */
import { bassBar, kickSteps } from '@shared/band/bass'
import { LiveKeys, hands, type HandSound } from '@shared/band/handKeys'
import { layerLevels, soundsFor, type HandScene } from '@shared/band/handPanel'
import { parseChordLine, type Chord } from '@shared/band/harmony'
import { beatsInBar, isCompound, stepsPerBar, type Groove, type PartId } from '@shared/groove'
import type { Kit } from '@shared/kit'
import type { Pack, PackSound } from '@shared/packs/pack'
import type { AudioEngine } from '../audio/engine'
import { builtInSource, partHits } from '../audio/grooveEngine'
import { HandPlayer } from '../audio/handPlayer'
import { PLAIN_LAYER } from '../audio/handRig'
import { BeatScheduler } from '../audio/scheduler'
import { createTickSource, type TickSource } from '../audio/timer'
import { beatMs } from '../live/stageLogic'

export interface DemoState {
  pack: string
  /** The one part asked for, or null for the whole pack. */
  part: string | null
  /** What is sounding now. */
  now: string[]
  loading: boolean
}
interface Step {
  kit: Kit | null
  groove: Groove | null
  sound: PackSound | null
  bpm: number
  bars: { part: PartId; intensity: number }[]
}
const SHORT: Step['bars'] = [{ part: 'mainA', intensity: 3 }, { part: 'mainA', intensity: 3 }, { part: 'mainB', intensity: 5 }, { part: 'fill', intensity: 5 }]
const LONG: Step['bars'] = [{ part: 'mainA', intensity: 2 }, { part: 'mainA', intensity: 3 }, { part: 'mainA', intensity: 3 }, { part: 'fill', intensity: 3 }, { part: 'mainB', intensity: 4 }, { part: 'mainB', intensity: 5 }, { part: 'mainB', intensity: 5 }, { part: 'fillLong', intensity: 5 }]

/** The order things are played in: the whole pack in turn, or one part of it round and round. */
export function demoSteps(pack: Pack, only: string | null): Step[] {
  const lively = pack.mood === 'High Praise' || pack.mood === 'African'
  const stock = builtInSource('4/4', lively ? 'praise' : 'worship')
  const alone = lively ? 112 : 66
  const kit = pack.kits.find((k) => k.id === only)
  const groove = pack.grooves.find((g) => g.id === only)
  const sound = pack.sounds.find((s) => s.id === only)
  if (sound) return [{ kit: null, groove: null, sound, bpm: alone, bars: LONG }]
  if (groove) return [{ kit: pack.kits[0] ?? null, groove, sound: null, bpm: groove.bpm, bars: LONG }]
  const g = pack.grooves[0] ?? stock
  if (kit) return [{ kit, groove: g, sound: null, bpm: g.bpm, bars: SHORT }]
  const turn = <T>(list: T[], i: number): T | null => (list.length ? list[i % list.length] : null)
  return Array.from({ length: Math.max(pack.kits.length, pack.grooves.length, pack.sounds.length) }, (_, i) => {
    const groove = turn(pack.grooves, i) ?? (pack.kits.length ? stock : null)
    return { kit: turn(pack.kits, i), groove, sound: turn(pack.sounds, i), bpm: groove?.bpm ?? alone, bars: SHORT }
  })
}

type Output = Pick<AudioEngine, 'now' | 'ensureRunning' | 'idle' | 'trigger' | 'stopAll' | 'playBass' | 'playHand' | 'moveHand' | 'restHand' | 'getKit' | 'setKit' | 'prepareHand' | 'prepareConcert' | 'setHandLayers' | 'setHandKnob' | 'setHandEcho' | 'setHandLevel' | 'onKeyNote'>

export class PackDemo {
  private state: DemoState | null = null
  private listeners = new Set<() => void>()
  private scheduler: BeatScheduler
  private player: HandPlayer
  private live: LiveKeys
  private steps: Step[] = []
  private at = { step: 0, bar: 0, beat: 0, count: 0 }
  private chords: Chord[][] = []
  private right: number[] = []
  private scene: HandScene | null = null
  private sceneKey = ''
  private before: Kit | null = null
  private fetch: (id: string) => Promise<ArrayBuffer> = async () => new ArrayBuffer(0)
  private token = 0
  private off: () => void

  constructor(private out: Output, ticks: () => TickSource = createTickSource) {
    this.scheduler = new BeatScheduler({ now: () => out.now(), ticks: ticks(), onBeat: (b) => this.onBeat(b.time, b.late) })
    this.player = new HandPlayer(out, () => ({ length: 0.5, perBar: 4, compound: false }), ticks())
    this.live = new LiveKeys((midi, velocity, delay, hand) => {
      const { scene, sceneKey } = this
      if (!scene) return { release: () => undefined }
      const voices = soundsFor(scene, 60, midi, hand).map((v) => {
        const { pattern } = scene.layers[v.layer]!
        return pattern === 'hold' ? out.playHand(v.sound, v.midi, velocity, delay, v.layer, sceneKey) : this.player.add(v.layer, sceneKey, v.sound, pattern, v.midi, velocity, delay)
      })
      return { release: (d) => voices.forEach((v) => v.release(d)) }
    })
    // Panic, or anything else that silences Levora, ends this too.
    this.off = out.onKeyNote((n) => { if (!n) this.end(false) })
  }

  subscribe = (l: () => void): (() => void) => {
    this.listeners.add(l)
    return () => this.listeners.delete(l)
  }
  getSnapshot = (): DemoState | null => this.state
  private tell(state: DemoState | null): void {
    this.state = state
    for (const l of this.listeners) l()
  }

  async play(pack: Pack, only: string | null, fetch: (id: string) => Promise<ArrayBuffer>): Promise<void> {
    this.stop()
    const token = ++this.token
    this.before = this.out.getKit()
    this.fetch = fetch
    this.steps = demoSteps(pack, only)
    this.chords = parseChordLine(pack.chords)
    if (!this.chords.length) this.chords = parseChordLine('G | Em | C | D')
    this.at = { step: 0, bar: 0, beat: 0, count: 0 }
    this.right = []
    this.tell({ pack: pack.id, part: only, now: [], loading: true })
    await this.out.ensureRunning()
    const sounds = this.steps.flatMap((s) => s.sound?.scene.layers ?? [])
    if (sounds.length && token === this.token) await this.out.prepareHand()
    if (sounds.some((l) => l?.sound === 'concert') && token === this.token) await this.out.prepareConcert()
    // Recordings are decoded before the first beat, not on it.
    for (const s of this.steps) if (s.kit && token === this.token) await this.out.setKit(s.kit, fetch)
    if (token !== this.token) return
    this.out.setHandLevel(1)
    this.scheduler.start(this.out.now() + 0.08)
  }

  stop(): void {
    this.end(true)
  }
  private end(silence: boolean): void {
    if (!this.state) return
    this.token++
    this.tell(null)
    this.scheduler.stop()
    this.live.upAll('chord')
    this.player.quiet()
    this.player.need(false)
    this.scene = null
    if (silence) this.out.stopAll(0.08)
    if (this.before) void this.out.setKit(this.before, this.fetch)
    this.before = null
    this.out.idle()
  }
  dispose(): void {
    this.stop()
    this.off()
    this.player.dispose()
    this.listeners.clear()
  }

  private begin(step: Step): void {
    if (step.kit && step.kit !== this.out.getKit()) void this.out.setKit(step.kit, this.fetch)
    this.scene = step.sound?.scene ?? null
    if (this.scene) {
      this.sceneKey = `demo|${this.at.count}`
      const levels = layerLevels(this.scene)
      this.out.setHandLayers(this.scene.layers.map((l, i) => (l ? { level: levels[i], space: l.space, echo: l.echo, width: l.width, warmth: l.warmth, move: l.move } : PLAIN_LAYER)), this.sceneKey)
      this.out.setHandKnob(this.scene.knob)
      this.out.setHandEcho((60 / step.bpm) * 0.75)
      this.player.need(this.scene.layers.some((l) => l && (l.pattern !== 'hold' || l.move !== 'still')))
    }
    const named = this.state!
    this.tell({ ...named, loading: false, now: [step.kit?.id, step.groove?.id, step.sound?.id].filter((x): x is string => !!x) })
  }

  private onBeat(time: number, late: boolean): number | null {
    const step = this.steps[this.at.step]
    if (!this.state || !step) return null
    const { bar, beat } = this.at
    const sig = step.groove?.timeSignature ?? '4/4'
    const perBar = beatsInBar(sig)
    const length = beatMs({ bpm: step.bpm, timeSignature: sig }) / 1000
    if (bar === 0 && beat === 0) this.begin(step)
    const { part, intensity } = step.bars[bar]
    const chord = this.chords[bar % this.chords.length]
    const delay = Math.max(0, time - this.out.now())
    if (this.scene) this.player.bandBeat({ time, length, perBar, compound: isCompound(sig), bar: bar + 1, beat: beat + 1 })
    if (!late) {
      if (step.groove) {
        const g = step.groove
        for (const h of partHits(g, part, bar, beat, intensity)) this.out.trigger(h.sound, time + h.at * length + (h.shift ?? 0), { velocity: Math.min(1, h.velocity), bus: 'drums' })
        if (beat === 0) {
          const kick = kickSteps(g.parts[part], bar, stepsPerBar(g), intensity)
          const style = g.genre === 'american' ? 'gospel' : g.feel === 'worship' ? 'finger' : 'african'
          for (const n of bassBar({ chords: this.chords, barIndex: bar, beatsPerBar: perBar, stepsPerBeat: g.stepsPerBeat, swing: g.swing, kick, style, intensity, part, nextChord: this.chords[(bar + 1) % this.chords.length][0] ?? null, seed: bar + 1 })) {
            this.out.playBass({ midi: n.midi, duration: n.length * length, velocity: n.velocity * 0.9, tone: n.tone, slideFrom: n.slideFrom }, time + n.at * length)
          }
        }
      }
      // The keys change with the chord, wherever in the bar it falls.
      const change = this.scene ? chord.findIndex((_, i) => Math.round((i * perBar) / chord.length) === beat) : -1
      if (change >= 0) this.strike(chord[change], delay)
    }
    if (++this.at.beat >= perBar) {
      this.at.beat = 0
      if (++this.at.bar >= step.bars.length) {
        this.at.bar = 0
        this.at.count++
        this.at.step = (this.at.step + 1) % this.steps.length
      }
    }
    return length
  }

  private strike(chord: Chord, delay: number): void {
    this.live.upAll('chord', delay)
    const sound: HandSound = this.scene!.layers.find((l) => l && l.zone !== 'high')?.sound ?? 'piano'
    const h = hands(chord, this.right, sound)
    this.right = h.right
    h.notes.forEach((m, i) => this.live.down('chord', m, i === h.notes.length - 1 ? 0.72 : 0.6, delay, h.right.includes(m) ? 'high' : 'low'))
  }
}
