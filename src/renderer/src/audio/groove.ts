/**
 * Placeholder grooves so Phase 2 can be heard end to end. Phase 4 replaces
 * this with the editable pattern engine and Phase 6 with the curated library;
 * the contract (state in, hits for one beat out) stays the same.
 */
import type { TimeSignature } from '@shared/types'
import { beatsPerBar, type LiveState } from '../live/stageLogic'
import type { DrumSound } from './synthKit'

export interface Hit {
  sound: DrumSound
  /** Position inside the beat, 0 ≤ at < 1. */
  at: number
  /** 0–1. */
  velocity: number
  bus: 'drums' | 'click'
}

const isCompound = (sig: TimeSignature): boolean => sig === '6/8' || sig === '12/8'

/**
 * Everything that should sound on the beat `state` is now on.
 * `prev` is the state on the previous beat (null on the very first beat).
 */
export function hitsForBeat(prev: LiveState | null, state: LiveState, opts: { metronome: boolean }): Hit[] {
  const hits: Hit[] = []
  const perBar = beatsPerBar(state.timeSignature)

  if (state.transport === 'count-in') {
    const total = state.countInBars * perBar
    const countBeat = ((total - state.countInLeft) % perBar) + 1
    hits.push(click(countBeat === 1))
    return hits
  }
  if (state.transport !== 'playing') return hits

  if (opts.metronome) hits.push(click(state.beat === 1))

  const downbeat = state.beat === 1
  const afterTransition = prev?.transport === 'playing' && (prev.activeEvent === 'fill' || prev.activeEvent === 'break')
  if (downbeat && afterTransition && state.activeEvent !== 'break' && state.activeEvent !== 'ending') {
    hits.push(drum('crash', 0, 0.9), drum('kick', 0, 0.95))
  }

  switch (state.activeEvent) {
    case 'break':
      return hits
    case 'ending':
      if (downbeat) hits.push(drum('crash', 0, 1), drum('kick', 0, 1), drum('tomFloor', 0, 0.7))
      return hits
    case 'fill':
      if (state.beat > perBar / 2) {
        hits.push(...fillHits(state, perBar))
        return hits
      }
      break
  }

  hits.push(...grooveHits(state, perBar))
  // A crash already sounds on this downbeat: drop the hi-hat under it.
  if (hits.some((h) => h.sound === 'crash')) return hits.filter((h) => !(h.sound.startsWith('hat') && h.at === 0))
  return hits
}

function click(accent: boolean): Hit {
  return { sound: accent ? 'clickAccent' : 'click', at: 0, velocity: accent ? 1 : 0.75, bus: 'click' }
}

function drum(sound: DrumSound, at: number, velocity: number): Hit {
  return { sound, at, velocity: Math.max(0, Math.min(1, velocity)), bus: 'drums' }
}

/** Base loudness for an intensity of 1–5. */
const level = (intensity: number): number => 0.42 + intensity * 0.11

function grooveHits(s: LiveState, perBar: number): Hit[] {
  return isCompound(s.timeSignature) ? compoundGroove(s) : simpleGroove(s, perBar)
}

/** 4/4, 3/4 and 2/4: the beat is a quarter note, subdivided into sixteenths. */
function simpleGroove(s: LiveState, perBar: number): Hit[] {
  const out: Hit[] = []
  const v = level(s.intensity)
  const b = s.beat
  const praise = s.feel === 'praise'

  // Kick
  const kickOnBeat =
    b === 1 || (perBar === 4 && b === 3) || (praise && s.intensity >= 3) || (perBar === 3 && praise && b === 3)
  if (kickOnBeat) out.push(drum('kick', 0, v + 0.1))
  if (perBar === 4 && b === 2 && s.intensity >= 3) out.push(drum('kick', 0.5, v - 0.05))
  if (praise && perBar === 4 && b === 4 && s.intensity >= 2) out.push(drum('kick', 0.5, v - 0.1))

  // Backbeat
  const backbeat = perBar === 4 ? b === 2 || b === 4 : perBar === 3 ? b !== 1 : b === 2
  if (backbeat) {
    const soft = !praise && s.intensity <= 2
    out.push(drum(soft ? 'rim' : 'snare', 0, soft ? v : v + (perBar === 3 && !praise ? -0.1 : 0.05)))
  }
  if (praise && s.intensity >= 4 && b === perBar) out.push(drum('snare', 0.75, v * 0.35))

  // Cymbals
  if (s.intensity >= 5 && !praise) {
    out.push(drum('ride', 0, v - 0.05), drum('ride', 0.5, v - 0.2))
  } else if (s.intensity === 1) {
    out.push(drum('hatClosed', 0, v - 0.15))
  } else {
    const sixteenths = praise && s.intensity >= 3
    out.push(drum('hatClosed', 0, v - 0.05))
    if (sixteenths) out.push(drum('hatClosed', 0.25, v - 0.3))
    const openOff = (praise && s.intensity >= 4) || (!praise && s.intensity === 4 && b === perBar)
    out.push(drum(openOff ? 'hatOpen' : 'hatClosed', 0.5, v - (openOff ? 0.15 : 0.2)))
    if (sixteenths) out.push(drum('hatClosed', 0.75, v - 0.3))
  }
  return out
}

/** 6/8 and 12/8: the beat is an eighth note, grouped in threes. */
function compoundGroove(s: LiveState): Hit[] {
  const out: Hit[] = []
  const v = level(s.intensity)
  const p = s.beat - 1
  const pos = p % 3
  const group = Math.floor(p / 3)
  const praise = s.feel === 'praise'

  if (pos === 0 && (group % 2 === 0 || praise)) out.push(drum('kick', 0, v + 0.1))
  if (pos === 0 && group % 2 === 1) out.push(drum(!praise && s.intensity <= 2 ? 'rim' : 'snare', 0, v + 0.05))
  if (praise && s.intensity >= 3 && pos === 2) out.push(drum('kick', 0, v - 0.15))

  const cym: DrumSound = s.intensity >= 5 ? 'ride' : 'hatClosed'
  if (s.intensity >= 2 || pos === 0) out.push(drum(cym, 0, pos === 0 ? v - 0.05 : v - 0.25))
  if (praise && s.intensity >= 4) out.push(drum('hatClosed', 0.5, v - 0.35))
  return out
}

/** Second half of the bar: sixteenth notes down the toms, getting louder. */
function fillHits(s: LiveState, perBar: number): Hit[] {
  const compound = isCompound(s.timeSignature)
  const steps = compound ? [0, 0.5] : [0, 0.25, 0.5, 0.75]
  const first = Math.floor(perBar / 2) + 1
  const span = perBar - first + 1
  const progress = (s.beat - first) / span
  const voice: DrumSound = progress < 0.34 ? 'snare' : progress < 0.67 ? (span > 2 ? 'tomHigh' : 'tomMid') : 'tomFloor'
  const v = level(s.intensity)
  return steps.map((at, i) => {
    const sound: DrumSound = voice === 'snare' || i < steps.length / 2 ? voice : voice === 'tomHigh' ? 'tomMid' : voice
    return drum(sound, at, v - 0.15 + (progress + at / span) * 0.35)
  })
}
