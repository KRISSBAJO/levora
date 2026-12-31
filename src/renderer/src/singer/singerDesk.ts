/**
 * Follow the Singer: somebody starts to sing, and the band finds the song,
 * the key and the beat, comes in on beat 1 and stays with them. The operator
 * always wins: Stop ends it, and anything they set is left as they set it.
 *
 * It takes sound and a clock and works the stage; it knows nothing of
 * microphones or screens (see singerMic.ts and SingerContext.tsx).
 */
import { chartShift, Ear, findPulse, findTune, isTune, melodyKey, stayTogether, type FoundTune, type Mark, type Pulse, type SungNote } from '@shared/ai/singer'
import { keyName, semitonesBetween, type KeyEstimate } from '@shared/band/coordination'
import { parseChord } from '@shared/band/harmony'
import { moveKey, type SongKey } from '@shared/band/flow'
import type { PerformanceController } from '../audio/performance'
import type { HandBeat } from '../audio/handRig'
import { songToStage } from '../live/songStage'
import { beatsPerBar } from '../live/stageLogic'
import type { StageTune } from './tunes'

export type SingerStage =
  | 'off'
  /** Listening; nobody sings. */
  | 'waiting'
  /** Somebody sings, and it is finding out what. */
  | 'learning'
  /** It knows enough; the band has not come in. */
  | 'ready'
  /** The band comes in on the next beat 1. */
  | 'joining'
  /** The band plays and follows. */
  | 'together'
  /** The operator stopped it. */
  | 'resting'

export interface SingerState {
  stage: SingerStage
  /** The note now, MIDI with cents, or null. */
  pitch: number | null
  level: number
  key: { tonic: number; minor: boolean; name: string; sure: number } | null
  /** Pulses a minute, or null. */
  bpm: number | null
  beatSure: number
  /** The song, when it is known. */
  song: string
  /** When the band comes in, on this desk's clock. */
  comesIn: number | null
  /** The singer has gone to another key: the move offered. */
  offer: { shift: number; name: string } | null
  /** Seconds the band is off the singer, at its last look; ahead of the band is negative. */
  apart: number | null
}

export interface SingerChoices {
  /** The band comes in by itself. */
  auto: boolean
  beat: boolean
  energy: boolean
}
export const DEFAULT_CHOICES: SingerChoices = { auto: true, beat: true, energy: true }

export interface SingerDeps {
  controller: PerformanceController
  /** The band's audio clock. */
  output: { now(): number; readonly outputLatency: number; ensureRunning(hold?: boolean): Promise<void> }
  /** Seconds, the clock the sound is stamped with. */
  clock(): number
  tunes(): readonly StageTune[]
  /** Puts a song on the stage, or nothing for free play. False when a service is there and the operator should decide. */
  putOn(tune: StageTune | null, asked: boolean): boolean
  /** Moves the band's key, in semitones from the song as written. */
  transpose(semitones: number): void
}

const OFF: SingerState = { stage: 'off', pitch: null, level: 0, key: null, bpm: null, beatSure: 0, song: '', comesIn: null, offer: null, apart: null }
/** A pause this long, and the next note starts another song. */
const NEW_SONG = 5
/** Time to get the band ready. */
const NOTICE = 0.7
const wrap = (x: number, by: number): number => x - by * Math.round(x / by)
const short = (s: number): number => (((s + 5) % 12) + 12) % 12 - 5

interface Plan {
  /** A moment that is beat 1. */
  one: number
  bar: number
  bpm: number
  tune: FoundTune | null
}

export class SingerDesk {
  private state: SingerState = OFF
  private listeners = new Set<() => void>()
  private ear = new Ear()
  private choices = DEFAULT_CHOICES
  /** Where this song's notes begin. */
  private since = -Infinity
  private lastLook = 0
  private looked = 0
  private lastPulse: { pulse: Pulse; key: number; good: number } | null = null
  private plan: Plan | null = null
  private wanted: { tune: FoundTune | null; asked: boolean; since: number } | null = null
  /** The tune the band is playing under. */
  private tune: FoundTune | null = null
  private beats: { n: number; t: number; length: number; beat: number }[] = []
  /** Beats since the band came in. */
  private n = 0
  private marks: Mark[] = []
  /** Beats the singer was behind at the last look. */
  private lag = 0
  private counted = -Infinity
  private home = 0
  private handUntil = 0
  private keyVotes = { shift: 0, n: 0 }
  private loud: { t: number; v: number }[] = []
  private lastEnergy = 0
  private asked = false
  private offs: (() => void)[] = []

  constructor(private readonly deps: SingerDeps) {
    const { controller } = deps
    this.offs.push(
      controller.onClock((b) => this.onBeat(b)),
      controller.onAction((a, by) => {
        if (this.state.stage === 'off') return
        if (a.type === 'stop' || a.type === 'panic') return this.rest()
        // The operator's own tempo is home from here on, and is left alone for a while.
        if (by === 'operator' && (a.type === 'set-bpm' || a.type === 'tap')) {
          this.home = controller.getState().bpm
          this.handUntil = deps.clock() + 12
        }
        if (by === 'operator' && (a.type === 'build' || a.type === 'bring-down' || a.type === 'feel')) this.lastEnergy = deps.clock() + 20
      }),
      controller.subscribe(() => {
        // A song that came to its own end: listen for the next one.
        if (this.state.stage === 'together' && controller.getState().transport === 'stopped') this.fresh('waiting')
      })
    )
  }

  /* ---------- for the screen ---------- */

  subscribe = (l: () => void): (() => void) => {
    this.listeners.add(l)
    return () => this.listeners.delete(l)
  }
  getState = (): SingerState => this.state
  /** The latest notes sung, for drawing. */
  notes = (): readonly SungNote[] => this.ear.notes
  /** The notes of the song that come next, when it is known: for drawing. */
  ahead(from: number, to: number): { start: number; end: number; midi: number }[] {
    const { known } = this
    if (!known || !known.pairs.length) return []
    const { tune, shift, zero, beat, pairs } = known
    // The singer's own octave.
    const last = pairs[pairs.length - 1]
    const near = tune.notes.reduce((a, n) => (Math.abs(n.beat - last.at) < Math.abs(a.beat - last.at) ? n : a))
    const up = shift + 12 * Math.round((last.note.midi - near.midi - shift) / 12)
    return tune.notes.map((n) => ({ start: zero + n.beat * beat, end: zero + (n.beat + n.beats * 0.92) * beat, midi: n.midi + up }))
      .filter((n) => n.end > from && n.start < to)
  }
  private known: FoundTune | null = null
  private set(patch: Partial<SingerState>): void {
    this.state = { ...this.state, ...patch }
    for (const l of this.listeners) l()
  }

  /* ---------- what the operator does ---------- */

  choose(c: SingerChoices): void {
    this.choices = c
  }
  start(): void {
    this.ear = new Ear()
    void this.deps.output.ensureRunning(false)
    this.fresh('waiting')
  }
  stop(): void {
    this.deps.controller.lean(0)
    this.clearPedal()
    this.wanted = this.plan = null
    this.state = OFF
    this.set({})
  }
  dispose(): void {
    for (const off of this.offs) off()
    this.listeners.clear()
  }
  /** After Stop: ready for the next song. */
  again(): void {
    this.fresh('waiting')
  }
  /** Brings the band in now, on the next beat 1. */
  bringIn(): void {
    if (this.plan) this.enter(this.plan, true)
    else this.asked = true
  }
  /** The band goes to the singer's new key. */
  takeOffer(): void {
    const { offer } = this.state
    if (!offer) return
    if (this.deps.controller.band.pedal) this.hold(moveKey(this.pedalKey!, short(offer.shift)))
    else this.deps.transpose(short(this.shiftNow() + offer.shift))
    this.keyVotes = { shift: 0, n: 0 }
    this.set({ offer: null })
  }
  leaveOffer(): void {
    this.keyVotes = { shift: this.keyVotes.shift, n: -20 }
    this.set({ offer: null })
  }

  private shiftNow(): number {
    return this.deps.controller.band.settings.transpose
  }
  private rest(): void {
    this.fresh('resting')
  }
  private fresh(stage: SingerStage): void {
    this.since = this.deps.clock() - 0.3
    this.lastPulse = this.plan = this.tune = this.wanted = this.known = null
    this.marks = []
    this.beats = []
    this.loud = []
    this.asked = false
    this.name = ''
    this.keyVotes = { shift: 0, n: 0 }
    this.deps.controller.lean(0)
    if (this.deps.controller.getState().transport === 'stopped') this.clearPedal()
    this.set({ ...OFF, stage, pitch: this.state.pitch, level: this.state.level })
  }
  /** The words told which song it is. */
  named(title: string): void {
    this.name = title
    if (this.state.stage === 'learning') this.set({ song: title })
  }
  private name = ''
  private pedalKey: SongKey | null = null
  private hold(key: SongKey): void {
    this.pedalKey = key
    // Root and fifth: at home under a major song and a minor one.
    this.deps.controller.band.pedal = parseChord(`${keyName(key.tonic, key.minor).split(' ')[0]}5`)
  }
  private clearPedal(): void {
    this.pedalKey = null
    this.deps.controller.band.pedal = null
  }

  /* ---------- sound ---------- */

  /** A block of the singer's microphone, ended at `end`. */
  hear(block: Float32Array, end: number): void {
    if (this.state.stage === 'off') return
    this.ear.hear(block, end)
    const now = this.deps.clock()
    const { ear } = this
    this.state = { ...this.state, pitch: ear.pitch, level: ear.level }
    const { transport, locked } = this.deps.controller.getState()
    if (this.state.stage !== 'resting') {
      if (transport === 'stopped') this.learn(now)
      else {
        // The operator started it: follow all the same.
        if (transport === 'playing' && this.state.stage !== 'together' && this.state.stage !== 'joining') this.joined()
        if (transport === 'playing' && !locked) this.follow(now)
      }
    }
    this.set({})
  }

  private song(): SungNote[] {
    const { notes } = this.ear
    let from = notes.length
    // Back to the last long silence: a cough before the song is not the song.
    while (from > 0 && notes[from - 1].start >= this.since && (from === notes.length || notes[from].start - notes[from - 1].end < NEW_SONG)) from--
    return notes.slice(from)
  }

  /* ---------- before the band ---------- */

  private learn(now: number): void {
    const last = this.ear.notes[this.ear.notes.length - 1]
    if (this.state.stage !== 'waiting' && (!last || now - last.end > NEW_SONG)) return this.fresh('waiting')
    if (this.wanted) this.tryEnter(now)
    if (this.state.stage === 'joining') return
    if (now - this.lastLook < 0.45) return
    const notes = this.song()
    const settled = notes.filter((n) => now - n.start > 0.2)
    if (settled.length < 3 || settled.length === this.looked) return
    this.lastLook = now
    this.looked = settled.length
    const stage = this.deps.controller.getState()
    const perBar = beatsPerBar(stage.timeSignature)
    const compound = stage.timeSignature === '6/8' || stage.timeSignature === '12/8'
    const pulses = compound ? perBar / 3 : perBar

    const found = findTune(settled, this.deps.tunes())
    if (isTune(found) && settled[settled.length - 1].end - settled[0].start > 5) {
      const { tune } = found
      this.known = found
      const key = moveKey(tune.key, found.shift)
      this.plan = { one: found.zero, bar: found.beat * tune.perBar, bpm: 60 / found.beat, tune: found }
      this.set({ stage: 'ready', song: tune.title, bpm: 60 / found.beat, beatSure: 1, key: { ...key, name: keyName(key.tonic, key.minor), sure: 1 } })
      if (this.choices.auto || this.asked) this.enter(this.plan, this.asked)
      return
    }

    const chart = stage.sections.findIndex((s) => s.chords && !/^(intro|count)/i.test(s.name))
    const pulse = findPulse(settled, pulses, stage.songTitle ? stage.bpm : null, compound ? 3 : 2)
    const heard = melodyKey(settled, pulse)
    const key = this.keyFor(heard, settled, pulse, chart)
    this.set({
      stage: 'learning', song: this.name || (this.deps.tunes().some((t) => t.title === stage.songTitle) ? '' : stage.songTitle), bpm: pulse && pulse.sure > 0.3 ? 60 / pulse.beat : null, beatSure: pulse?.sure ?? 0,
      key: key && key.confidence > 0.12 ? { tonic: key.tonic, minor: key.minor, name: key.name, sure: key.confidence } : null
    })
    if (!pulse || !key) return
    // The song left on the stage is one it would know, and it is not being sung: its chords would be wrong.
    if (!this.asked && this.deps.tunes().some((t) => t.title === stage.songTitle) && !(found && found.score > 9 && found.tune.title === stage.songTitle)) {
      if (settled.length >= 14 && !this.wanted) this.deps.putOn(null, false)
      return
    }
    // Sure only when look after look says the same.
    const before = this.lastPulse
    const same = before && Math.abs(before.pulse.beat / pulse.beat - 1) < 0.05 && before.key === key.tonic &&
      Math.abs(wrap(before.pulse.one - pulse.one, pulse.beat)) < pulse.beat * 0.16
    this.lastPulse = { pulse, key: key.tonic, good: same ? before.good + 1 : 0 }
    const sung = settled[settled.length - 1].end - settled[0].start
    // It may yet turn out to be a tune it knows.
    const perhaps = found && found.score > 12 && settled.length < 18
    const enough = settled.length >= 11 && sung > 8 && pulse.sure >= 0.6 && key.confidence >= 0.3 && this.lastPulse.good >= 3 && !perhaps
    if (enough || (this.asked && settled.length >= 7)) {
      this.plan = { one: pulse.one, bar: pulse.beat * pulses, bpm: 60 / pulse.beat, tune: null }
      this.set({ stage: 'ready' })
      if (this.choices.auto || this.asked) this.enter(this.plan, this.asked)
    } else if (this.plan) this.plan = null
  }

  /** The singer's key; the song's own chords have a say when there are any. */
  private keyFor(heard: KeyEstimate | null, notes: SungNote[], pulse: Pulse | null, chart: number): KeyEstimate | null {
    const { controller } = this.deps
    const stage = controller.getState()
    if (chart < 0 || !stage.songKey || !pulse) return heard
    const written = stage.songKey
    const chords = controller.band.chordsFor(stage, chart)
    const fit = chartShift(notes, chords, pulse, beatsPerBar(stage.timeSignature) / (stage.timeSignature.endsWith('/8') ? 3 : 1), this.firstBar(notes, pulse))
    // chordsFor has already moved the chords by the band's own setting.
    const byChart = fit && short(fit.shift + controller.band.settings.transpose)
    const byEar = heard && semitonesBetween(written, heard)
    const shift = heard && heard.confidence > 0.5 ? byEar! : fit && fit.lead > 0.08 ? byChart! : byEar
    if (shift === null) return null
    const key = moveKey(written, shift)
    const agree = byChart === byEar
    return { ...key, name: keyName(key.tonic, key.minor), confidence: agree ? Math.max(0.6, heard!.confidence) : heard && heard.confidence > 0.5 ? heard.confidence * 0.8 : 0.32 }
  }
  /** The first beat 1 sung; what comes before it is the pickup. */
  private firstBar(notes: SungNote[], pulse: Pulse): number {
    const bar = pulse.beat * pulse.perBar
    const first = notes[0].start
    const at = pulse.one + Math.ceil((first - pulse.one) / bar - 0.12) * bar
    // More than a short pickup before it: the song began in the bar before.
    return at - first > bar * 0.6 ? at - bar : at
  }

  /* ---------- the band comes in ---------- */

  private enter(plan: Plan, asked: boolean): void {
    if (this.wanted || this.state.stage === 'joining') return
    const { controller } = this.deps
    const stage = controller.getState()
    if (stage.locked) return
    if (plan.tune) {
      const tune = plan.tune.tune as StageTune
      if (stage.songTitle !== tune.title && !this.deps.putOn(tune, asked)) return
    } else if (stage.songKey && stage.sections.some((s) => s.chords)) {
      this.deps.transpose(short(this.state.key!.tonic - stage.songKey.tonic))
    } else this.hold(this.state.key!)
    void this.deps.output.ensureRunning(false)
    this.wanted = { tune: plan.tune, asked, since: this.deps.clock() }
    this.tryEnter(this.deps.clock())
  }

  /** Once the song is on the stage in its key: the next beat 1 with time to spare. */
  private tryEnter(now: number): void {
    const { wanted, plan } = this
    const { controller, output } = this.deps
    if (!wanted || !plan) return
    if (now - wanted.since > 6) {
      this.wanted = null
      return
    }
    const stage = controller.getState()
    let place: { section: number; bar: number } | null
    let k = Math.ceil((now + NOTICE - plan.one) / plan.bar)
    if (wanted.tune) {
      const tune = wanted.tune.tune as StageTune
      if (stage.songTitle !== tune.title || beatsPerBar(stage.timeSignature) !== tune.perBar) return
      // The church may have its own version of it, in another key.
      const move = short(moveKey(tune.key, wanted.tune.shift).tonic - (stage.songKey ?? tune.key).tonic)
      if (this.shiftNow() !== move) {
        this.deps.transpose(move)
        if (this.shiftNow() !== move) return
      }
      const own = songToStage(tune.song).sections
      const alike = own.length === stage.sections.length && own.every((x, i) => x.bars === stage.sections[i].bars)
      place = alike ? tune.places[k] ?? null : this.along(stage.sections, k)
      // The verse is over before the band could come in: the next one.
      if (!place) {
        const end = tune.places[tune.places.length - 1].section + 1
        place = stage.sections[end] ? { section: end, bar: Math.min(k - tune.places.length + 1, stage.sections[end].bars) } : tune.places[0]
      }
      if (k < 0) k = 0
    } else {
      const notes = this.song()
      const first = notes.length && this.lastPulse ? this.firstBar(notes, this.lastPulse.pulse) : plan.one
      place = this.along(stage.sections, Math.round((plan.one + k * plan.bar - first) / plan.bar))
    }
    const at = plan.one + k * plan.bar
    this.wanted = null
    this.tune = wanted.tune
    this.home = Math.round(plan.bpm)
    this.lastEnergy = at + 8
    this.counted = now
    this.beats = []
    this.n = 0
    // What was sung before the band came in already says how the singer moves. The band's first beat is number 1.
    const compound = stage.timeSignature.endsWith('/8')
    const beat = plan.bar / beatsPerBar(stage.timeSignature)
    this.lag = 0
    this.marks = wanted.tune
      ? wanted.tune.pairs.map((p) => ({ n: 1 + p.at - k * beatsPerBar(stage.timeSignature), t: p.note.start }))
      : this.song().slice(-16).flatMap((n) => {
        const x = (n.start - at) / beat
        const on = compound ? Math.round(x) : Math.round(x * 2) / 2
        return Math.abs(x - on) < 0.2 ? [{ n: 1 + on, t: n.start }] : []
      })
    controller.join({ type: 'join', index: place.section, bar: place.bar, bpm: plan.bpm }, () => this.bandTime(at))
    if (controller.getState().transport !== 'playing') return
    this.set({ stage: 'joining', comesIn: at })
  }

  /** So many bars into the song, its introduction left out. */
  private along(sections: readonly { name: string; bars: number }[], bar: number): { section: number; bar: number } {
    let section = Math.max(0, sections.findIndex((x) => !/^(intro|count)/i.test(x.name)))
    let left = Math.max(0, bar)
    while (sections[section + 1] && left >= sections[section].bars) left -= sections[section++].bars
    return { section, bar: Math.min(left + 1, sections[section].bars) }
  }

  /** What the band's clock must say for a sound to be heard at `t`. */
  private bandTime(t: number): number {
    const { output, clock } = this.deps
    return output.now() + (t - clock()) - output.outputLatency
  }

  /* ---------- together ---------- */

  private joined(): void {
    const { controller, clock } = this.deps
    this.home = controller.getState().bpm
    this.counted = clock()
    this.lastEnergy = clock() + 8
    this.set({ stage: 'together', song: controller.getState().songTitle, comesIn: null })
  }

  private onBeat(b: HandBeat | null): void {
    if (!b || this.state.stage === 'off' || b.countIn) return
    const { output, clock } = this.deps
    const t = clock() + (b.time - output.now()) + output.outputLatency
    this.beats.push({ n: ++this.n, t, length: b.length, beat: b.beat })
    if (this.beats.length > 80) this.beats.shift()
    // The band is still working this beat out: what changes now would be lost.
    if (b.beat === 1) queueMicrotask(() => this.state.stage !== 'off' && this.steer(b, t))
  }

  /** Where the band was at a moment: beats since it came in, and from the top of its bar. */
  private bandAt(t: number): { n: number; beat: number } | null {
    for (let i = this.beats.length - 1; i >= 0; i--) {
      const b = this.beats[i]
      if (b.t > t) continue
      const length = this.beats[i + 1] ? this.beats[i + 1].t - b.t : b.length
      const past = (t - b.t) / length
      return past > 1.5 ? null : { n: b.n + past, beat: b.beat - 1 + past }
    }
    return null
  }

  private follow(now: number): void {
    if (this.state.stage === 'joining' && now >= (this.state.comesIn ?? 0)) this.set({ stage: 'together', comesIn: null })
    const { effort, pitch } = this.ear
    if (effort !== null && pitch !== null) this.loud.push({ t: now, v: effort })
    if (now - this.lastLook < 0.4) return
    this.lastLook = now
    const notes = this.ear.notes.filter((n) => n.start > this.counted && now - n.start > 0.2)
    const recent = this.ear.notes.filter((n) => n.start >= this.since && n.start > now - 14)
    const stage = this.deps.controller.getState()
    const compound = stage.timeSignature.endsWith('/8')
    const perBar = beatsPerBar(stage.timeSignature)
    const found = this.tune && recent.length >= 6 ? findTune(recent.slice(-14), [this.tune.tune], false) : null
    if (found && found.stray < 0.3) this.known = found
    if (notes.length) {
      this.counted = notes[notes.length - 1].start
      for (const n of notes) {
        const band = this.bandAt(n.start)
        if (!band) continue
        const pair = found?.pairs.find((p) => p.note === n)
        // The tune says which beat this note belongs to; otherwise it is the nearest one.
        const by = pair && found!.stray < 0.3 ? this.lag + wrap(band.beat - pair.at - this.lag, perBar) : this.lag + wrap(band.beat - this.lag, compound ? 1 : 0.5)
        if (Math.abs(by - this.lag) < (pair ? 0.6 : 0.2)) this.marks.push({ n: band.n - by, t: n.start })
      }
      this.marks = this.marks.slice(-24)
    }
    this.watchKey(recent, found)
  }

  /** Once a bar: a little earlier or later, a little faster or slower, softer or stronger. */
  private steer(b: HandBeat, t: number): void {
    const { controller, clock } = this.deps
    const now = clock()
    const stage = controller.getState()
    if (stage.locked || stage.transport !== 'playing') return
    if (this.choices.beat && now > this.handUntil) {
      // In 6/8 the band counts three beats to a pulse.
      const per = b.compound ? 3 : 1
      const nudge = stayTogether(this.marks, { n: this.n, t, bpm: stage.bpm * per, perBar: b.perBar, home: this.home * per })
      if (nudge) {
        // As it will be when this is put right.
        this.lag = (nudge.behind - nudge.lean) / b.length
        controller.lean(nudge.lean)
        const bpm = nudge.bpm === null ? stage.bpm : Math.round(nudge.bpm / per)
        if (bpm !== stage.bpm) controller.dispatchAsAi({ type: 'set-bpm', bpm })
      }
      this.state = { ...this.state, apart: nudge?.behind ?? null }
    }
    this.state = { ...this.state, bpm: controller.getState().bpm, beatSure: 1 }
    if (this.choices.energy) this.swell(now)
  }

  private swell(now: number): void {
    this.loud = this.loud.filter((l) => now - l.t < 6)
    if (this.loud.length < 20 || now < this.lastEnergy) return
    const { controller } = this.deps
    const stage = controller.getState()
    const effort = this.loud.reduce((s, l) => s + l.v, 0) / this.loud.length
    const wants = 1 + Math.round(effort * 4)
    if (Math.abs(wants - stage.targetIntensity) < 2) return
    controller.dispatchAsAi({ type: wants > stage.targetIntensity ? 'build' : 'bring-down' })
    this.lastEnergy = now + 9
  }

  /** The singer went up a key: offered, never done unasked. */
  private watchKey(notes: SungNote[], found: FoundTune | null): void {
    const { controller } = this.deps
    const stage = controller.getState()
    if (notes.length < 9) return
    let away: number | null = null
    if (this.tune) {
      if (found && found.score > 12 && found.stray < 0.3) away = short(moveKey(this.tune.tune.key, found.shift).tonic - (stage.songKey ?? this.tune.tune.key).tonic - this.shiftNow() - (stage.director?.shift ?? 0))
    } else {
      const home = this.pedalKey ?? (stage.songKey && moveKey(stage.songKey, this.shiftNow() + (stage.director?.shift ?? 0)))
      const heard = melodyKey(notes.slice(-16))
      if (home && heard && heard.confidence > 0.55) away = semitonesBetween(home, heard)
    }
    if (away === null) return
    const v = this.keyVotes
    this.keyVotes = away !== 0 && v.shift === away ? { shift: away, n: v.n + 1 } : { shift: away, n: 0 }
    const at = this.pedalKey ?? (stage.songKey && moveKey(stage.songKey, this.shiftNow() + (stage.director?.shift ?? 0)))
    if (!at) return
    const name = (by: number): string => { const k = moveKey(at, by); return keyName(k.tonic, k.minor) }
    const offer = this.keyVotes.n >= 5 ? { shift: away, name: name(away) } : null
    if (offer?.shift !== this.state.offer?.shift) this.set({ offer })
    this.state = { ...this.state, key: { ...at, name: name(0), sure: 1 } }
  }
}
