/**
 * Live Stage performance logic: a pure reducer, so every rule about what
 * happens when is testable without audio or React.
 *
 * Musical rules:
 * - Changes (feel, fill, break, ending, intensity) land on the next downbeat,
 *   the way a real drummer waits for "one".
 * - Stop and Panic act immediately and are never blocked by the performance lock.
 * - Panic also clears everything queued: nothing can play after it.
 */
import { MAX_TEMPO, MIN_TEMPO, TIME_SIGNATURES, type TimeSignature } from '@shared/types'
import type { PartId } from '@shared/groove'
import { closeTempos, findKey, glide, keyLabel, leadingChord, moveKey, type After, type SongKey } from '@shared/band/flow'
import { familyOf, findCall, tagBar } from './calls'

export type Feel = 'worship' | 'praise'
export type Transport = 'stopped' | 'count-in' | 'playing'
export type BarEvent = 'fill' | 'fillLong' | 'break' | 'ending'

export interface Section {
  name: string
  bars: number
  /** Loop this section until the operator releases Repeat. */
  hold?: boolean
  /** Played automatically in the last bar of the section. */
  transition?: 'fill' | 'fillLong' | 'break'
  /** Applied on the downbeat the section starts. */
  feel?: Feel
  intensity?: number
  /** Chord line for the band ("G D | Em C"). */
  chords?: string
}

/** A song as the stage plays it (see songStage.ts). */
export interface StageSong {
  title: string
  /** As written on the song ("G", "Bb minor"); its chords decide when it is empty. */
  key?: string
  bpm: number
  timeSignature: TimeSignature
  feel: Feel
  intensity: number
  sections: Section[]
  /** Play the ending after the last section, then stop. */
  autoEnding: boolean
}

/** What happens when this song ends, and the song that follows it. */
export interface Onward {
  after: After
  song: StageSong | null
}

import {advanceDirector,direct,type Command,type Director} from './director'
export interface LiveState {
  director?:Director
  transport: Transport
  bpm: number
  timeSignature: TimeSignature
  /** 1-based position. bar counts from the top of the song. */
  bar: number
  beat: number
  barInSection: number
  sectionIndex: number
  nextSection: number | null
  /** The section the leader called: played when this one ends. */
  called: number | null
  /** Times still to go back over the last line of this section. */
  tag: number
  sections: Section[]
  countInBars: 1 | 2
  /** Beats left in the count-in. */
  countInLeft: number
  feel: Feel
  /** Feel waiting for the next downbeat. */
  nextFeel: Feel | null
  intensity: number
  /** Build / Bring Down move one step per bar towards this. */
  targetIntensity: number
  /** One-bar event waiting for the next downbeat. */
  queuedEvent: BarEvent | null
  /** One-bar event playing in the current bar. */
  activeEvent: BarEvent | null
  /** Hold the current section instead of moving on. */
  repeat: boolean
  locked: boolean
  /** Tap tempo timestamps, ms. */
  taps: number[]
  /** Groove and part playing in this bar (set by the performance, for display). */
  grooveName: string
  part: PartId | null
  /** The loaded song; '' for free play. */
  songTitle: string
  autoEnding: boolean
  /** Where the song starts, restored whenever the stage goes back to the top. */
  startFeel: Feel
  startIntensity: number
  /** The loaded song's key, or the last one known. */
  songKey: SongKey | null
  /** The soft chord held under everything, or null. It is not part of the beat: it sounds while the stage is stopped too. */
  pad: SongKey | null
  onward: Onward | null
  /** This bar joins two songs: the tempo it glides from. */
  joining: number | null
  /** Counts the songs that followed on by themselves, so a change of song is never missed. */
  songNo: number
}

export const MIN_INTENSITY = 1
export const MAX_INTENSITY = 5

export const DEMO_SECTIONS: Section[] = [
  { name: 'Intro', bars: 4 },
  { name: 'Verse', bars: 8 },
  { name: 'Chorus', bars: 8 },
  { name: 'Verse', bars: 8 },
  { name: 'Chorus', bars: 8 },
  { name: 'Bridge', bars: 8 },
  { name: 'Chorus', bars: 8 },
  { name: 'Outro', bars: 4 }
]

export function beatsPerBar(sig: TimeSignature): number {
  return Number(sig.split('/')[0])
}

/** Beat length in ms. Compound meters (6/8, 12/8) count eighth notes, tempo is the dotted-quarter pulse. */
export function beatMs(state: Pick<LiveState, 'bpm' | 'timeSignature'>): number {
  const compound = state.timeSignature === '6/8' || state.timeSignature === '12/8'
  return compound ? 60000 / state.bpm / 3 : 60000 / state.bpm
}

export function initialLiveState(opts: { bpm: number; timeSignature: TimeSignature; sections?: Section[] }): LiveState {
  return {
    transport: 'stopped',
    bpm: opts.bpm,
    timeSignature: opts.timeSignature,
    bar: 1,
    beat: 1,
    barInSection: 1,
    sectionIndex: 0,
    nextSection: null,
    called: null,
    tag: 0,
    sections: opts.sections ?? DEMO_SECTIONS,
    countInBars: 1,
    countInLeft: 0,
    feel: 'worship',
    nextFeel: null,
    intensity: 2,
    targetIntensity: 2,
    queuedEvent: null,
    activeEvent: null,
    repeat: false,
    locked: false,
    taps: [],
    grooveName: '',
    part: null,
    songTitle: '',
    autoEnding: false,
    startFeel: 'worship',
    startIntensity: 2,
    songKey: null,
    pad: null,
    onward: null,
    joining: null,
    songNo: 0
  }
}

/** Feel and intensity of the song's start, with the first section's own settings on top. */
function songStart(state: LiveState): LiveState {
  if (!state.songTitle) return state
  const first = state.sections[0]
  const intensity = first?.intensity ?? state.startIntensity
  return {
    ...state,
    feel: first?.feel ?? state.startFeel,
    nextFeel: null,
    intensity,
    targetIntensity: intensity,
    repeat: !!first?.hold
  }
}

export type LiveAction =
  | {type:'direct';command:Command}
  | {type:'cancelCue'}
  | { type: 'play' }
  | { type: 'count-in' }
  | { type: 'stop' }
  | { type: 'panic' }
  | { type: 'tick' }
  | { type: 'feel'; feel: Feel }
  | { type: 'event'; event: BarEvent }
  | { type: 'build' }
  | { type: 'bring-down' }
  | { type: 'repeat' }
  | { type: 'set-count-in-bars'; bars: 1 | 2 }
  | { type: 'tap'; at: number }
  | { type: 'set-bpm'; bpm: number }
  /** After a crash: stand ready at a section, as the song was being played. */
  | { type: 'resume'; index: number; bpm: number; shift: number; feel?: Feel; intensity?: number; repeat?: boolean }
  | { type: 'jump-section'; index: number }
  /** The band comes in under a singer who is already at this bar. */
  | { type: 'join'; index: number; bar: number; bpm: number }
  /**
   * The leader calls a section by its kind ("chorus"), this one ("again") or
   * its last line ("tag"). Once: when this section ends. Twice: on the next
   * bar. A third time: never mind. A tag counts to three instead.
   */
  | { type: 'call'; name: string }
  | { type: 'lock'; locked: boolean }
  | { type: 'set-time-signature'; timeSignature: TimeSignature }
  | { type: 'load-song'; song: StageSong | null }
  | { type: 'onward'; onward: Onward | null }
  /** Holds the pad or lets it go; with a key, holds it there. */
  | { type: 'pad'; key?: SongKey }

/** Actions the performance lock never blocks. */
const ALWAYS_ALLOWED = new Set<LiveAction['type']>(['stop', 'panic', 'tick', 'lock', 'onward'])

const clampBpm = (n: number): number => Math.round(Math.min(MAX_TEMPO, Math.max(MIN_TEMPO, n)))
const clampIntensity = (n: number): number => Math.min(MAX_INTENSITY, Math.max(MIN_INTENSITY, n))

function atTop(state: LiveState): LiveState {
  return { ...state, director:undefined, joining: null, bar: 1, beat: 1, barInSection: 1, sectionIndex: 0, nextSection: null, called: null, tag: 0, countInLeft: 0 }
}

export const keyOf = (song: StageSong): SongKey | null => findKey(song.key ?? '', song.sections.map((s) => s.chords ?? ''))

/** A song on the stage, at its top. */
function withSong(state: LiveState, song: StageSong): LiveState {
  const key = keyOf(song)
  return songStart({
    ...atTop(state),
    songTitle: song.title,
    bpm: clampBpm(song.bpm),
    timeSignature: song.timeSignature,
    sections: song.sections.length ? song.sections : [{ name: 'Song', bars: 8 }],
    autoEnding: song.autoEnding,
    startFeel: song.feel,
    startIntensity: clampIntensity(song.intensity),
    queuedEvent: null,
    activeEvent: null,
    songKey: key ?? state.songKey,
    // A pad already holding moves to the new song's key. A time of prayer has none, so it stays.
    pad: state.pad && (key ?? state.pad)
  })
}

/** Whether the next song can be joined in one bar, without stopping to count. */
const joins = (state: LiveState): boolean => state.onward?.after === 'straight' && !!state.onward.song && closeTempos(state.joining ?? state.bpm, state.onward.song.bpm)

/** The key the band is really in: the leader may have taken it up on the way. */
export const padKey = (state: LiveState): SongKey => moveKey(state.songKey ?? { tonic: 0, minor: false }, state.director?.shift ?? 0)

/** The first beat of a song's last bar: the band ends, or turns towards the next song. */
function lastBar(state: LiveState): LiveState {
  if (joins(state)) return { ...state, activeEvent: 'fillLong', joining: state.bpm, bpm: glide(state.bpm, state.onward!.song!.bpm, 1, beatsPerBar(state.timeSignature)) }
  const holds = state.onward?.after === 'pad' || (state.onward?.after === 'straight' && state.onward.song)
  return holds ? { ...state, pad: state.pad ?? padKey(state) } : state
}

/** The downbeat after a song's last bar. */
function songOver(state: LiveState): LiveState {
  const { onward } = state
  const over: LiveState = { ...state, nextSection: null, activeEvent: null, queuedEvent: null, nextFeel: null, part: null }
  if (!onward?.song || onward.after === 'stop') return songStart({ ...atTop(over), transport: 'stopped' })
  const next: LiveState = { ...withSong(over, onward.song), onward: null, songNo: state.songNo + 1 }
  if (onward.after === 'pad') return { ...next, transport: 'stopped' }
  if (state.joining !== null) return { ...next, transport: 'playing', pad: null }
  return { ...next, transport: 'count-in', countInLeft: beatsPerBar(next.timeSignature) }
}

/** The chord line of the bar being played: the joining bar leads into the next song's key. */
export function joiningChord(state: Partial<Pick<LiveState, 'joining' | 'onward'>>): string {
  if (typeof state.joining !== 'number' || !state.onward?.song) return ''
  const key = keyOf(state.onward.song)
  return key ? leadingChord(key) : ''
}

function call(state: LiveState, name: string): LiveState {
  const own = name === 'again' ? state.sectionIndex : findCall(state.sections, state.sectionIndex, name)
  if (state.transport !== 'playing') return own === null || name === 'again' ? state : cueSection(state, own)
  // A song already turning towards the next one stays where it is, at its own speed.
  const at: LiveState = {
    ...state,
    queuedEvent: state.queuedEvent === 'ending' ? null : state.queuedEvent,
    ...(state.joining !== null ? { joining: null, bpm: state.joining } : {})
  }
  if (own === null) return name === 'tag' ? { ...at, nextSection: null, tag: (state.tag + 1) % 4 } : state
  if (state.nextSection === own) return { ...at, nextSection: null, called: null }
  if (state.called === own) return { ...at, nextSection: own, called: null, tag: 0 }
  return { ...at, nextSection: null, called: own }
}

function cueSection(state: LiveState, index: number): LiveState {
  const section = state.sections[index]
  return {
    ...state, sectionIndex: index, barInSection: 1, nextSection: null, called: null, tag: 0,
    feel: section.feel ?? state.feel,
    intensity: section.intensity ?? state.intensity,
    targetIntensity: section.intensity ?? state.targetIntensity,
    repeat: !!section.hold
  }
}

export function liveReducer(state: LiveState, action: LiveAction): LiveState {
  if (state.locked && !ALWAYS_ALLOWED.has(action.type)) return state

  switch (action.type) {
    case 'play':
      if (state.transport !== 'stopped') return state
      return { ...state, transport: 'playing', activeEvent: null, pad: null, songNo: 0 }

    case 'count-in':
      if (state.transport !== 'stopped') return state
      return { ...state, transport: 'count-in', songNo: 0, countInLeft: state.countInBars * beatsPerBar(state.timeSignature) }

    case 'stop':
      return songStart({ ...atTop(state), transport: 'stopped', queuedEvent: null, activeEvent: null, nextFeel: null, pad: null })

    case 'panic':
      return songStart({
        ...atTop(state),
        transport: 'stopped',
        queuedEvent: null,
        activeEvent: null,
        nextFeel: null,
        repeat: false,
        targetIntensity: state.intensity,
        pad: null
      })

    case 'load-song': {
      // Songs change between songs, never in the middle of one.
      if (state.transport !== 'stopped') return state
      const song = action.song
      if (!song) {
        return { ...atTop(state), sections: DEMO_SECTIONS, songTitle: '', songKey: null, autoEnding: false, repeat: false }
      }
      return withSong(state, song)
    }

    case 'onward':
      return { ...state, onward: action.onward }

    case 'pad':
      return { ...state, pad: action.key ?? (state.pad ? null : padKey(state)) }

    case 'direct':return direct(state,action.command)
    case 'cancelCue':return {...state,director:{...state.director,pending:undefined}}
    case 'tick':
      return advanceDirector(tick(state),beatsPerBar(state.timeSignature))

    case 'feel':
      if (state.transport === 'stopped') return { ...state, feel: action.feel, nextFeel: null }
      if (action.feel === state.feel) return { ...state, nextFeel: null }
      return { ...state, nextFeel: action.feel }

    case 'event':
      if (state.transport === 'stopped') return state
      // Fill, pressed again, becomes a long fill; a third press cancels it.
      if (action.event === 'fill' && state.queuedEvent === 'fill') return { ...state, queuedEvent: 'fillLong' }
      if (action.event === 'fill' && state.queuedEvent === 'fillLong') return { ...state, queuedEvent: null }
      // Pressing any other queued event again cancels it.
      return {
        ...state,
        queuedEvent: state.queuedEvent === action.event ? null : action.event,
        ...(action.event === 'ending' ? { nextSection: null, called: null, tag: 0 } : {})
      }

    case 'build':
    case 'bring-down': {
      const targetIntensity = clampIntensity(state.targetIntensity + (action.type === 'build' ? 1 : -1))
      return { ...state, targetIntensity, intensity: state.transport === 'playing' ? state.intensity : targetIntensity }
    }

    case 'repeat':
      return { ...state, repeat: !state.repeat }

    case 'set-count-in-bars':
      return { ...state, countInBars: action.bars }

    case 'set-bpm':
      return { ...state, bpm: clampBpm(action.bpm) }

    case 'jump-section': {
      if (!Number.isInteger(action.index) || !state.sections[action.index] || state.activeEvent === 'ending') return state
      if (state.transport !== 'playing') return cueSection(state, action.index)
      return { ...state, called: null, tag: 0, nextSection: state.nextSection === action.index ? null : action.index }
    }

    case 'resume': {
      if (state.transport !== 'stopped' || !state.sections[action.index]) return state
      const at = cueSection(state, action.index)
      return {
        ...at,
        bpm: clampBpm(action.bpm),
        feel: action.feel ?? at.feel,
        intensity: action.intensity ?? at.intensity,
        targetIntensity: action.intensity ?? at.targetIntensity,
        repeat: action.repeat ?? at.repeat,
        ...(action.shift ? { director: { shift: action.shift } } : {})
      }
    }

    case 'join': {
      if (state.transport !== 'stopped' || !state.sections[action.index]) return state
      const at = cueSection(state, action.index)
      const barInSection = Math.min(Math.max(1, action.bar), at.sections[action.index].bars)
      return {
        ...at, transport: 'playing', activeEvent: null, pad: null, bpm: clampBpm(action.bpm), beat: 1, barInSection,
        bar: at.sections.slice(0, action.index).reduce((n, s) => n + s.bars, 0) + barInSection,
        // Already under way, as after a song before it: no drummer's intro.
        songNo: 1
      }
    }

    case 'call':
      return call(state, action.name)

    case 'lock':
      return { ...state, locked: action.locked }

    case 'set-time-signature':
      // A late settings effect must never replace a restored song's meter.
      if (state.songTitle || state.transport !== 'stopped' || !TIME_SIGNATURES.includes(action.timeSignature)) return state
      if (state.timeSignature === action.timeSignature) return state
      return { ...state, timeSignature: action.timeSignature }

    case 'tap': {
      const recent = state.taps.filter((t) => action.at - t < 2000).slice(-3)
      const taps = [...recent, action.at]
      if (taps.length < 2) return { ...state, taps }
      const gaps = taps.slice(1).map((t, i) => t - taps[i])
      const avg = gaps.reduce((a, b) => a + b, 0) / gaps.length
      return { ...state, taps, bpm: clampBpm(60000 / avg) }
    }
  }
}

function tick(state: LiveState): LiveState {
  if (state.transport === 'count-in') {
    const left = state.countInLeft - 1
    if (left > 0) return { ...state, countInLeft: left, beat: state.beat + 1 }
    return {
      ...state, transport: 'playing', beat: 1, countInLeft: 0,
      feel: state.nextFeel ?? state.feel, nextFeel: null,
      activeEvent: state.queuedEvent, queuedEvent: null, pad: null
    }
  }
  if (state.transport !== 'playing') return state

  const perBar = beatsPerBar(state.timeSignature)
  if (state.beat < perBar) {
    const beat = state.beat + 1
    // Between two songs the tempo slides, beat by beat.
    const bpm = state.joining !== null && state.onward?.song ? glide(state.joining, state.onward.song.bpm, beat, perBar) : state.bpm
    return { ...state, beat, bpm }
  }

  // Downbeat of a new bar: the moment queued changes take effect.
  const rescued = state.activeEvent === 'ending' && (state.nextSection !== null || state.called !== null || state.tag > 0)
  if (rescued) {
    // "One more time!", called while the band was already ending.
    state = { ...state, activeEvent: null, pad: null }
  } else if (state.activeEvent === 'ending' || state.joining !== null) return songOver(state)

  let { sectionIndex, barInSection } = state
  const section = state.sections[sectionIndex]
  // Catch a vamp requested on the final beat before the section rolls over.
  const pending=state.director?.pending
  if(pending?.cue==='vamp'&&barInSection===section.bars&&state.nextSection===null&&state.called===null&&!state.tag){
    state=direct(state,{...pending,when:'now'})
  }
  const last = sectionIndex === state.sections.length - 1
  let finished = false
  let { called, tag } = state
  /** The section gone to by being asked for, rather than by the song's own order. */
  let sent = state.nextSection
  const over = rescued || barInSection >= section.bars
  if (sent !== null) {
    sectionIndex = sent
    barInSection = 1
  } else if (over && tag > 0) {
    barInSection = tagBar(section.bars)
    tag -= 1
  } else if (over && called !== null) {
    if (called !== sectionIndex) sent = called
    sectionIndex = called
    barInSection = 1
    called = null
  } else if (barInSection < section.bars) {
    barInSection += 1
  } else if (state.director?.vamp) {
    barInSection=Math.max(1,section.bars-1)
  } else if (!state.repeat && last && state.autoEnding) {
    // The arrangement is finished: one bar of ending, then stop.
    finished = true
  } else {
    barInSection = 1
    if (!state.repeat) sectionIndex = Math.min(sectionIndex + 1, state.sections.length - 1)
  }

  let intensity =
    state.intensity < state.targetIntensity
      ? state.intensity + 1
      : state.intensity > state.targetIntensity
        ? state.intensity - 1
        : state.intensity
  let targetIntensity = state.targetIntensity
  let feel = state.nextFeel ?? state.feel
  let repeat = sent === null ? state.repeat : false

  // A new section brings its own feel, intensity and hold (the operator can still change them).
  const entered = sent !== null || sectionIndex !== state.sectionIndex ? state.sections[sectionIndex] : null
  if (entered) {
    if (entered.feel && !state.nextFeel) feel = entered.feel
    if (entered.intensity) {
      intensity = clampIntensity(entered.intensity)
      targetIntensity = intensity
    }
    if (entered.hold) repeat = true
  }

  // The saved transition plays in a section's last bar, unless the operator queued something or it is held.
  const now = state.sections[sectionIndex]
  const asked = called !== null || tag > 0
  let activeEvent: BarEvent | null = finished ? 'ending' : state.queuedEvent
  if (!activeEvent && !repeat && !state.director?.vamp && now.transition && barInSection === now.bars && !(sectionIndex === state.sections.length - 1 && !state.autoEnding)) {
    activeEvent = now.transition
  }
  // The drummer leads everyone into what was called.
  if (!activeEvent && asked && barInSection === now.bars) activeEvent = 'fill'

  const next: LiveState = {
    ...state,
    bar: state.bar + 1,
    director: (sent!==null||tag!==state.tag||called!==state.called) && state.director?.vamp ? {...state.director,vamp:false}:state.director,
    nextSection: null,
    called,
    tag,
    beat: 1,
    sectionIndex,
    barInSection,
    feel,
    nextFeel: null,
    intensity,
    targetIntensity,
    repeat,
    activeEvent,
    queuedEvent: null
  }
  return activeEvent === 'ending' ? lastBar(next) : next
}

/** The song that will follow this one without being asked for, or null. */
export const follows = (state: LiveState): StageSong | null => (state.onward && state.onward.after !== 'stop' ? state.onward.song : null)
/** What the end of this song is called: the song it runs into, if it does. */
const endName = (state: LiveState): string => (state.onward?.after === 'straight' && state.onward.song?.title) || (state.onward?.after === 'pad' ? 'Pad' : '')

/** What was called and is still to come, as people say it: "Chorus again", "Bridge", "Tag ×2". */
export function calledName(state: LiveState): string {
  const to = state.nextSection ?? (state.tag ? null : state.called)
  if (to !== null) return to === state.sectionIndex ? `${familyLabel(state.sections[to].name)} again` : state.sections[to].name
  return state.tag ? (state.tag > 1 ? `Tag ×${state.tag}` : 'Tag') : ''
}
const familyLabel = (name: string): string => { const f = familyOf(name) || name; return f[0].toUpperCase() + f.slice(1) }

/** What the next downbeat brings besides a new section: "Fill", "switch to Praise", "build to 4". */
export function queuedChanges(state: LiveState): string[] {
  const parts: string[] = []
  if (state.queuedEvent) parts.push(EVENT_LABEL[state.queuedEvent])
  if (state.nextFeel) parts.push(`switch to ${state.nextFeel === 'praise' ? 'Praise' : 'Worship'}`)
  if (state.targetIntensity !== state.intensity) {
    parts.push(`${state.targetIntensity > state.intensity ? 'build' : 'bring down'} to ${state.targetIntensity}`)
  }
  return parts
}

export interface NextUp {
  /** What the countdown runs to. */
  name: string
  /** False while the section repeats: there is nothing to count down to. */
  counting: boolean
  /** Bars left, the one playing included. */
  bars: number
  /** Beats left, the one playing included. */
  beats: number
}

/** The next change of section and how far away it is: the big countdown of the Performance view. */
export function nextUp(state: LiveState): NextUp {
  const perBar = beatsPerBar(state.timeSignature)
  const section = state.sections[state.sectionIndex]
  if (state.transport === 'count-in') {
    return { name: section.name, counting: true, bars: Math.ceil(state.countInLeft / perBar), beats: state.countInLeft }
  }
  const at = (name: string, bars: number): NextUp => ({ name, counting: true, bars, beats: (bars - 1) * perBar + perBar - state.beat + 1 })
  const left = section.bars - state.barInSection + 1
  const call = calledName(state)
  if (call) return at(call, state.nextSection !== null || state.activeEvent === 'ending' ? 1 : left)
  if (state.activeEvent === 'ending' || state.joining !== null) return at(endName(state) || 'End', 1)
  if (state.queuedEvent === 'ending') return at(endName(state) || 'Ending', 1)
  if (state.repeat || state.director?.vamp) return { name: section.name, counting: false, bars: 0, beats: 0 }
  const next = state.sections[state.sectionIndex + 1]
  if (next) return at(next.name, left)
  // Without an automatic ending the last section goes round until someone ends it.
  return state.autoEnding ? at(endName(state) || 'Ending', left) : { name: section.name, counting: false, bars: 0, beats: 0 }
}

/** Plain-language line describing what will happen next, for the operator. */
export function describeNext(state: LiveState): string {
  if (state.transport === 'stopped') return state.pad ? `Holding ${keyLabel(state.pad)}. Press Play when you are ready.` : 'Ready. Press Play or Count In.'
  if (state.transport === 'count-in') return `Counting in… ${state.countInLeft} to go`
  const end = endName(state)
  const call = calledName(state)
  if (state.activeEvent === 'ending' && call) return `Next bar: ${call}`
  if (state.joining !== null || (state.activeEvent === 'ending' && end)) return `Next bar: ${end}`
  const parts = [...(state.nextSection !== null ? [call] : []), ...queuedChanges(state)]
  if (parts.length) return `Next bar: ${parts.join(', ')}`
  const section = state.sections[state.sectionIndex]
  const left = section.bars - state.barInSection + 1
  if (call) return `${call} ${left === 1 ? 'after this bar' : `in ${left} bars`}`
  const lastSection = state.sectionIndex === state.sections.length - 1
  if (!state.repeat && lastSection && state.autoEnding) {
    if (end) return `${end} ${left === 1 ? 'after this bar' : `in ${left} bars`}`
    return left === 1 ? 'Ending after this bar' : `Ending in ${left} bars`
  }
  if (!state.repeat && section.transition && left === 2) return `Next bar: ${EVENT_LABEL[section.transition]} (saved)`
  if (state.repeat) return `Holding ${section.name}: repeats until you release Repeat`
  const next = state.sections[state.sectionIndex + 1]
  return next ? `${next.name} in ${left} ${left === 1 ? 'bar' : 'bars'}` : `Last section: ${left} ${left === 1 ? 'bar' : 'bars'} left`
}

export const EVENT_LABEL: Record<BarEvent, string> = { fill: 'Fill', fillLong: 'Long fill', break: 'Break', ending: 'Ending' }
