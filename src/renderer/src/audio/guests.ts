/**
 * Brings the guitar, saxophone and trumpet of the studios into the band, for
 * rehearsal. They sound as they were left in their own studios. They never
 * join a service: opening the Live Stage sends them out until the rehearsal
 * room is used again.
 */
import { detectKey } from '@shared/band/coordination'
import { majorHome } from '@shared/band/handKeys'
import { OPEN, readPanel as readGuitar, shapeFor, SOUNDS as GUITAR_SOUNDS, type GuitarSetup, type Shape } from '@shared/band/guitar'
import { GUESTS, guestFeel, guestRhythm, hornBar, type GuestId, type HornId } from '@shared/band/guests'
import type { Chord } from '@shared/band/harmony'
import { onChord, readPanel as readHorn, soloBar, under, SOUNDS as SAX_SOUNDS, type FeelId, type PhraseId, type SaxPanel, type SaxSetup, type WindId } from '@shared/band/sax'
import { TRUMPET_SOUNDS } from '@shared/band/trumpet'
import type { Groove } from '@shared/groove'
import { isCompound } from '@shared/groove'
import { beatMs, beatsPerBar, type LiveState } from '../live/stageLogic'
import { GuitarHand } from './guitarHand'
import type { GuitarNote } from './guitarRig'
import type { HandBeat } from './handRig'
import { SaxHand } from './saxHand'
import type { SaxNote } from './saxRig'
import type { TickSource } from './timer'

const KEPT = 'levora.guests'
const STORES: Record<GuestId, string> = { guitar: 'levora.guitarStudio', sax: 'levora.saxStudio', trumpet: 'levora.trumpetStudio' }
const HORNS: HornId[] = ['sax', 'trumpet']
/** They sit behind the singers, not in front of them. */
const BEHIND = 0.72
const RHYTHM = 0.8
/** Against the band, measured: played alone in their own studios they stand elsewhere. */
const LEVEL = { guitar: 0.75, horn: 1.75, solo: 2.6 }
/** Screens that belong to a rehearsal. */
const REHEARSAL = new Set(['studio', 'studios', 'mixer', 'musicians', 'groove-library', 'pattern-editor', 'drum-studio', 'keys-studio', 'guitar-studio', 'sax-studio', 'trumpet-studio'])

/** What the guests need from the audio engine. */
export interface GuestEngine {
  now(): number
  prepareGuitar(id: GuitarSetup['guitar']): Promise<boolean>
  setGuitar(patch: { setup?: GuitarSetup; level?: number; echo?: number; shared?: boolean }): void
  pluckGuitar(note: GuitarNote): void
  hushGuitar(string?: number, delay?: number): void
  prepareSax(id: WindId): Promise<boolean>
  setSax(patch: { setup?: SaxSetup; level?: number; echo?: number; shared?: boolean }, who?: HornId): void
  playSax(note: SaxNote, who?: HornId): void
  restSax(delay?: number, fall?: boolean, who?: HornId): void
  onDrumHit(listener: (sound: unknown, delay: number, velocity: number) => void): () => void
}
/** What they need from the stage. */
export interface GuestStage {
  getState(): LiveState
  onClock(listener: (beat: HandBeat | null) => void): () => void
  displayedPattern(): { groove: Groove } | null
  readonly band: { chordNow(state: LiveState): Chord | null; chordsFor(state: LiveState, section?: number): Chord[][] }
}
export interface GuestState {
  on: Record<GuestId, boolean>
  /** The horn that has the stage to itself. */
  solo: HornId | null
  /** Whose recordings could not be opened. */
  missing: Partial<Record<GuestId, boolean>>
  /** The sound each one brings from its own studio. */
  sounds: Record<GuestId, string>
  /** Playing along now, rather than waiting outside. */
  here: boolean
}
const kept = (id: string): unknown => { try { return JSON.parse(localStorage.getItem(id) ?? 'null') } catch { return null } }

export class Guests {
  private state: GuestState
  private listeners = new Set<() => void>()
  private guitar: GuitarHand
  private horns: Record<HornId, SaxHand>
  private setups: { guitar: ReturnType<typeof readGuitar>; sax: SaxPanel; trumpet: SaxPanel }
  private room = ''
  private chord: string | null = null
  private playing = false
  private hush = 0
  private key: { song: unknown; chords: string; tonic: number } | null = null
  private off: (() => void)[]

  constructor(private engine: GuestEngine, private stage: GuestStage, ticks?: () => TickSource) {
    const saved = kept(KEPT) as Partial<Record<GuestId, unknown>> | null
    this.setups = this.read()
    this.state = { on: { guitar: saved?.guitar !== false, sax: saved?.sax !== false, trumpet: saved?.trumpet !== false }, solo: null, missing: {}, sounds: this.names(), here: false }
    const free = (): { length: number; perBar: number; compound: boolean } => {
      const s = stage.getState()
      return { length: beatMs(s) / 1000, perBar: beatsPerBar(s.timeSignature), compound: isCompound(s.timeSignature) }
    }
    this.guitar = new GuitarHand(() => engine.now(), (p, delay, shape: Shape) => {
      const fret = this.setups.guitar.capo + (shape[p.string] ?? 0)
      engine.pluckGuitar({ string: p.string, midi: OPEN[p.string] + fret, velocity: p.velocity * RHYTHM, delay, mute: p.mute })
    }, free, ticks?.())
    const horn = (who: HornId): SaxHand => new SaxHand(() => engine.now(), (s, delay, seconds) => {
      const setup = this.setups[who].setup, chord = stage.band.chordNow(stage.getState())
      const midi = s.strong ? onChord(setup.sax, chord, s.midi) : s.midi
      const alone = this.state.solo === who
      engine.playSax({ midi, under: setup.players > 1 ? under(setup.sax, chord, this.tonic(), midi, setup.players - 1) : [], velocity: s.velocity * (alone ? 1 : BEHIND + 0.05 * stage.getState().intensity), delay, seconds, slur: s.slur, how: s.how }, who)
    }, () => ({ sax: this.setups[who].setup.sax, tonic: this.tonic(), feel: this.feel() }), free, () => undefined, ticks?.(), () => this.next(who))
    this.horns = { sax: horn('sax'), trumpet: horn('trumpet') }
    this.off = [
      stage.onClock((b) => this.beat(b)),
      // Everything was cut: a stop, a break, or Panic.
      engine.onDrumHit((sound) => { if (!sound) this.rest() })
    ]
  }

  getState = (): GuestState => this.state
  subscribe = (l: () => void): (() => void) => { this.listeners.add(l); return () => this.listeners.delete(l) }
  private set(patch: Partial<GuestState>): void {
    this.state = { ...this.state, ...patch }
    for (const l of this.listeners) l()
  }
  private read(): Guests['setups'] {
    return { guitar: readGuitar(kept(STORES.guitar)), sax: readHorn(kept(STORES.sax)), trumpet: readHorn(kept(STORES.trumpet), TRUMPET_SOUNDS) }
  }
  private names(): Record<GuestId, string> {
    const { guitar, sax, trumpet } = this.setups
    return {
      guitar: GUITAR_SOUNDS.find((s) => s.id === guitar.sound)!.name,
      sax: SAX_SOUNDS.find((s) => s.id === sax.sound)!.name,
      trumpet: TRUMPET_SOUNDS.find((s) => s.id === trumpet.sound)!.name
    }
  }

  /** Which screen is open. A guest's own studio has it to itself, and a service has none. */
  enter(room: string): void {
    const was = this.room
    this.room = room
    if (room === 'live-stage') this.leave()
    else if (room === 'studio' && was !== 'studio') {
      this.setups = this.read()
      this.set({ sounds: this.names() })
      // A service that is under way stays as it is until someone here asks for more.
      if (this.stage.getState().transport === 'stopped') this.arrive()
      else if (this.state.here) this.dress()
    }
    for (const g of GUESTS) if (room === g.id + '-studio') this.quiet(g.id)
  }
  private arrive(): void {
    this.set({ here: true })
    this.dress()
  }
  private leave(): void {
    this.rest()
    this.set({ here: false, solo: null })
  }
  /** Gives each guest its sound, and fetches its recordings. */
  private dress(): void {
    const s = this.stage.getState(), echo = (beatMs(s) * (isCompound(s.timeSignature) ? 2 : 0.75)) / 1000
    for (const { id } of GUESTS) {
      if (!this.state.on[id]) continue
      const panel = this.setups[id]
      if (id === 'guitar') this.engine.setGuitar({ setup: this.setups.guitar.setup, level: panel.level * LEVEL.guitar, echo, shared: true })
      else this.engine.setSax({ setup: this.setups[id].setup, level: panel.level * (this.state.solo === id ? LEVEL.solo : LEVEL.horn), echo, shared: true }, id)
      const ready = id === 'guitar' ? this.engine.prepareGuitar(this.setups.guitar.setup.guitar) : this.engine.prepareSax(this.setups[id].setup.sax)
      void ready.catch(() => false).then((ok) => { if (this.state.missing[id] !== !ok) this.set({ missing: { ...this.state.missing, [id]: !ok } }) })
    }
  }
  invite(id: GuestId, on = !(this.state.here && this.state.on[id])): void {
    // While they wait outside, only the one that is called comes in.
    const next = this.state.here ? { ...this.state.on, [id]: on } : { guitar: false, sax: false, trumpet: false, [id]: on }
    this.set({ on: next, here: true, solo: on ? this.state.solo : this.state.solo === id ? null : this.state.solo })
    try { localStorage.setItem(KEPT, JSON.stringify(next)) } catch { /* it still holds until Levora closes */ }
    if (on) this.dress()
    else this.quiet(id)
  }
  /** One horn takes the lead, and the other listens. */
  spotlight(id: HornId | null): void {
    if (id && !(this.state.here && this.state.on[id])) this.invite(id, true)
    for (const h of HORNS) if (id && h !== id) this.quiet(h)
    this.set({ solo: id, here: true })
    this.dress()
  }
  /** Every horn at once, on the next beat. */
  hit(kind: PhraseId = 'shout'): void {
    if (!this.playing) return
    for (const h of HORNS) if (this.plays(h)) this.horns[h].cue(kind)
  }

  private plays(id: GuestId): boolean {
    return this.state.here && this.state.on[id] && !this.state.missing[id] && this.room !== id + '-studio'
  }
  private quiet(id: GuestId): void {
    if (id === 'guitar') { this.guitar.hold(null, 'free'); this.chord = null; if (this.playing) this.engine.hushGuitar() }
    else { this.horns[id].stop(); if (this.playing) this.engine.restSax(0, false, id) }
  }
  private rest(): void {
    window.clearTimeout(this.hush)
    this.guitar.hold(null, 'free')
    this.chord = null
    for (const h of HORNS) this.horns[h].stop()
  }
  private groove(): Groove | undefined { return this.stage.displayedPattern()?.groove }
  private feel(): FeelId { return guestFeel(this.groove()?.genre, this.stage.getState().feel) }
  private tonic(): number {
    const s = this.stage.getState()
    const chords = s.sections.flatMap((_, i) => this.stage.band.chordsFor(s, i).flat())
    const now = chords.map((c) => c.symbol).join(' ')
    if (this.key?.chords !== now || this.key.song !== s.songKey) {
      const heard = detectKey(chords)
      this.key = { song: s.songKey, chords: now, tonic: heard ? majorHome(heard) : s.songKey ? majorHome(s.songKey) : 7 }
    }
    return this.key.tonic
  }
  private next(who: HornId): PhraseId | null {
    const s = this.stage.getState(), { solo } = this.state
    if (s.activeEvent === 'ending') return 'ending'
    if (solo) return solo === who ? soloBar(this.feel(), s.bar - 1, this.setups[who].setup.sax) : null
    const section = s.sections[s.sectionIndex]
    return hornBar({
      who, both: HORNS.every((h) => this.plays(h)), section: section?.name ?? '', bar: s.barInSection, bars: section?.bars ?? 0,
      count: s.bar, intensity: s.intensity, feel: this.feel(), event: s.activeEvent
    })
  }

  private beat(b: HandBeat | null): void {
    if (!b) {
      this.guitar.bandBeat(null)
      for (const h of HORNS) this.horns[h].bandBeat(null)
      if (!this.playing) return
      this.rest()
      this.playing = false
      // The last chord rings out as a player would let it.
      if (this.state.on.guitar && this.state.here) this.hush = window.setTimeout(() => this.engine.hushGuitar(), 2200)
      return
    }
    if (!this.playing) {
      // Music that starts anywhere but in rehearsal is a service.
      if (this.state.here && !REHEARSAL.has(this.room)) this.leave()
      if (this.room === 'studio' && !this.state.here && b.bar <= 1) this.arrive()
    }
    const first = !this.playing
    this.playing = true
    window.clearTimeout(this.hush)
    // It has to know the band's time before its first chord; after that, a new chord before its beat.
    if (first) this.guitar.bandBeat(b)
    const s = this.stage.getState()
    if (s.transport !== 'playing') return
    if (this.plays('guitar')) this.strum(s, b)
    for (const h of HORNS) {
      this.horns[h].bandBeat(b)
      if (this.plays(h) && !this.horns[h].busy) this.horns[h].improvise(true)
    }
    if (!first) this.guitar.bandBeat(b)
  }
  private strum(s: LiveState, b: HandBeat): void {
    const chord = this.stage.band.chordNow(s)
    const rhythm = guestRhythm(this.groove()?.genre, this.feel(), s.intensity, s.activeEvent)
    const at = (chord?.symbol ?? '') + '|' + rhythm
    if (at === this.chord) return
    this.chord = at
    const shape = chord ? shapeFor(chord, this.setups.guitar.capo) : null
    const delay = Math.max(0, b.time - this.engine.now())
    // Fingers leave the strings that the new chord does not use.
    for (const i of OPEN.keys()) if (!shape || shape[i] === null || rhythm === 'free') this.engine.hushGuitar(i, delay)
    this.guitar.hold(shape, rhythm, b.time)
  }
  dispose(): void {
    this.rest()
    this.off.forEach((f) => f())
    this.guitar.dispose()
    for (const h of HORNS) this.horns[h].dispose()
  }
}
