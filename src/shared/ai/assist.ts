/**
 * Level 1, musical assistance: groove recommendations, suggested fills and
 * pattern variations. Plain rules a drummer would use, written down so the
 * reasons can be shown; no network and no trained model.
 */
import {
  GENRE_LABEL,
  beatsInBar,
  clonePattern,
  stepsPerBar,
  type Feel,
  type GenreId,
  type Groove,
  type Pattern,
  type PartId,
  type Track
} from '../groove'
import type { InstrumentId } from '../kit'
import type { TimeSignature } from '../types'
import { seeded } from './random'

/* ---------- groove recommendations ---------- */

export interface GrooveContext {
  bpm: number
  timeSignature: TimeSignature
  feel: Feel
  /** Preferred style, if the operator or the song has one. */
  genre?: GenreId | null
  /** Groove ids played recently: a little variety is preferred. */
  recent?: string[]
}

export interface GrooveRecommendation {
  groove: Groove
  /** 0–1. */
  score: number
  reasons: string[]
}

/**
 * Grooves that fit the meter, feel, tempo and style, best first. Grooves in
 * another meter are never suggested: the drummer would play in the wrong time.
 */
export function recommendGrooves(grooves: Groove[], ctx: GrooveContext, limit = 5): GrooveRecommendation[] {
  const out: GrooveRecommendation[] = []
  for (const g of grooves) {
    if (g.timeSignature !== ctx.timeSignature) continue
    if (!g.parts.mainA?.tracks.length) continue
    const reasons: string[] = []
    let score = 0
    if (g.feel === ctx.feel) {
      score += 0.35
      reasons.push(`${ctx.feel === 'praise' ? 'Praise' : 'Worship'} feel`)
    }
    // Tempo: full marks within 6 %, nothing past 30 %.
    const off = Math.abs(g.bpm - ctx.bpm) / ctx.bpm
    const tempo = Math.max(0, 1 - Math.max(0, off - 0.06) / 0.24)
    score += 0.35 * tempo
    if (off <= 0.06) reasons.push(`Written for ${g.bpm} BPM, close to ${Math.round(ctx.bpm)}`)
    else if (tempo > 0) reasons.push(`Written for ${g.bpm} BPM`)
    if (ctx.genre && g.genre === ctx.genre) {
      score += 0.2
      reasons.push(GENRE_LABEL[g.genre])
    }
    const complete = (['intro', 'mainB', 'fillLong'] as PartId[]).filter((p) => g.parts[p]?.tracks.length).length
    score += 0.03 * complete
    if (ctx.recent?.includes(g.id)) score -= 0.05
    out.push({ groove: g, score: Math.max(0, Math.min(1, score)), reasons })
  }
  return out.sort((a, b) => b.score - a.score || a.groove.name.localeCompare(b.groove.name)).slice(0, limit)
}

/* ---------- suggested fills ---------- */

export interface SectionInfo {
  name: string
  intensity?: number
  feel?: Feel
}

export interface FillSuggestion {
  event: 'fill' | 'fillLong' | 'break'
  reason: string
  /** 0–1: how standard this move is. */
  confidence: number
}

const kind = (name: string): string => name.trim().toLowerCase().replace(/\s*\d+$/, '')

/**
 * What a drummer would usually play in the last bar before `next`. Null when
 * the music should just carry on.
 */
export function suggestTransition(current: SectionInfo, next: SectionInfo | null, intensity: number): FillSuggestion | null {
  if (!next) return null
  const from = kind(current.name)
  const to = kind(next.name)
  const nextIntensity = next.intensity ?? intensity
  if (nextIntensity <= intensity - 2) return { event: 'break', reason: `${next.name} is much softer: leave space`, confidence: 0.65 }
  if (to === 'bridge') return { event: 'fillLong', reason: `Lead into the ${next.name} with a long fill`, confidence: 0.7 }
  if (to === 'chorus' && from !== 'chorus') return { event: 'fill', reason: `Lift into the ${next.name}`, confidence: 0.75 }
  if (nextIntensity > intensity) return { event: 'fill', reason: `${next.name} is stronger`, confidence: 0.7 }
  if (to === 'outro' || to === 'tag') return { event: 'fill', reason: `Mark the ${next.name}`, confidence: 0.6 }
  if (from !== to) return { event: 'fill', reason: `New section: ${next.name}`, confidence: 0.55 }
  return null
}

/* ---------- pattern variations ---------- */

export type VariationKind = 'ghosts' | 'kick' | 'hats' | 'fill'
export const VARIATION_LABEL: Record<VariationKind, string> = {
  ghosts: 'Ghost notes on the snare',
  kick: 'Kick variation',
  hats: 'Hi-hat and cymbal colour',
  fill: 'New fill'
}

const isStrongStep = (i: number, spb: number): boolean => i % spb === 0
const track = (p: Pattern, id: InstrumentId): Track | undefined => p.tracks.find((t) => t.instrument === id)

/** The row for an instrument; with `always`, one that plays at every intensity (fills must always sound). */
function ensureTrack(p: Pattern, g: Pick<Groove, 'timeSignature' | 'stepsPerBeat'>, id: InstrumentId, always = false): Track {
  let t = always ? p.tracks.find((x) => x.instrument === id && x.minIntensity === 1 && x.maxIntensity === 5) : track(p, id)
  if (!t) {
    t = { instrument: id, minIntensity: 1, maxIntensity: 5, steps: new Array(stepsPerBar(g) * p.bars).fill(0) }
    p.tracks.push(t)
  }
  return t
}

/**
 * A variation of one part. The backbone is kept (kick on one, the backbeat,
 * the time-keeping hand), so it still sits with the band; only the details
 * change. `amount` is 0–1, `seed` makes it repeatable.
 */
export function makeVariation(g: Groove, part: PartId, kindOf: VariationKind, amount = 0.5, seed = 1): Pattern {
  if (kindOf === 'fill') return generateFill(g, part === 'fillLong' ? 'long' : 'short', amount, seed)
  const rand = seeded(seed)
  const src = g.parts[part] ?? g.parts.mainA
  const p = src ? clonePattern(src) : { bars: 1, tracks: [] }
  const spb = g.stepsPerBeat
  const per = stepsPerBar(g)
  const beats = beatsInBar(g.timeSignature)
  const backbeat = (i: number): boolean => {
    const beat = Math.floor((i % per) / spb)
    return i % spb === 0 && (beats === 4 ? beat === 1 || beat === 3 : beats === 3 ? beat === 1 : beat === Math.floor(beats / 2))
  }

  if (kindOf === 'ghosts') {
    const snare = ensureTrack(p, g, 'snare')
    for (let i = 0; i < snare.steps.length; i++) {
      if (snare.steps[i] || isStrongStep(i, spb) || backbeat(i)) continue
      // Ghosts just before and after the backbeat are the most idiomatic.
      const nearBack = backbeat(i + 1) || backbeat(i - 1)
      if (rand() < amount * (nearBack ? 0.7 : 0.2)) snare.steps[i] = 0.2 + rand() * 0.12
    }
    snare.minIntensity = Math.min(snare.minIntensity, 1)
  } else if (kindOf === 'kick') {
    const kick = ensureTrack(p, g, 'kick')
    for (let i = 0; i < kick.steps.length; i++) {
      if (i % per === 0) {
        kick.steps[i] = Math.max(kick.steps[i], 0.9) // always on one
        continue
      }
      if (backbeat(i)) continue // keep the backbeat clear for the snare
      if (kick.steps[i] && !isStrongStep(i, spb) && rand() < amount * 0.4) kick.steps[i] = 0
      else if (!kick.steps[i] && !isStrongStep(i, spb) && rand() < amount * 0.18) kick.steps[i] = 0.6 + rand() * 0.2
    }
  } else {
    // Open the hi-hat at the end of a phrase; ride bell colour at high intensity.
    const hat = track(p, 'hatClosed')
    if (hat) {
      const open = ensureTrack(p, g, 'hatOpen')
      for (let b = 0; b < p.bars; b++) {
        const last = b * per + per - spb + (spb > 1 ? spb / 2 : 0)
        const i = Math.floor(last)
        if (hat.steps[i] && rand() < 0.4 + amount * 0.6) {
          open.steps[i] = hat.steps[i]
          hat.steps[i] = 0
        }
      }
      for (let i = 0; i < hat.steps.length; i++) {
        if (hat.steps[i] && !isStrongStep(i, spb)) hat.steps[i] = Math.max(0.15, hat.steps[i] * (0.75 + rand() * 0.2))
      }
    } else {
      const ride = ensureTrack(p, g, 'ride')
      for (let i = 0; i < ride.steps.length; i += spb) if (!ride.steps[i] && rand() < amount * 0.5) ride.steps[i] = 0.5
    }
  }
  p.tracks = p.tracks.filter((t) => t.steps.some((v) => v > 0))
  return p
}

/**
 * A one-bar fill in the groove's meter: groove first, then down the toms to
 * the floor tom. Long fills use the whole bar; louder with `energy`.
 */
export function generateFill(g: Pick<Groove, 'timeSignature' | 'stepsPerBeat' | 'parts'>, length: 'short' | 'long', energy = 0.5, seed = 1): Pattern {
  const rand = seeded(seed)
  const spb = g.stepsPerBeat
  const per = stepsPerBar(g)
  const start = length === 'long' ? 0 : Math.floor(per / 2)
  const base = g.parts.mainA ? clonePattern(g.parts.mainA) : { bars: 1, tracks: [] }
  const p: Pattern = {
    bars: 1,
    // The groove keeps going until the fill starts.
    tracks: base.tracks.map((t) => ({ ...t, steps: t.steps.slice(0, per).map((v, i) => (i < start ? v : 0)) }))
  }
  const voices: InstrumentId[] = ['snare', 'tomHigh', 'tomMid', 'tomFloor']
  const span = per - start
  // Hits on every step at high energy, every other step at low energy.
  const stride = energy > 0.6 || spb <= 2 ? 1 : 2
  for (let i = start; i < per; i += stride) {
    const progress = (i - start) / span
    let voice = voices[Math.min(voices.length - 1, Math.floor(progress * voices.length))]
    if (rand() < 0.15) voice = voices[Math.max(0, voices.indexOf(voice) - 1)] // a little back-and-forth
    const t = ensureTrack(p, g, voice, true)
    const accent = i % spb === 0 ? 0.15 : 0
    t.steps[i] = Math.min(1, 0.55 + energy * 0.3 + accent + progress * 0.1)
  }
  // Kick under the last beat pushes into the crash on one.
  const kick = ensureTrack(p, g, 'kick', true)
  kick.steps[per - spb] = Math.max(kick.steps[per - spb], 0.8)
  p.tracks = p.tracks.filter((t) => t.steps.some((v) => v > 0))
  return p
}
