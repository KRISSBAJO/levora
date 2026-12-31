import {playDirector,replacesKit} from './directorPlayer'
import {isolated} from '../live/director'
import {playScore,trackGain} from './songScore'
import {themes} from './carolThemes'
import {accents,type Accent} from './sessionMix'
import type { TimeSignature } from '@shared/types'
import { beatMs, beatsPerBar, initialLiveState, liveReducer, padKey, type LiveAction, type LiveState } from '../live/stageLogic'
import { BandPlayer } from './bandPlayer'
import type { BassNoteSpec } from './bassVoice'
import type { KeysNoteSpec } from './keysVoice'
import type { OrganNoteSpec } from './organVoice'
import type { PercHitSpec } from './percVoice'
import type { SignatureNoteSpec } from './signatureVoice'
import { isUnpitched } from '@shared/band/signature'
import { GroovePlayer, upcoming, type GrooveSource } from './grooveEngine'
import { BeatScheduler } from './scheduler'
import type { DrumSound } from './synthKit'
import { createTickSource, type TickSource } from './timer'
import { detectKey } from '@shared/band/coordination'
import { moveKey, sameKey, type SongKey } from '@shared/band/flow'
import { parseChordLine } from '@shared/band/harmony'
import type { HandBeat } from './handRig'
import { isCompound } from '@shared/groove'

/** What the controller needs from the audio engine; a fake in tests. */
export interface PerformanceOutput {
  now(): number
  readonly outputLatency: number
  ensureRunning(): Promise<void>
  idle(): void
  trigger(sound: DrumSound, time: number, opts: { velocity: number; bus: 'drums' | 'click' }): void
  stopAll(fadeSeconds?: number,at?:number): void
  panic(): void
  onReset(listener: (now: number) => void): () => void
  /** The virtual bass guitar (absent in tests that only need drums). */
  featureLead?(on:boolean,time:number):void
  playAccent?(note:Accent,time:number,length:number):void
  playBass?(note: BassNoteSpec, time: number): void
  /** The virtual keyboard. */
  playKeys?(note: KeysNoteSpec, time: number): void
  /** The virtual organ and its rotary speaker. */
  playOrgan?(note: OrganNoteSpec, time: number): void
  setRotary?(speed: 'slow' | 'fast' | 'off', time: number): void
  /** The virtual percussionist's hand drums. */
  playPerc?(hit: PercHitSpec, time: number): void
  /** Levora's own instruments. */
  playSignature?(note: SignatureNoteSpec, time: number): void
  /** Holds a soft chord with no beat from `at`, or lets it go. */
  holdPad?(key: SongKey | null, at: number, fade: number): void
  /** Fades out one musician's sounds at once. */
  silence?(group: string): void
}

export interface PerformanceStats {
  beats: number
  lateBeats: number
  startedAt: number | null
}

/** State the operator changes that should show immediately, not on the next beat. */
const INSTANT_KEYS = [
  'pad',
  'onward',
  'director',
  'nextSection',
  'called',
  'tag',
  'nextFeel',
  'queuedEvent',
  'targetIntensity',
  'repeat',
  'locked',
  'bpm',
  'countInBars',
  'taps'
] as const satisfies readonly (keyof LiveState)[]

/** How long after Play the first beat sounds: enough to schedule it cleanly. */
const START_DELAY = 0.06

/**
 * Runs a performance: owns the musical state, drives the beat scheduler and
 * tells the engine what to play.
 *
 * There are two copies of the state:
 * - `state` is authoritative and runs slightly ahead, because each beat is
 *   worked out when it is scheduled (up to the lookahead before it sounds).
 * - `display` is what the screen shows. It is updated when each beat is
 *   actually heard, so the beat counter matches the sound, while operator
 *   actions (queueing a fill, locking) show at once.
 *
 * The controller lives for the whole app session, so changing screens never
 * interrupts the music.
 */
export class PerformanceController {
  private state: LiveState
  private display: LiveState
  private listeners = new Set<() => void>()
  private pending = new Set<ReturnType<typeof setTimeout>>()
  private scheduler: BeatScheduler
  private firstBeat = true
  private prevBeatState: LiveState | null = null
  private startToken = 0
  private metronome = false
  /** The drummer. Its groove source and randomness can be replaced (tests, the groove library). */
  readonly groove = new GroovePlayer()
  /** Pattern at the speakers, separate from the scheduler's lookahead. */
  private audible: GroovePlayer['current'] = null
  displayedPattern() {
    if (this.display.transport === 'playing' && this.audible) return this.audible
    const next = this.upcoming()
    return next && { ...next, startBar: 1 }
  }
  /** The rest of the band, on the same clock as the drummer. */
  readonly band = new BandPlayer()
  melodyGuide = true
  private offReset: () => void
  readonly stats: PerformanceStats = { beats: 0, lateBeats: 0, startedAt: null }

  constructor(
    private readonly output: PerformanceOutput,
    init: { bpm: number; timeSignature: TimeSignature },
    ticks: TickSource = createTickSource()
  ) {
    this.state = initialLiveState(init)
    this.display = this.state
    this.band.onSilence = (m) => output.silence?.(m === 'percussion' ? 'hand' : m)
    this.scheduler = new BeatScheduler({
      now: () => output.now(),
      ticks,
      onBeat: (beat) => this.onBeat(beat.time, beat.late)
    })
    // The device was rebuilt and its clock restarted: keep the music going from here.
    this.offReset = output.onReset((now) => {
      if (this.scheduler.isRunning) this.scheduler.rebase(now + START_DELAY)
      if (this.state.pad) this.output.holdPad?.(this.sounding(this.state.pad), now, 1)
    })
  }

  /* ---------- store interface (useSyncExternalStore) ---------- */

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  getSnapshot = (): LiveState => this.display

  /** Authoritative state (ahead of the display by up to the lookahead). */
  getState(): LiveState {
    return this.state
  }

  private publish(next: LiveState): void {
    this.display = next
    for (const l of this.listeners) l()
  }

  private clocks = new Set<(beat: HandBeat | null) => void>()
  /** Each beat a little before it is heard, for anything that plays along; null when the music stops. */
  onClock(listener: (beat: HandBeat | null) => void): () => void {
    this.clocks.add(listener)
    return () => this.clocks.delete(listener)
  }
  private tellClock(beat: HandBeat | null): void {
    for (const l of this.clocks) l(beat)
  }

  /** Told when a song follows on by itself: first as it is worked out, then as it is heard. */
  private followers = new Set<(when: 'ready' | 'heard') => void>()
  onFollow(listener: (when: 'ready' | 'heard') => void): () => void {
    this.followers.add(listener)
    return () => this.followers.delete(listener)
  }
  private tellFollowers(when: 'ready' | 'heard'): void {
    for (const l of this.followers) l(when)
  }

  /** A written key as the band sounds it, after the operator's transposition. */
  sounding(key: SongKey): SongKey {
    return moveKey(key, this.band.settings.transpose)
  }

  /** The key a pad would hold now. Free play has none of its own, but the band's chords do. */
  padKey(state: LiveState): SongKey {
    const heard = state.songKey ? null : detectKey(parseChordLine(this.band.settings.vamp).flat())
    return heard ? moveKey({ tonic: heard.tonic, minor: heard.minor }, state.director?.shift ?? 0) : padKey(state)
  }
  private homed(before: LiveState, state: LiveState): LiveState {
    return state.pad && !before.pad && !state.songKey ? { ...state, pad: this.padKey(state) } : state
  }

  /** Makes the pad follow the state. `before` is the state it last followed. */
  private syncPad(before: LiveState, at: number): void {
    const { pad, transport } = this.state
    if (sameKey(before.pad, pad)) return
    if (!pad) return this.output.holdPad?.(null, at, transport === 'playing' ? 4 : 2.5)
    // Coming in under a last chord; into a new key soon enough to count in; or, with time to talk, later and slowly.
    const [wait, fade] = !before.pad ? [0, 1.6] : transport === 'count-in' ? [0, 1.2] : before.transport === 'playing' ? [6, 5] : [0, 3]
    this.output.holdPad?.(this.sounding(pad), at + wait, fade)
  }

  setMetronome(on: boolean): void {
    this.metronome = on
  }

  /** Where grooves come from. A change is heard from the next downbeat. */
  setGrooveSource(source: GrooveSource): void {
    this.groove.source = source
  }

  setPlayIntro(on: boolean): void {
    this.groove.playIntro = on
  }

  /** Groove and part of the next bar, as the operator sees the state now. */
  upcoming(): ReturnType<typeof upcoming> {
    return upcoming(this.display, this.groove.source, this.groove.playIntro)
  }

  /** How the last performance stopped: the operator's Stop or Panic, or null (the song's own ending). */
  lastStop: 'stop' | 'panic' | null = null

  /* ---------- operator actions ---------- */

  private actionListeners = new Set<(action: LiveAction, by: 'operator' | 'ai') => void>()
  private by: 'operator' | 'ai' = 'operator'

  /** Every action that changed the stage, and who made it. */
  onAction(listener: (action: LiveAction, by: 'operator' | 'ai') => void): () => void {
    this.actionListeners.add(listener)
    return () => this.actionListeners.delete(listener)
  }

  /** The AI drummer's own changes go through here, so they are never mistaken for the operator's. */
  dispatchAsAi(action: LiveAction): void {
    this.by = 'ai'
    try {
      this.dispatch(action)
    } finally {
      this.by = 'operator'
    }
  }

  dispatch = (action: LiveAction): void => {
    const before = this.state
    this.state = this.homed(before, liveReducer(before, action))
    if (this.state === before) return
    if(action.type==='direct'&&action.command.when==='now'&&!this.state.director?.pending){
      this.band.liveShift=this.state.director?.shift??0
      this.output.featureLead?.(['sax','flute','bells'].includes(this.state.director?.active?.cue??''),this.output.now())
      if(this.state.director?.active!==before.director?.active&&!this.firstBeat)
        playDirector(this.output,this.band,this.state,this.output.now()+.005,beatMs(this.state)/1000,
          this.groove.current?trackGain(this.groove.current.groove,this.state.sectionIndex,'kit'):1,true)
    }
    const by = this.by
    for (const l of this.actionListeners) l(action, by)

    switch (action.type) {
      case 'play':
      case 'join':
      case 'count-in':
        if (before.transport === 'stopped') {
          this.lastStop = null
          this.start()
        }
        this.syncPad(before, this.output.now())
        this.publish(this.state)
        return
      case 'stop':
        this.lastStop = 'stop'
        this.halt(false)
        this.publish(this.state)
        return
      case 'panic':
        this.lastStop = 'panic'
        this.halt(true)
        this.publish(this.state)
        return
      case 'pad':
      case 'load-song':
        if (this.state.pad) {
          const from = before
          void this.output.ensureRunning().then(() => { if (this.state.pad) this.syncPad(from, this.output.now()) })
        } else if (before.pad) {
          this.syncPad(before, this.output.now())
          if (this.state.transport === 'stopped') this.output.idle()
        }
        // falls through
      default: {
        const instant: Partial<LiveState> = {}
        for (const k of INSTANT_KEYS) (instant as Record<string, unknown>)[k] = this.state[k]
        // Choosing a feel while stopped changes it outright.
        if (this.state.transport === 'stopped') this.publish(this.state)
        else this.publish({ ...this.display, ...instant })
      }
    }
  }

  private entrance: (() => number) | null = null
  /** Brings the band in at a bar, its first beat at the engine time `when` gives. A moment already gone is caught up in silence. */
  join(action: Extract<LiveAction, { type: 'join' }>, when: () => number): void {
    this.entrance = when
    this.dispatchAsAi(action)
    this.entrance = null
  }

  private owed = 0
  /** Lets the next beats come this much later (or sooner) in all, a little each, to stay with a singer. */
  lean(seconds: number): void {
    this.owed = seconds
  }

  private start(): void {
    const when = this.entrance
    this.owed = 0
    const token = ++this.startToken
    this.firstBeat = true
    this.prevBeatState = null
    this.groove.reset()
    this.band.reset()
    this.stats.startedAt = Date.now()
    void this.output.ensureRunning().then(() => {
      // Stopped again while the device was starting.
      if (token !== this.startToken || this.state.transport === 'stopped') return
      this.scheduler.start(when ? when() : this.output.now() + START_DELAY)
    })
  }

  /** The app is about to be busy: the band's next notes are booked first. */
  bookAhead(seconds: number): void {
    this.scheduler.bookAhead(seconds)
  }

  private halt(panic: boolean): void {
    this.audible = null
    this.output.featureLead?.(false,this.output.now())
    this.band.liveShift=0
    this.startToken++
    this.scheduler.stop()
    for (const t of this.pending) clearTimeout(t)
    this.pending.clear()
    this.tellClock(null)
    if (panic) this.output.panic()
    else this.output.stopAll()
    this.output.idle()
    this.stats.startedAt = null
  }

  /* ---------- the beat ---------- */

  private onBeat(time: number, late: boolean): number | null {
    const before = this.state
    if (this.firstBeat) {
      this.firstBeat = false
    } else {
      this.state = this.homed(before, liveReducer(before, { type: 'tick' }))
    }
    const state = this.state
    const followed = state.songNo !== before.songNo
    if (followed) {
      // Another song: the band starts afresh. A drummer already filling into it keeps their place.
      this.band.reset()
      if (state.transport !== 'playing') this.groove.reset()
      this.tellFollowers('ready')
    }
    this.syncPad(before, time)
    this.band.liveShift=state.director?.shift??0
    this.output.featureLead?.(['sax','flute','bells'].includes(state.director?.active?.cue??''),time)

    if (state.transport === 'stopped') {
      // The ending has finished. Let the last crash ring; just stop scheduling.
      this.showAt(time, state, followed)
      if (!state.pad) this.output.idle()
      this.stats.startedAt = null
      this.tellClock(null)
      return null
    }

    if (!late && this.clocks.size) {
      const perBar = beatsPerBar(state.timeSignature)
      this.tellClock({
        time, length: beatMs(state) / 1000, perBar, compound: isCompound(state.timeSignature),
        // A count-in counts its beats straight through.
        bar: state.bar, beat: ((state.beat - 1) % perBar) + 1, countIn: state.transport === 'count-in'
      })
    }

    // Worked out even for a late beat, so the drummer keeps its place in the bar.
    const hits = this.groove.hitsForBeat(this.prevBeatState, state, { metronome: this.metronome })
    const now = this.groove.current
    const shown: LiveState = now
      ? { ...state, grooveName: now.groove.name, part: now.part }
      : state.transport === 'count-in'
        ? { ...state, part: null }
        : state
    this.state = shown
    if (late) {
      this.stats.lateBeats++
    } else {
      this.stats.beats++
      const length = beatMs(state) / 1000
      const drumGain=now?trackGain(now.groove,state.sectionIndex,'kit'):1
      const solo=isolated(state.director?.active?.cue)
      for (const hit of hits) {
        if(hit.bus==='drums'&&(!drumGain||solo||replacesKit(state)))continue
        this.output.trigger(hit.sound, time + hit.at * length + (hit.shift ?? 0), { velocity: hit.bus==='click'?hit.velocity:Math.min(1,hit.velocity*drumGain), bus: hit.bus })
      }
      if (!solo&&(this.output.playBass || this.output.playKeys || this.output.playOrgan || this.output.playPerc)) {
        scheduleBand(this.output, this.band, state, now, time, length, this.melodyGuide)
      }
      playDirector(this.output,this.band,state,time,length,drumGain)
    }
    this.prevBeatState = shown
    this.showAt(time, shown, followed)
    const length = beatMs(state) / 1000
    // Never more than anyone would feel as a stumble.
    const give = Math.max(-0.04 * length, Math.min(0.04 * length, this.owed))
    this.owed -= give
    return length + give
  }

  /** Shows `state` when the beat at `time` reaches the speakers. */
  private showAt(time: number, state: LiveState, followed = false): void {
    const pattern = state.transport === 'playing' ? this.groove.current : null
    const delayMs = (time + this.output.outputLatency - this.output.now()) * 1000
    const apply = (): void => {
      this.audible = pattern
      if (followed) {
        // The song before has ended, for anyone keeping a record, even if the music has not.
        if (state.transport !== 'stopped') this.publish({ ...this.display, transport: 'stopped' })
        this.tellFollowers('heard')
      }
      // Keep anything the operator changed after this beat was scheduled.
      const instant: Partial<LiveState> = {}
      for (const k of INSTANT_KEYS) (instant as Record<string, unknown>)[k] = this.state[k]
      this.publish(state.transport === 'stopped' ? this.state : { ...state, ...instant })
    }
    if (delayMs <= 1) return apply()
    const t = setTimeout(() => {
      this.pending.delete(t)
      apply()
    }, delayMs)
    this.pending.add(t)
  }

  dispose(): void {
    this.halt(false)
    this.offReset()
    this.listeners.clear()
  }
}

export function scheduleBand(output: Partial<PerformanceOutput>, band: BandPlayer, state: LiveState,
  now: Parameters<BandPlayer['notesForBeat']>[1], time: number, length: number, guide?:boolean): void {
  const drawbars = band.settings.organ.drawbars
  const production=band.settings.production && state.transport==='playing' && now && now.groove.fullBand && now.part!=='break'
  const percussionOnly=production && state.sections[state.sectionIndex]?.name==='Percussion'
  const praise=production && band.settings.percussion.ensemble==='nigerian' && state.timeSignature==='4/4'
  const intro=praise && state.sections[state.sectionIndex]?.name==='Intro' && now?.part!=='ending'
  const opening=intro && state.barInSection===1
  const turn=now?.part==='fill'||now?.part==='fillLong'
  const theme=state.transport==='playing' && now && now.part!=='break' && now.part!=='ending' ? themes.get(now.groove.description??'') : undefined
  if(theme && now)playScore(output,band,state,now.groove,time,length,guide)
  if(production && !percussionOnly && now && !opening && !theme){
    const chord=band.chordNow(state)
    if(chord)for(const note of accents(chord,state.beat,state.barInSection,state.intensity,state.feel==='worship',now.part==='ending'))
      if(!praise || !turn || state.beat<3)output.playAccent?.(note,time,length)
  }
  for (const n of band.signatureForBeat(state, now)) {
    if (percussionOnly && !isUnpitched(n.voice)) continue
    output.playSignature?.({ voice: n.voice, midi: n.midi, duration: n.length * length, velocity: n.velocity }, time + n.at * length)
  }
  for (const n of band.notesForBeat(state, now)) {
    if(theme && n.instrument!=='hand')continue
    if(theme && now && n.instrument==='hand'){
      const gain=trackGain(now.groove,state.sectionIndex,'percussion')
      if(gain && state.sections[state.sectionIndex]?.name!=='Intro')
        output.playPerc?.({sound:n.sound,velocity:Math.min(1,n.velocity*gain*.42),pitch:n.pitch,bend:n.bend},time+n.at*length)
      continue
    }
    if(percussionOnly && n.instrument!=='hand')continue
    // Let the drums call, guitar answer and the bass land before the keys.
    if(intro && n.instrument!=='hand' && (state.barInSection<=2 ||
      n.instrument==='organ' || (n.instrument==='keys' && state.barInSection<4)))continue
    if(praise && now?.part!=='ending'){
      if(n.instrument==='organ' && state.intensity<=3 && state.barInSection%2===1)continue
      if(turn && state.beat>=3 && (n.instrument==='keys'||n.instrument==='organ'))continue
    }
    const pocket=praise ? {keys:.012,organ:.018,hand:.003,bass:0}[n.instrument] : 0
    const at = time + n.at * length + pocket
    const duration = ('length' in n ? n.length : 0) * length
    if (n.instrument === 'bass') output.playBass?.({ midi: n.midi, duration, velocity: praise ? n.velocity*0.76 : n.velocity, tone: n.tone, slideFrom: n.slideFrom }, at)
    else if (n.instrument === 'hand') {
      const balance=praise?(n.sound==='talking'?1.14:.8):1
      output.playPerc?.({ sound: n.sound, velocity: Math.min(1,n.velocity*balance), pitch: n.pitch, bend: n.bend }, at)
    }
    else if (n.instrument === 'keys') output.playKeys?.({ midi: n.midi, duration, velocity: praise ? n.velocity*0.83 : n.velocity, voice: n.voice, swell: n.swell }, at)
    else if (n.instrument === 'organ') output.playOrgan?.({ midi: n.midi, duration, velocity: praise ? n.velocity*0.76 : n.velocity, drawbars, swell: n.swell }, at)
  }
  const rotary = band.takeRotary()
  if (rotary) output.setRotary?.(rotary, time)
}
