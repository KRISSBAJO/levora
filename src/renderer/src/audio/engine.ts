import { VoiceRoom, besideBand, costOf } from './voiceRoom'
import {loadStudio,layerFor,drumIndex,sampleNote,type StudioBank} from './studioBank'

import {isSustained,isUnpitched} from '@shared/band/signature'
import {loadSignature,playSignatureNote,type SignatureBank,type SignatureNoteSpec} from './signatureVoice'
import {SessionMix,playAccent,type Accent} from './sessionMix'
import {drumFor} from '@shared/band/percussion'
import type { LatencyMode } from '@shared/types'
import { SampleBank } from './sampleBank'
import { playBassNote, type BassNoteSpec } from './bassVoice'
import { playKeysNote, type KeysNoteSpec, type KeysVoiceHandle } from './keysVoice'
import { barsOf, madeStops } from '@shared/band/stops'
import { playOrganNote, RotarySpeaker, type OrganNoteSpec } from './organVoice'
import { GuitarRig, loadGuitar, type GuitarBank, type GuitarNote } from './guitarRig'
import { SaxRig, loadSax, type SaxBank, type SaxNote } from './saxRig'
import { SOUNDS as SAX_SOUNDS, isTrumpet, type SaxSetup, type WindId } from '@shared/band/sax'
import { TRUMPET_SOUNDS } from '@shared/band/trumpet'
import { SOUNDS as GUITAR_SOUNDS, type GuitarId, type GuitarSetup } from '@shared/band/guitar'
import { HandRig, type HandBeat, type HandSettings, type LayerSetup } from './handRig'
import { loadConcert, type ConcertBank } from './concertGrand'
import { readyTake, type OwnSound, type ReadyTake } from './ownSound'
import { isSynth } from '@shared/band/synthPatches'
import { synthReady, type SynthNote } from './synthVoice'
import { amount, keyUp, loadTouch, pedalNoise, stringUp, type Noise } from './concertTouch'
import { HoldPad } from './holdPad'
import { busy } from './busy'
import type { SongKey } from '@shared/band/flow'
import { playLiveNote, ring, type LiveVoice } from './liveVoice'
import { holds, type HandSound, type Held } from '@shared/band/handKeys'
import { fit, onSample, placeAt } from './lightHit'
import { playPercHit, prepareTalkingDrum, type PercHitSpec } from './percVoice'
import { MixerGraph, type MixerLevels } from './mixerGraph'
import { channelOf, defaultMixer, DEFAULT_ROUTING, type MixerSettings, type OutputPlan, type RoutingSettings } from '@shared/mixer'
import { DRUM_SOUNDS, isClick, renderSound, type DrumSound } from './synthKit'
import {
  CHOKE_GROUPS,
  builtInKit,
  kitSampleIds,
  pickLayer,
  semitonesToRate,
  type Kit
} from '@shared/kit'

export interface KitLoadResult {
  loaded: number
  failed: { sampleId: string; error: string }[]
}

const synthKey = (sound: DrumSound): string => `synth:${sound}`

export type EngineState = 'unavailable' | 'idle' | 'running' | 'suspended' | 'recovering' | 'error'

export interface EngineStatus {
  studio?: 'loading'|'ready'|'fallback'
  state: EngineState
  sampleRate: number
  /** Device + browser output latency, ms. */
  outputLatencyMs: number
  deviceId: string
  /** Set when the chosen output could not be used. */
  deviceWarning: string | null
  /** Times the engine brought the audio device back after an interruption. */
  recoveries: number
  voices: number
  sampleMemoryBytes: number
  message: string | null
  kitName: string
  kitLoading: boolean
  /** Samples of the active kit that could not be loaded (the built-in sound plays instead). */
  kitErrors: number
  /** Output channels the device offers (2 for most; more for audio interfaces). */
  outputChannels: number
  /** Where the house and musicians' mixes go on this device. */
  outputs: OutputPlan | null
}

export interface OutputDevice {
  deviceId: string
  label: string
}

/** Small sounds of the piano at once. */
const MOST_NOISES = 8

/** Whose rig: the player's own hands, or a part recorded before. */
type HandPlace = 'hand' | 'part'
const AT_REST: HandSettings = { level: 1, knob: 0.7, bend: 0, mod: 0, pedal: 1, lift: 0, strings: 0.5, noise: 0.5, echo: 0.375, scene: '', layers: [] }

/** A note the band's keys are about to play, for showing on a keyboard. */
export interface KeyNote {
  midi: number
  /** Milliseconds until it is heard, and how long it lasts. */
  delay: number
  length: number
  /** The tune rather than the chords. */
  melody: boolean
}

interface Voice {
  src: { stop(when?: number): void }
  gain: GainNode
  group?: string
  end: number
}

type SinkContext = AudioContext & { setSinkId?(id: string): Promise<void>; sinkId?: string }

/** A full, warm registration that suits both hands. */

/** A note as a picture of the band needs it: times in milliseconds, from now to when it is heard. */
export interface BandNote { who: 'bass' | 'keys' | 'organ' | 'percussion' | 'guitar' | 'sax' | 'trumpet'; midi: number; velocity: number; delay: number; length: number }

/** The horns played by hand, each on its own channel. */
export type WindName = 'sax' | 'trumpet'
/** `shared`: it plays in the band, in the band's room, rather than alone in its own. */
interface WindSet { setup: SaxSetup; level: number; echo: number; shared?: boolean }
/** The mixer's room comes back quieter than an instrument's own hall. */
const inRoom = (reverb: { on: boolean; amount: number }, shared?: boolean): number => (shared && reverb.on ? Math.min(1, reverb.amount ** 1.4 * 1.3) : 0)

/**
 * Levora's audio output.
 *
 * Signal path: voices → mixer channels (or the click) → master → limiter →
 * outputs → panic gate → device. See MixerGraph. The limiter is a safety net
 * against sudden overloads in a PA system.
 *
 * Timing: everything is scheduled on AudioContext.currentTime, the sound
 * card's own clock. The engine never plays "now"; it plays "at time t",
 * which is what keeps the beat steady when the UI is busy.
 *
 * Reliability:
 * - The audio clock is watched; if the device stalls or the context is lost,
 *   the context is rebuilt and listeners are told so the beat grid can be
 *   moved onto the new clock without losing the musical position.
 * - If the selected output device disappears, playback moves to the system
 *   default instead of stopping.
 * - When Web Audio is unavailable (tests), the engine keeps a wall clock and
 *   stays silent, so everything above it still works.
 */
export class AudioEngine {
  private ctx: SinkContext | null = null
  private stopStemPreview?: () => void
  async stemOutput(stop: () => void) {
    await this.ensureRunning(false)
    if (!this.ctx || !this.graph || this.ctx.state !== 'running') throw Error('Audio device unavailable')
    this.stopStemPreview = stop
    return {ctx:this.ctx, output:this.graph.master, release:()=>{
      if(this.stopStemPreview===stop)this.stopStemPreview=undefined
    }}
  }
  private graph: MixerGraph | null = null
  private mixer: MixerSettings = defaultMixer()
  private routing: RoutingSettings = DEFAULT_ROUTING
  private bpm = 72
  private studio:StudioBank={}
  private studioReady?:Promise<void>
  private studioBytes=0
  async studioSamples(){
    await this.prepareStudio()
    return this.studio
  }
  private prepareStudio(){
    if(!this.studioReady){
      this.setStatus({studio:'loading'})
      this.studioReady=loadStudio().then(bank=>{
        this.studio=bank
        this.studioBytes=Object.values(bank).flat().reduce((n,s)=>n+4*s.buffer.length,0)
        this.setStatus({studio:'ready'})
      }).catch(()=>this.setStatus({studio:'fallback'}))
    }
    return this.studioReady
  }
  private sampled(dest:AudioNode,group:string,name:string,midi:number,velocity:number,start:number,duration:number,slide=0){
    if(!this.ctx)return false
    const h=sampleNote(this.ctx,this.studio,dest,name,midi,velocity,start,duration,slide)
    if(!h)return false
    const voice={...h,group}
    this.voices.add(voice)
    h.src.onended=()=>{this.voices.delete(voice);h.gain.disconnect()}
    return true
  }
  readonly sessionMix=new SessionMix()
  featureLead(on:boolean,time:number){this.sessionMix.feature(on,time)}
  playAccent(note:Accent,time:number,length:number){
    if(!this.ctx||!this.graph)return
    const channel=note.instrument??(note.voice==='guitar'?'guitar':note.midi<62?'trombone':'trumpet')
    let name:string=channel
    if(name==='guitar' && note.duration<=.25)name='muted'
    if(name==='trumpet' && note.duration<=.8){
      const key='horn:'+note.midi
      const hit=this.roundRobin.get(key)??0
      this.roundRobin.set(key,hit+1)
      name=hit%2?'staccato2':'staccato1'
    }
    if(this.sampled(this.sessionMix.input(channel,this.graph.master),note.voice,name,note.midi,note.velocity,time+note.at*length,note.duration*length))return
    const voice=playAccent(this.ctx,this.sessionMix.input(channel,this.graph.master),note,time,length)
    this.voices.add(voice)
    voice.src.onended=()=>{this.voices.delete(voice);voice.gain.disconnect()}
  }
  private voices = new Set<Voice>()
  private listeners = new Set<(s: EngineStatus) => void>()
  private resetListeners = new Set<(now: number) => void>()
  private watchdog: ReturnType<typeof setInterval> | null = null
  private lastClock = { audio: -1, wall: 0 }
  private wantRunning = false
  private masterVolume = 0.8
  private clickVolume = 0.7
  private latencyMode: LatencyMode = 'interactive'
  private rebuildPending = false
  /** Pad and string notes still held, by voice and pitch, so a chord that continues is held rather than played again. */
  private heldKeys = new Map<string, Pick<KeysVoiceHandle, 'releaseAt' | 'end' | 'gain' | 'extend'>>()
  /** The organ's rotary speaker, built with the audio context. */
  private rotary: RotarySpeaker | null = null
  private rotarySpeed: 'slow' | 'fast' | 'off' = 'slow'
  readonly bank = new SampleBank()

  private status: EngineStatus = {
    state: AudioEngine.supported() ? 'idle' : 'unavailable',
    sampleRate: 0,
    outputLatencyMs: 0,
    deviceId: '',
    deviceWarning: null,
    recoveries: 0,
    voices: 0,
    sampleMemoryBytes: 0,
    message: null,
    kitName: builtInKit().name,
    kitLoading: false,
    kitErrors: 0,
    outputChannels: 0,
    outputs: null
  }
  private kit: Kit = builtInKit()
  private roundRobin = new Map<string, number>()
  private kitToken = 0

  static supported(): boolean {
    return typeof window !== 'undefined' && typeof window.AudioContext === 'function'
  }

  constructor() {
    if (typeof navigator !== 'undefined' && navigator.mediaDevices?.addEventListener) {
      navigator.mediaDevices.addEventListener('devicechange', () => void this.checkDevice())
    }
  }

  /* ---------- status ---------- */

  getStatus(): EngineStatus {
    return this.status
  }

  subscribe(listener: (s: EngineStatus) => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  /** Called with the new clock time when the audio context had to be rebuilt. */
  onReset(listener: (now: number) => void): () => void {
    this.resetListeners.add(listener)
    return () => this.resetListeners.delete(listener)
  }

  private setStatus(patch: Partial<EngineStatus>): void {
    this.status = {
      ...this.status,
      ...patch,
      voices: this.voices.size,
      sampleMemoryBytes: this.bank.stats().bytes+this.studioBytes
    }
    for (const l of this.listeners) l(this.status)
  }

  /* ---------- lifecycle ---------- */

  /** Current time on the audio clock, seconds. */
  now(): number {
    return this.ctx ? this.ctx.currentTime : performance.now() / 1000
  }

  /** When a moment on the audio clock is heard, on the performance.now() clock, ms. */
  heardAt(time: number): number {
    const s = this.ctx?.getOutputTimestamp?.()
    if (s?.performanceTime && s.contextTime !== undefined) return s.performanceTime + (time - s.contextTime) * 1000
    return performance.now() + (time - this.now() + this.outputLatency) * 1000
  }

  /** Seconds between scheduling a sound and hearing it. */
  get outputLatency(): number {
    if (!this.ctx) return 0
    return (this.ctx.outputLatency || 0) + (this.ctx.baseLatency || 0)
  }

  /**
   * Creates the audio context if needed and makes sure it is running.
   * `hold` marks a performance in progress, which turns on recovery.
   */
  async ensureRunning(hold = true): Promise<void> {
    if (hold) this.wantRunning = true
    if (!AudioEngine.supported()) return
    if (!this.ctx || this.ctx.state === 'closed') this.build()
    if (this.ctx && this.ctx.state !== 'running') {
      try {
        await this.ctx.resume()
      } catch (err) {
        this.setStatus({ state: 'error', message: `Audio device could not start: ${(err as Error).message}` })
      }
    }
    await this.prepareStudio()
    this.startWatchdog()
    this.refreshStatus()
  }

  /** The performance has stopped: the device may idle, and pending changes apply. */
  idle(): void {
    this.wantRunning = false
    if (this.rebuildPending) {
      this.rebuildPending = false
      this.rebuild(false)
    }
  }

  private build(): void {
    // Twice the usual step: the same delay at the speakers, for about half the work of getting there.
    // A full band is hundreds of small parts, and visiting each one is most of what it costs.
    const wanted: AudioContextOptions & { renderSizeHint: number } = { latencyHint: this.latencyMode, renderSizeHint: 256 }
    const ctx = new AudioContext(wanted) as SinkContext
    const graph = new MixerGraph(ctx, { master: this.masterVolume, click: this.clickVolume })
    graph.applyMixer(this.mixer)
    graph.applyRouting(this.routing)
    graph.setTempo(this.bpm)

    ctx.onstatechange = () => this.onStateChange()
    prepareTalkingDrum(ctx)
    void this.prepareStudio()
    void this.signatureReady()
    this.ctx = ctx
    this.graph = graph
    this.sessionMix.clear()
    this.rotary = null
    this.pad = null
    this.rigs = {}
    this.guitar = null
    this.winds = {}
    this.lastClock = { audio: -1, wall: performance.now() }

    if (!this.bank.has(synthKey('kick'))) {
      for (const sound of DRUM_SOUNDS) {
        this.bank.add(
          synthKey(sound),
          renderSound(sound, ctx.sampleRate, (ch, len, rate) => ctx.createBuffer(ch, len, rate)),
          { pinned: true }
        )
      }
    }
    if (this.status.deviceId) void this.applySink(this.status.deviceId)
    this.refreshStatus()
  }

  /** Throws away the audio context and builds a new one. */
  private rebuild(recovering: boolean): void {
    this.stopStemPreview?.()
    this.keysStopped()
    const old = this.ctx
    this.voices.clear()
    this.heldKeys.clear()
    this.ctx = null
    if (old) {
      old.onstatechange = null
      void old.close().catch(() => {})
    }
    if (!AudioEngine.supported()) return
    this.build()
    if (recovering) {
      this.setStatus({ recoveries: this.status.recoveries + 1, state: 'recovering' })
      void this.ctx!.resume().then(() => {
        this.refreshStatus()
        const now = this.now()
        for (const l of this.resetListeners) l(now)
      })
    }
  }

  private onStateChange(): void {
    const ctx = this.ctx
    if (!ctx) return
    if (this.wantRunning && ctx.state !== 'running' && ctx.state !== 'closed') {
      // The OS or another app took the device (call, sleep, Bluetooth switch).
      this.setStatus({ state: 'recovering' })
      setTimeout(() => {
        if (this.ctx === ctx && this.wantRunning && ctx.state !== 'running') {
          void ctx.resume().then(
            () => this.setStatus({ recoveries: this.status.recoveries + 1 }),
            () => this.rebuild(true)
          )
        }
      }, 250)
    }
    if (this.wantRunning && ctx.state === 'closed') this.rebuild(true)
    this.refreshStatus()
  }

  /** Detects a frozen audio clock (device hang) and rebuilds. */
  private startWatchdog(): void {
    if (this.watchdog) return
    this.watchdog = setInterval(() => {
      const ctx = this.ctx
      if (!ctx || !this.wantRunning || ctx.state !== 'running') {
        this.lastClock = { audio: -1, wall: performance.now() }
        return
      }
      const wall = performance.now()
      if (ctx.currentTime !== this.lastClock.audio) {
        this.lastClock = { audio: ctx.currentTime, wall }
      } else if (wall - this.lastClock.wall > 1500) {
        this.lastClock = { audio: -1, wall }
        this.rebuild(true)
      }
      this.pruneVoices()
      this.watchSound(ctx)
    }, 500)
  }

  private strainWatchers = new Set<() => void>()
  /** Called when the computer could not keep up with the sound, so pictures can give way. */
  onStrain(listener: () => void): () => void {
    this.strainWatchers.add(listener)
    return () => this.strainWatchers.delete(listener)
  }
  private gaps = { ctx: null as AudioContext | null, seen: 0, calm: 0, rest: 0 }
  /** When the sound card had to wait for sound, notes played by hand make room before it is heard again. */
  private watchSound(ctx: AudioContext): void {
    let band = 0
    for (const v of this.voices) if (v.group !== 'hand-keys' && v.group !== 'part-keys') band++
    this.room.share(besideBand(band))
    const seen = (ctx as { playbackStats?: { underrunEvents: number } }).playbackStats?.underrunEvents
    if (seen === undefined) return
    const g = this.gaps
    if (g.ctx === ctx && seen > g.seen) {
      for (const l of this.strainWatchers) l()
      this.room.tighten()
      g.calm = 0
    } else if (++g.calm > 20) this.room.ease()
    g.ctx = ctx
    g.seen = seen
    // Back only after ten quiet seconds, so they do not come and go with every bar.
    g.rest = this.room.tight ? 20 : Math.max(0, g.rest - 1)
    for (const rig of Object.values(this.rigs)) rig.spare(g.rest > 0)
  }

  private refreshStatus(): void {
    const ctx = this.ctx
    if (!ctx) return this.setStatus({})
    const state: EngineState =
      ctx.state === 'running' ? 'running' : ctx.state === 'suspended' ? (this.wantRunning ? 'recovering' : 'suspended') : 'idle'
    this.graph?.refreshDevice()
    this.setStatus({
      state,
      outputChannels: ctx.destination.maxChannelCount || 2,
      outputs: this.graph?.plan ?? null,
      sampleRate: ctx.sampleRate,
      outputLatencyMs: Math.round(this.outputLatency * 1000),
      message: state === 'running' ? null : this.status.message
    })
  }

  /* ---------- playing ---------- */

  /**
   * Schedules a sound at an exact audio-clock time. For kit instruments the
   * active kit decides the sample (velocity layer, then round-robin), tuning,
   * level, pan and decay; with no sample assigned the built-in sound plays.
   */
  private visuals = new Set<(sound: DrumSound | null, delay: number, velocity: number) => void>()
  onDrumHit(listener: (sound: DrumSound | null, delay: number, velocity: number) => void): () => void {
    this.visuals.add(listener)
    return () => this.visuals.delete(listener)
  }

  private keyWatchers = new Set<(note: KeyNote | null) => void>()
  /** Reports each keyboard note the band plays; null when everything stops. */
  onKeyNote(listener: (note: KeyNote | null) => void): () => void {
    this.keyWatchers.add(listener)
    return () => this.keyWatchers.delete(listener)
  }
  private showKey(midi: number, time: number, duration: number, melody = false): void {
    if (!this.ctx || !this.keyWatchers.size) return
    const delay = Math.max(0, (time - this.ctx.currentTime + (this.ctx.outputLatency || 0)) * 1000)
    for (const l of this.keyWatchers) l({ midi, delay, length: duration * 1000, melody })
  }
  private bandWatchers = new Set<(note: BandNote | null) => void>()
  /** Reports each note of the band and its guests, for pictures that move with them; null when everything stops. */
  onBandNote(listener: (note: BandNote | null) => void): () => void {
    this.bandWatchers.add(listener)
    return () => this.bandWatchers.delete(listener)
  }
  private showBand(who: BandNote['who'], midi: number, velocity: number, delay: number, length: number): void {
    if (!this.ctx || !this.bandWatchers.size) return
    const wait = Math.max(0, delay + (this.ctx.outputLatency || 0)) * 1000
    for (const l of this.bandWatchers) l({ who, midi, velocity, delay: wait, length: length * 1000 })
  }
  private files = new Set<HTMLAudioElement>()
  /** A recording ready to play into the house. Stop and Panic pause it. */
  async hearFile(data: Blob): Promise<HTMLAudioElement | null> {
    await this.ensureRunning(false)
    const { ctx, graph } = this
    if (!ctx || !graph || ctx.state === 'closed') return null
    const el = new Audio(URL.createObjectURL(data))
    // A fresh recording does not say how long it is until it has been read to its end.
    await new Promise<void>((done, fail) => {
      el.onerror = () => fail(Error('unreadable'))
      el.onloadedmetadata = () => {
        if (Number.isFinite(el.duration)) return done()
        el.onseeked = () => { el.onseeked = () => { el.onseeked = null; done() }; el.currentTime = 0 }
        el.currentTime = 1e7
      }
    })
    ctx.createMediaElementSource(el).connect(graph.master)
    for (const old of this.files) if (old.ended || !old.src) this.files.delete(old)
    this.files.add(el)
    return el
  }
  /** The finished sound as a line to record from. */
  tape(): { stream: MediaStream; level(): number; alive(): boolean; close(): void } | null {
    const { ctx, graph } = this
    if (!ctx || !graph || ctx.state === 'closed') return null
    const out = ctx.createMediaStreamDestination(), meter = ctx.createAnalyser(), heard = new Float32Array(2048)
    graph.tape.connect(out)
    graph.tape.connect(meter)
    return {
      stream: out.stream,
      level: () => { meter.getFloatTimeDomainData(heard); return heard.reduce((m, v) => Math.max(m, Math.abs(v)), 0) },
      alive: () => this.ctx === ctx,
      close: () => { try { graph.tape.disconnect(out); graph.tape.disconnect(meter) } catch { /* the device has changed */ } }
    }
  }
  private keysStopped(): void {
    for (const l of this.bandWatchers) l(null)
    for (const el of this.files) el.pause()
    // Keys let go by Stop or Panic make no sound of their own.
    this.hushed = true
    for (const l of this.keyWatchers) l(null)
    this.hushed = false
  }
  private hushed = false

  /* ---------- keys played by hand ---------- */

  private rigs: Partial<Record<HandPlace, HandRig>> = {}
  /** As last set, so a new audio device starts the same. */
  private sets: Record<HandPlace, HandSettings> = { hand: { ...AT_REST }, part: { ...AT_REST } }

  /** Both players at the keys share it. */
  private room = new VoiceRoom()
  private handRig(ctx: AudioContext, graph: MixerGraph, who: HandPlace = 'hand'): HandRig {
    return (this.rigs[who] ??= new HandRig(ctx, graph.strips.keys.input, graph.strips.organ.input, this.sets[who]))
  }
  /** Ends the reverb and echoes with the notes. The next key builds them again. */
  private endHand(fade?: number): void {
    this.guitar?.close(fade)
    this.guitar = null
    for (const rig of Object.values(this.winds)) rig.close(fade)
    this.winds = {}
    this.endRig('hand', fade)
    this.endRig('part', fade)
  }
  private endRig(who: HandPlace, fade?: number, at?: number): void {
    this.rigs[who]?.close(fade, at)
    delete this.rigs[who]
  }
  private tuneHand(patch: Partial<HandSettings>, who: HandPlace = 'hand'): void {
    Object.assign(this.sets[who], patch)
    this.rigs[who]?.apply(this.sets[who])
  }

  /** Loudness of what is played by hand, 0–1.5, apart from the band. */
  setHandLevel(level: number): void {
    this.tuneHand({ level })
  }
  /** Each layer's loudness, effects and movement. When the scene changes, notes still held keep the sound they had. */
  setHandLayers(layers: LayerSetup[], scene: string): void {
    this.tuneHand({ layers, scene })
  }
  /** The big knob: 0 soft and warm, 1 full and bright. */
  setHandKnob(knob: number): void {
    this.tuneHand({ knob })
  }
  /** Semitones, up or down. */
  setHandBend(bend: number): void {
    this.tuneHand({ bend })
  }
  /** Vibrato, 0–1. The organ's speaker spins up instead. */
  setHandMod(mod: number): void {
    this.tuneHand({ mod })
  }
  /** Seconds between echoes. */
  setHandEcho(echo: number): void {
    this.tuneHand({ echo: Math.max(0.08, Math.min(1.5, echo)) })
  }
  moveHand(beat: HandBeat): void {
    this.rigs.hand?.move(beat)
  }
  restHand(): void {
    this.rigs.hand?.rest()
  }
  /** An expression pedal, 0–1. */
  setHandPedal(pedal: number): void {
    this.tuneHand({ pedal })
  }
  /** How much the concert grand's strings answer each other, and how much of its keys and pedal is heard, 0–1. */
  setHandTouch(strings: number, noise: number): void {
    this.tuneHand({ strings, noise })
  }
  private pedals = 0
  /** The sustain pedal, 0–1. With the concert grand in hand its own sound is heard too. */
  setHandLift(lift: number, grand: boolean): void {
    const was = this.sets.hand.lift
    if (lift === was) return
    this.sets.hand.lift = lift
    this.rigs.hand?.lift(lift)
    if (grand && this.rigs.hand && this.ctx?.state === 'running' && !was !== !lift) this.noise(pedalNoise(lift > 0, this.pedals++ >> 1), this.rigs.hand.body, this.sets.hand.noise)
  }
  private noises = 0
  /** One of the piano's small sounds. Stop and Panic end it like a note. */
  private noise(n: Noise | null, dest: AudioNode, loud: number, delay = 0, done?: () => void): void {
    const ctx = this.ctx
    const gain = n ? n.gain * amount(loud) : 0
    // A whole handful let go together is heard as a few; a computer short of time plays none.
    if (!n || !ctx || !this.touch || this.hushed || gain < 1e-5 || this.noises >= (this.room.tight ? 0 : MOST_NOISES)) return done?.()
    this.noises++
    const src = ctx.createBufferSource()
    src.buffer = this.touch
    src.playbackRate.value = n.rate
    const g = ctx.createGain()
    g.gain.value = gain
    src.connect(g).connect(dest)
    const at = ctx.currentTime + delay
    src.start(at, n.clip[0], n.clip[1])
    const entry: Voice = { src, gain: g, group: 'hand-keys', end: at + n.clip[1] / n.rate }
    this.voices.add(entry)
    src.onended = () => {
      this.noises--
      src.disconnect()
      g.disconnect()
      this.voices.delete(entry)
      done?.()
    }
  }

  /** A part played before, beside whoever is playing now, with sounds and wheels of its own. */
  readonly part = {
    now: (): number => this.now(),
    playHand: (sound: HandSound, midi: number, velocity: number, delay?: number, layer?: number, scene?: string): Held => this.playHand(sound, midi, velocity, delay, layer, scene, 'part'),
    moveHand: (beat: HandBeat): void => this.rigs.part?.move(beat),
    restHand: (): void => this.rigs.part?.rest(),
    tune: (patch: Partial<HandSettings>): void => this.tuneHand(patch, 'part')
  }

  private own: Map<string, ReadyTake[]> = new Map()
  /** The player's own recordings, by sound. */
  setOwnSounds(sounds: readonly OwnSound[]): void {
    if (typeof OfflineAudioContext === 'undefined') return
    const ctx = new OfflineAudioContext(1, 1, 48000)
    const kept = this.ownMade
    this.ownMade = new Map()
    this.own = new Map(sounds.map((s) => {
      const ready = kept.get(s) ?? s.takes.map((t) => readyTake(ctx, t, s.id.startsWith('own:h')))
      this.ownMade.set(s, ready)
      return [s.id, ready]
    }))
  }
  private ownMade = new Map<OwnSound, ReadyTake[]>()

  private pad: HoldPad | null = null
  /** The soft chord held between songs, on the Keys channel; null lets it go. Stop and Panic end it like everything else. */
  holdPad(key: SongKey | null, at: number, fade: number): void {
    if (!this.ctx || !this.graph || this.ctx.state === 'closed') return
    if (key) (this.pad ??= new HoldPad(this.ctx, this.graph.strips.keys.input)).hold(key, at, fade)
    else this.pad?.release(at, fade)
  }

  /* ---------- the guitar ---------- */

  private guitar: GuitarRig | null = null
  private guitarBank: GuitarBank = {}
  private guitarReady: Partial<Record<GuitarId, Promise<boolean>>> = {}
  private guitarSet: { setup: GuitarSetup; level: number; echo: number; shared?: boolean } = { setup: GUITAR_SOUNDS[0].setup, level: 1, echo: 0.4 }
  /** Fetches one guitar's recordings, once. False when they could not be read; asking again tries again. */
  async prepareGuitar(id: GuitarId): Promise<boolean> {
    await this.ensureRunning(false)
    this.guitarRig()
    return (this.guitarReady[id] ??= loadGuitar(id).then(
      (buffer) => { this.guitarBank[id] = buffer; return true },
      () => { delete this.guitarReady[id]; return false }
    ))
  }
  private guitarRig(): GuitarRig | null {
    if (!this.ctx || !this.graph || this.ctx.state === 'closed') return null
    if (this.guitar) return this.guitar
    const { setup, level, echo, shared } = this.guitarSet
    this.graph.shareRoom('guitar', inRoom(setup.pedals.reverb, shared))
    return (this.guitar = new GuitarRig(this.ctx, this.graph.strips.guitar.input, this.guitarBank, setup, level, echo, shared))
  }
  setGuitar(patch: Partial<{ setup: GuitarSetup; level: number; echo: number; shared: boolean }>): void {
    Object.assign(this.guitarSet, patch)
    if (patch.setup) {
      this.guitarSet.shared = !!patch.shared
      this.graph?.shareRoom('guitar', inRoom(patch.setup.pedals.reverb, patch.shared))
      this.guitar?.share(!!patch.shared)
      this.guitar?.apply(patch.setup)
    }
    if (patch.level !== undefined) this.guitar?.setLevel(patch.level)
    if (patch.echo !== undefined) this.guitar?.setEcho(patch.echo)
  }
  /** Plucks a string of the guitar. Panic and Stop silence it like the rest. */
  pluckGuitar(note: GuitarNote): void {
    this.showBand('guitar', note.midi, note.velocity, note.delay ?? 0, 0.6)
    if (this.ctx?.state === 'running') this.guitarRig()?.pluck(note)
    else void this.ensureRunning(false).then(() => { if (this.ctx?.state === 'running') this.guitarRig()?.pluck(note) })
  }
  slideGuitar(string: number, midi: number): void { this.guitar?.slide(string, midi) }
  bendGuitar(string: number, semitones: number): void { this.guitar?.bend(string, semitones) }
  /** Lets one string go quiet, or all of them. */
  hushGuitar(string?: number, delay = 0): void {
    if (string === undefined) this.guitar?.hush()
    else this.guitar?.stop(string, delay)
  }

  /* ---------- the saxophone and the trumpet ---------- */

  private winds: Partial<Record<WindName, SaxRig>> = {}
  private windBank: SaxBank = {}
  private windReady: Partial<Record<WindId, Promise<boolean>>> = {}
  private windSet: Record<WindName, WindSet> = {
    sax: { setup: SAX_SOUNDS[0].setup, level: 1, echo: 0.4 },
    trumpet: { setup: TRUMPET_SOUNDS[0].setup, level: 1, echo: 0.4 }
  }
  /** Fetches one horn's recordings, once. False when they could not be read; asking again tries again. */
  async prepareSax(id: WindId): Promise<boolean> {
    await this.ensureRunning(false)
    this.wind(isTrumpet(id) ? 'trumpet' : 'sax')
    return (this.windReady[id] ??= loadSax(id).then(
      (buffer) => { this.windBank[id] = buffer; return true },
      () => { delete this.windReady[id]; return false }
    ))
  }
  private wind(who: WindName): SaxRig | null {
    if (!this.ctx || !this.graph || this.ctx.state === 'closed') return null
    const here = this.winds[who]
    if (here) return here
    const { setup, level, echo, shared } = this.windSet[who]
    this.graph.shareRoom(who, inRoom(setup.effects.reverb, shared))
    return (this.winds[who] = new SaxRig(this.ctx, this.graph.strips[who].input, this.windBank, setup, level, echo, shared))
  }
  setSax(patch: Partial<WindSet>, who: WindName = 'sax'): void {
    Object.assign(this.windSet[who], patch)
    const rig = this.winds[who]
    if (patch.setup) {
      this.windSet[who].shared = !!patch.shared
      this.graph?.shareRoom(who, inRoom(patch.setup.effects.reverb, patch.shared))
      rig?.share(!!patch.shared)
      rig?.apply(patch.setup)
    }
    if (patch.level !== undefined) rig?.setLevel(patch.level)
    if (patch.echo !== undefined) rig?.setEcho(patch.echo)
  }
  /** Blows a note. Panic and Stop silence it like the rest. */
  playSax(note: SaxNote, who: WindName = 'sax'): void {
    this.showBand(who, note.midi, note.velocity, note.delay ?? 0, note.seconds ?? 0.5)
    if (this.ctx?.state === 'running') this.wind(who)?.play(note)
    else void this.ensureRunning(false).then(() => { if (this.ctx?.state === 'running') this.wind(who)?.play(note) })
  }
  /** While a note sounds: how hard it is blown, the lip, and more vibrato. */
  shapeSax(to: { breath?: number; bend?: number; vibrato?: number }, who: WindName = 'sax'): void {
    const rig = this.winds[who]
    if (to.breath !== undefined) rig?.blow(to.breath)
    if (to.bend !== undefined) rig?.bend(to.bend)
    if (to.vibrato !== undefined) rig?.vibrato(to.vibrato)
  }
  restSax(delay = 0, fall = false, who: WindName = 'sax'): void { this.winds[who]?.rest(delay, fall) }

  private concert: ConcertBank = []
  private concertReady: Promise<boolean> | null = null
  private touch: AudioBuffer | null = null
  /** Fetches the concert grand, once. False when it could not be read; asking again tries again. */
  prepareConcert(): Promise<boolean> {
    return (this.concertReady ??= loadConcert().then(
      async (bank) => {
        this.concert = bank
        // The piano plays without these if they cannot be read.
        this.touch ??= await loadTouch().catch(() => null)
        this.rigs.hand?.sing()
        this.rigs.part?.sing()
        return true
      },
      () => {
        this.concertReady = null
        return false
      }
    ))
  }

  /** Has the audio device and the recordings ready, so the first key answers at once. */
  async prepareHand(): Promise<void> {
    await this.ensureRunning(false)
    // The reverb and echo too, so the first key does not have to wait for them.
    if (this.ctx && this.graph) {
      busy()
      this.handRig(this.ctx, this.graph)
      await synthReady(this.ctx)
    }
    for (const name of ['piano', 'epiano']) {
      for (const take of this.studio[name] ?? []) {
        if (!this.ctx) return
        ring(this.ctx, take.buffer)
        await new Promise((r) => setTimeout(r, 0)) // a little at a time: a song may be playing
      }
    }
  }

  /**
   * Plays a key now and keeps it sounding until `release`, through the Keys
   * or Organ channel. The operator's Panic and Stop silence it like the rest.
   */
  playHand(sound: HandSound, midi: number, velocity: number, delay = 0, layer = 0, scene?: string, who: HandPlace = 'hand'): Held {
    let voice: LiveVoice | null = null
    let made: SynthNote | null = null
    let up = false
    const grand = sound === 'concert'
    let from = 0
    let free: (() => void) | null = null
    let room: ReturnType<VoiceRoom['add']> | null = null
    /** The key has come up, and its damper has come down: each is heard once. */
    let keyWas = !grand
    let damperWas = !grand
    const sounds = (landed: boolean, delay = 0): void => {
      const ctx = this.ctx
      if (!voice || !ctx || !this.rigs[who] || (keyWas && (damperWas || !landed))) return
      const held = Math.max(0, ctx.currentTime + delay - from)
      const play = (n: Noise | null, loud: number): void => {
        const into = this.rigs[who]!.open(layer, false, scene)
        this.noise(n, into.input, loud, delay, into.done)
      }
      if (!keyWas) play(keyUp(midi, velocity, held), this.sets[who].noise)
      keyWas = true
      if (landed && !damperWas) {
        play(stringUp(midi, velocity, held), this.sets[who].strings)
        damperWas = true
      }
    }
    const landed = (): void => {
      free?.()
      free = null
    }
    const go = (): void => {
      const ctx = this.ctx
      const graph = this.graph
      if (up || !ctx || !graph || ctx.state === 'closed') return
      const rig = this.handRig(ctx, graph, who)
      const into = rig.open(layer, sound === 'organ', scene, midi)
      from = ctx.currentTime + delay
      // Stop and Panic close the rig, and the synth with it.
      if (isSynth(sound) && (made = into.synth(sound, midi, Math.max(0.05, Math.min(1, velocity)), from, () => {
        room?.gone()
        into.done()
      }))) {
        const note = made
        room = this.room.add(costOf(sound), () => note.cut())
        return
      }
      const v = (voice = playLiveNote(ctx, into.input, sound, midi, velocity, ctx.currentTime + delay, this.studio, this.signature, barsOf(into.stops ?? madeStops('organ')), this.concert, { shape: into.shape, from: into.from, own: this.own, stops: into.stops }))
      if (grand) {
        rig.sing()
        v.out?.connect(into.strings)
        free = rig.hold(midi)
      }
      const untune = rig.tune(v.tuning, sound === 'organ')
      const unpull = v.pull ? into.follow(v.pull) : null
      const entry: Voice = { src: v.src, gain: v.gain, group: who === 'hand' ? 'hand-keys' : 'part-keys', end: v.end }
      room = this.room.add(costOf(sound), () => {
        const { gain } = v.gain
        const t = ctx.currentTime
        try {
          if (gain.cancelAndHoldAtTime) gain.cancelAndHoldAtTime(t)
          else gain.cancelScheduledValues(t)
          gain.setTargetAtTime(0, t, 0.012)
          v.src.stop(t + 0.08)
        } catch {
          /* already ended */
        }
      })
      v.onEnded(() => {
        room?.gone()
        landed()
        untune()
        unpull?.()
        into.done()
        this.voices.delete(entry)
      })
      this.voices.add(entry)
    }
    if (this.ctx?.state === 'running') go()
    else void this.ensureRunning(false).then(go)
    return {
      release: (delay) => {
        up = true
        room?.free()
        sounds(true, delay)
        landed()
        voice?.release(delay)
        made?.off((this.ctx?.currentTime ?? 0) + (delay ?? 0))
      },
      damp: holds(sound) ? undefined : (lift) => {
        sounds(false)
        room?.free()
        // From here the pedal alone holds the damper off.
        landed()
        voice?.damp?.(lift)
        made?.damp(lift)
      },
      cancel: () => {
        up = keyWas = damperWas = true
        made?.cut()
        if (!voice || !this.ctx) return
        try {
          voice.gain.gain.cancelScheduledValues(0)
          voice.gain.gain.setValueAtTime(0, this.ctx.currentTime)
          voice.src.stop(this.ctx.currentTime + 0.01)
        } catch {
          /* already ended */
        }
      }
    }
  }

  trigger(sound: DrumSound, time: number, opts: { velocity: number; bus: 'drums' | 'click' }): void {
    const ctx = this.ctx
    if (!ctx || ctx.state === 'closed') return
    const velocity = Math.max(0, Math.min(1, opts.velocity))

    let buffer: AudioBuffer | undefined
    let rate = 1
    let level = velocity * velocity // perceived loudness is closer to velocity squared
    let pan = 0
    let decay = 1
    if (isClick(sound)) {
      buffer = this.bank.get(synthKey(sound))
    } else {
      const inst = this.kit.instruments[sound]
      const layer = pickLayer(inst.layers, velocity)
      if (layer) {
        const key = `${sound}:${layer.maxVelocity}`
        const n = this.roundRobin.get(key) ?? 0
        this.roundRobin.set(key, n + 1)
        buffer = this.bank.get(layer.samples[n % layer.samples.length].sampleId)
      }
      const hits=this.studio[sound]
      if(!layer && hits){
        const key=sound+':studio:'+layerFor(hits.length,velocity)
        const n=this.roundRobin.get(key)??0
        buffer=hits[drumIndex(hits.length,velocity,n)].buffer
        this.roundRobin.set(key,n+1)
        level=Math.pow(velocity,1.48)*(sound==='kick'?1:sound==='snare'?.95:sound.startsWith('hat')?.48:.7)
      }
      buffer ??= this.bank.get(synthKey(sound))
      rate = semitonesToRate(inst.tune)
      level *= inst.volume
      pan = inst.pan
      decay = inst.decay
    }
    if (!buffer) return
    if (rate === 1) buffer = fit(ctx, buffer)

    const start = onSample(ctx, Math.max(time, ctx.currentTime))
    const choke = isClick(sound) ? undefined : CHOKE_GROUPS[sound]
    if (choke?.chokes) {
      for (const v of this.voices) {
        if (v.group === choke.group && v.end > start) {
          v.gain.gain.setTargetAtTime(0, start, 0.008)
          try {
            v.src.stop(start + 0.06)
          } catch {
            /* already stopped */
          }
          v.end = start
        }
      }
    }

    const src = ctx.createBufferSource()
    src.buffer = buffer
    src.playbackRate.value = rate
    const gain = ctx.createGain()
    gain.gain.value = level
    src.connect(gain)
    const graph = this.graph!
    const dest = opts.bus === 'click' || isClick(sound) ? graph.click : this.sessionMix.input('kit',graph.strips[channelOf(sound)].input)
    gain.connect(pan === 0 ? dest : placeAt(ctx, dest, pan))

    src.start(start)
    if (!isClick(sound)) {
      for (const draw of this.visuals) draw(sound, (start - ctx.currentTime + (ctx.outputLatency || 0)) * 1000, velocity)
    }
    let length = buffer.duration / rate
    if (decay < 1) {
      // Shorter decay: hold the attack, then fade the tail away early.
      const hold = length * decay * 0.35
      gain.gain.setValueAtTime(level, start + hold)
      gain.gain.setTargetAtTime(0, start + hold, (length * decay) / 6)
      length = Math.min(length, hold + length * decay)
      src.stop(start + length + 0.02)
    }
    const voice: Voice = { src, gain, group: choke?.group, end: start + length }
    src.onended = () => {
      gain.disconnect()
      this.voices.delete(voice)
    }
    this.voices.add(voice)
  }

  /** Plays one hit now: Drum Studio pads and keyboard. */
  async audition(sound: DrumSound, velocity = 0.85): Promise<void> {
    await this.ensureRunning(false)
    this.trigger(sound, this.now() + 0.005, { velocity, bus: 'drums' })
  }

  /** Plays one recording as it is, to hear what it is. Panic and Stop silence it like the rest. */
  async hearTake(data: ArrayBuffer): Promise<void> {
    await this.ensureRunning(false)
    const { ctx, graph } = this
    if (!ctx || !graph || ctx.state === 'closed') return
    const src = ctx.createBufferSource()
    src.buffer = await ctx.decodeAudioData(data)
    const gain = ctx.createGain()
    gain.gain.value = 0.8
    src.connect(gain).connect(graph.master)
    src.start()
    const voice: Voice = { src, gain, end: ctx.currentTime + src.buffer.duration }
    src.onended = () => {
      gain.disconnect()
      this.voices.delete(voice)
    }
    this.voices.add(voice)
  }

  /* ---------- kits ---------- */

  getKit(): Kit {
    return this.kit
  }

  /**
   * Makes `kit` the one that plays. Every sample it uses is decoded now and
   * pinned in memory, so nothing is decoded during a song. The kit switches
   * at once; any sample still loading plays the built-in sound until ready.
   */
  async setKit(kit: Kit, fetchSample: (id: string) => Promise<ArrayBuffer>): Promise<KitLoadResult> {
    const token = ++this.kitToken
    const previous = new Set(kitSampleIds(this.kit))
    const wanted = kitSampleIds(kit)
    this.kit = kit
    this.roundRobin.clear()
    this.setStatus({ kitName: kit.name, kitLoading: wanted.length > 0, kitErrors: 0 })

    const result: KitLoadResult = { loaded: 0, failed: [] }
    if (AudioEngine.supported()) {
      if (!this.ctx || this.ctx.state === 'closed') this.build()
      const ctx = this.ctx!
      await Promise.all(
        wanted.map(async (id) => {
          try {
            await this.bank.load(id, () => fetchSample(id), (bytes) => ctx.decodeAudioData(bytes), { pinned: true })
            result.loaded++
          } catch (err) {
            result.failed.push({ sampleId: id, error: (err as Error).message })
          }
        })
      )
    }
    if (token !== this.kitToken) return result // a newer kit was chosen meanwhile
    for (const id of previous) if (!wanted.includes(id)) this.bank.setPinned(id, false)
    this.setStatus({ kitLoading: false, kitErrors: result.failed.length })
    return result
  }

  /** Stops every sound, including ones scheduled for the future. */
  stopAll(fadeSeconds = 0.012, at = 0): void {
    for (const draw of this.visuals) draw(null, 0, 0)
    // A cut at a set time is the band breaking off for a cue. Someone playing by hand plays on.
    const cue = at > 0
    if (!cue) this.keysStopped()
    const ctx = this.ctx
    if (!ctx) return
    const now = Math.max(at,ctx.currentTime)
    const byHand: Voice[] = []
    for (const v of this.voices) {
      if (cue && v.group === 'hand-keys') {
        byHand.push(v)
        continue
      }
      try {
        if(at>ctx.currentTime&&v.gain.gain.cancelAndHoldAtTime)v.gain.gain.cancelAndHoldAtTime(now)
        else {
          v.gain.gain.cancelScheduledValues(now)
          v.gain.gain.setValueAtTime(v.gain.gain.value,now)
        }
        v.gain.gain.linearRampToValueAtTime(0, now + fadeSeconds)
        v.src.stop(now + fadeSeconds + 0.005)
      } catch {
        /* already stopped */
      }
    }
    this.voices.clear()
    for (const v of byHand) this.voices.add(v)
    if (cue) this.endRig('part', fadeSeconds, at)
    else {
      this.endHand(fadeSeconds)
      this.pad?.close(0.25)
      this.pad = null
    }
    this.heldKeys.clear()
    this.setStatus({})
  }

  /**
   * Plays a bass note at an exact audio-clock time through the Bass channel.
   * The bass is one string at a time: a new note cuts the one ringing.
   */
  playBass(note: BassNoteSpec, time: number): void {
    const ctx = this.ctx
    const graph = this.graph
    if (!ctx || ctx.state === 'closed' || !graph) return
    const start = Math.max(time, ctx.currentTime)
    this.showBand('bass', note.midi, note.velocity, start - ctx.currentTime, note.duration)
    for (const v of this.voices) {
      if (v.group === 'bass' && v.end > start) {
        v.gain.gain.cancelScheduledValues(start)
        v.gain.gain.setTargetAtTime(0, start, 0.006)
        v.src.stop(start + 0.04)
        v.end = start
      }
    }
    const tone=note.tone==='pick' && note.velocity<.52?'finger':note.tone
    if(this.sampled(this.sessionMix.input('bass',graph.strips.bass.input),'bass',tone,note.midi,note.velocity,start,note.duration,note.slideFrom))return
    const h = playBassNote(ctx, this.sessionMix.input('bass',graph.strips.bass.input), note, start)
    const voice: Voice = { src: h, gain: h.gain, group: 'bass', end: h.end }
    h.onEnded(() => this.voices.delete(voice))
    this.voices.add(voice)
  }

  /**
   * Plays a keyboard note at an exact audio-clock time through the Keys
   * channel. A pad or string note that is still sounding at the same pitch
   * is held on instead of struck again, as a player would keep the key down.
   */
  playKeys(note: KeysNoteSpec, time: number): void {
    const graph = this.graph
    if (!graph) return
    this.showKey(note.midi, time, note.duration, note.hymnLead)
    if (this.ctx) this.showBand('keys', note.midi, note.velocity, time - this.ctx.currentTime, note.duration)
    const keyboard=this.sessionMix.input(note.hymnLead?'melody':'keys',graph.strips.keys.input)
    if((note.voice==='piano'||note.voice==='epiano')&&this.sampled(keyboard,'keys',note.voice,note.midi,note.velocity,time,note.duration))return
    const sustained = note.voice === 'pad' || note.voice === 'strings'
    const channel=note.sectionStrings?'strings':'keys'
    this.playHeld(`${channel}:${note.voice}:${note.midi}`, sustained && !note.swell, time, note.duration, channel, (ctx, start) =>
      playKeysNote(ctx, note.sectionStrings?this.sessionMix.input(channel,graph.master):keyboard, note, start,this.studio)
    )
  }

  /**
   * Plays an organ note at an exact audio-clock time through the rotary
   * speaker and the Organ channel. A key still held at the same pitch is
   * kept down rather than struck again.
   */
  playOrgan(note: OrganNoteSpec, time: number): void {
    const graph = this.graph
    const ctx = this.ctx
    if (!graph || !ctx) return
    this.showKey(note.midi, time, note.duration)
    this.showBand('organ', note.midi, note.velocity, time - ctx.currentTime, note.duration)
    if (!this.rotary) {
      this.rotary = new RotarySpeaker(ctx, this.sessionMix.input('organ',graph.strips.organ.input))
      this.rotary.set(this.rotarySpeed, ctx.currentTime)
    }
    const rotary = this.rotary
    this.playHeld(`organ:${note.drawbars.join('')}:${note.midi}`, !note.swell, time, note.duration, 'organ', (c, start) =>
      playOrganNote(c, rotary.input, note, start,this.studio)
    )
  }

  /** Plays a hand-drum stroke at an exact audio-clock time through the Hand percussion channel. */
  playPerc(hit: PercHitSpec, time: number): void {
    const ctx = this.ctx
    const graph = this.graph
    if (!ctx || ctx.state === 'closed' || !graph) return
    this.showBand('percussion', 0, hit.velocity, time - ctx.currentTime, 0.2)
    const h = playPercHit(ctx, this.sessionMix.input(drumFor(hit.sound),graph.strips.hand.input), hit, Math.max(time, ctx.currentTime),this.studio)
    const voice: Voice = { src: h, gain: h.gain, group: 'hand', end: h.end }
    h.onEnded(() => this.voices.delete(voice))
    this.voices.add(voice)
  }

  private signature:SignatureBank={}
  private signatureLoading?:Promise<void>
  /** Resolves when Levora's own instruments are ready; they are made once, in a worker. */
  signatureReady():Promise<void>{
    return this.signatureLoading??=new Promise(done=>loadSignature(this.signature,done))
  }

  /** Plays one of Levora's own instruments: voices through the Keys channel, claps and drums through Hand percussion. */
  playSignature(note: SignatureNoteSpec, time: number): void {
    const graph = this.graph
    if (!graph || !this.signature[note.voice]) return
    const dest = this.sessionMix.input('signature', graph.strips[isUnpitched(note.voice) ? 'hand' : 'keys'].input)
    if (!isSustained(note.voice)) {
      const ctx = this.ctx!
      const h = playSignatureNote(ctx, dest, note, Math.max(time, ctx.currentTime), this.signature)
      if (!h) return
      const voice: Voice = { src: h, gain: h.gain, group: 'signature', end: h.end }
      h.onEnded(() => this.voices.delete(voice))
      this.voices.add(voice)
      return
    }
    // A choir holds a note its chords share, as singers would.
    this.playHeld(`signature:${note.voice}:${note.midi}`, note.duration >= 0.8, time, note.duration, 'signature', (ctx, start) =>
      playSignatureNote(ctx, dest, note, start, this.signature)!)
  }

  /** Fades out one musician's sounds now (the operator took them out of the band). */
  silence(group: string): void {
    const ctx = this.ctx
    if (!ctx) return
    const now = ctx.currentTime
    for (const v of this.voices) {
      if (v.group !== group) continue
      try {
        v.gain.gain.cancelScheduledValues(now)
        v.gain.gain.setValueAtTime(v.gain.gain.value, now)
        v.gain.gain.linearRampToValueAtTime(0, now + 0.08)
        v.src.stop(now + 0.1)
      } catch {
        /* already stopped */
      }
      this.voices.delete(v)
    }
    for (const [key] of this.heldKeys) if (key.startsWith(`${group}:`)) this.heldKeys.delete(key)
  }

  /** The organ's rotary speaker speed, from `time`. */
  setRotary(speed: 'slow' | 'fast' | 'off', time: number): void {
    this.rotarySpeed = speed
    this.rotary?.set(speed, time)
  }

  private playHeld(
    key: string,
    mayHold: boolean,
    time: number,
    duration: number,
    group: string,
    play: (ctx: AudioContext, start: number) => Pick<KeysVoiceHandle, 'releaseAt' | 'end' | 'gain' | 'extend' | 'stop' | 'onEnded'>
  ): void {
    const ctx = this.ctx
    if (!ctx || ctx.state === 'closed') return
    const start = Math.max(time, ctx.currentTime)
    if (mayHold) {
      const held = this.heldKeys.get(key)
      if (held && held.releaseAt >= start - 0.06 && held.releaseAt <= start + 0.25 && held.releaseAt > ctx.currentTime + 0.01) {
        held.extend(start + duration)
        for (const v of this.voices) if (v.gain === held.gain) v.end = held.end
        return
      }
    }
    const h = play(ctx, start)
    const voice: Voice = { src: h, gain: h.gain, group, end: h.end }
    this.heldKeys.set(key, h)
    h.onEnded(() => {
      this.voices.delete(voice)
      if (this.heldKeys.get(key) === h) this.heldKeys.delete(key)
    })
    this.voices.add(voice)
  }

  /** Emergency: silence on the very next audio block, no fade. */
  panic(): void {
    this.stopStemPreview?.()
    this.keysStopped()
    const ctx = this.ctx
    const gate = this.graph?.gate.gain
    if (!ctx || !gate) return
    const now = ctx.currentTime
    // The gate is after every output, so the house and the musicians go silent together.
    gate.cancelScheduledValues(now)
    gate.setValueAtTime(0, now)
    for (const v of this.voices) {
      try {
        v.src.stop()
      } catch {
        /* already stopped */
      }
      v.gain.disconnect()
    }
    this.voices.clear()
    this.heldKeys.clear()
    this.endHand()
    this.pad?.close()
    this.pad = null
    this.graph!.emptyRoom()
    // Bring the master back once everything has gone, ready for the next Play.
    gate.setValueAtTime(0, now + 0.05)
    gate.linearRampToValueAtTime(1, now + 0.08)
    this.setStatus({})
  }

  private pruneVoices(): void {
    if (!this.ctx) return
    const now = this.ctx.currentTime
    for (const v of this.voices) if (v.end < now - 1) this.voices.delete(v)
  }

  /* ---------- settings ---------- */

  setMasterVolume(v: number): void {
    this.masterVolume = v
    this.graph?.setMaster(v)
  }

  setClickVolume(v: number): void {
    this.clickVolume = v
    this.graph?.setClick(v)
  }

  /** Channel strips, effects, limiter ceiling and click mute. */
  setMixer(m: MixerSettings): void {
    this.mixer = m
    this.graph?.applyMixer(m)
  }

  setRouting(r: RoutingSettings): void {
    this.routing = r
    if (!this.graph) return
    this.graph.applyRouting(r)
    this.refreshStatus()
  }

  /** The stage tempo, for tempo-synced delay. */
  setTempo(bpm: number): void {
    this.bpm = bpm
    this.graph?.setTempo(bpm)
  }

  /** Peak levels since the last call, for meters. Null before the engine starts. */
  levels(): MixerLevels | null {
    return this.ctx && this.graph ? this.graph.levels() : null
  }

  /** Plays a short phrase on one output only, to find it on the desk: drums on the house, click for the musicians. */
  async testOutput(which: 'main' | 'monitor'): Promise<void> {
    await this.ensureRunning(false)
    const t = this.now() + 0.05
    if (which === 'main') {
      for (let i = 0; i < 4; i++) this.trigger(i % 2 ? 'snare' : 'kick', t + i * 0.3, { velocity: 0.85, bus: 'drums' })
    } else {
      for (let i = 0; i < 4; i++) this.trigger(i ? 'click' : 'clickAccent', t + i * 0.3, { velocity: 0.9, bus: 'click' })
    }
  }

  /** Latency is fixed when the context is created: applies now if idle, else after the next Stop. */
  setLatencyMode(mode: LatencyMode): void {
    if (mode === this.latencyMode) return
    this.latencyMode = mode
    if (!this.ctx) return
    if (this.wantRunning) this.rebuildPending = true
    else this.rebuild(false)
  }

  async setOutputDevice(deviceId: string): Promise<void> {
    this.setStatus({ deviceId })
    if (this.ctx) await this.applySink(deviceId)
  }

  private async applySink(deviceId: string): Promise<void> {
    const ctx = this.ctx
    if (!ctx?.setSinkId) {
      if (deviceId) this.setStatus({ deviceWarning: 'This system cannot choose an output device. Using the default.' })
      return
    }
    try {
      await ctx.setSinkId(deviceId)
      this.setStatus({ deviceWarning: null })
    } catch {
      await ctx.setSinkId('').catch(() => {})
      this.setStatus({ deviceWarning: 'The chosen output is not available. Using the system default.' })
    }
    this.refreshStatus()
  }

  private async checkDevice(): Promise<void> {
    const id = this.status.deviceId
    if (!id || !this.ctx) return
    const devices = await this.listOutputDevices()
    if (!devices.some((d) => d.deviceId === id)) {
      await this.ctx.setSinkId?.('').catch(() => {})
      this.setStatus({ deviceWarning: 'The chosen output was disconnected. Playing through the system default.' })
    } else if (this.status.deviceWarning) {
      await this.applySink(id)
    }
  }

  async listOutputDevices(): Promise<OutputDevice[]> {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) return []
    try {
      const all = await navigator.mediaDevices.enumerateDevices()
      return all
        .filter((d) => d.kind === 'audiooutput' && d.deviceId !== 'default' && d.deviceId !== 'communications')
        .map((d, i) => ({ deviceId: d.deviceId, label: d.label || `Output ${i + 1}` }))
    } catch {
      return []
    }
  }

  /** Short kick–hat–snare phrase for checking the output. */
  async testSound(): Promise<void> {
    await this.ensureRunning(false)
    const t = this.now() + 0.05
    this.trigger('kick', t, { velocity: 0.9, bus: 'drums' })
    this.trigger('hatClosed', t + 0.25, { velocity: 0.6, bus: 'drums' })
    this.trigger('snare', t + 0.5, { velocity: 0.85, bus: 'drums' })
    this.trigger('clickAccent', t + 0.75, { velocity: 0.8, bus: 'click' })
  }
}
