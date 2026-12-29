/**
 * A part played by hand and kept: every note with its place in the song, so
 * it follows the song when a section is repeated, left out or called early,
 * and when the tempo or the key changes. Pure data and arithmetic.
 */
import { isOwn } from './handKeys'
import { readScene, type HandScene } from './handPanel'

/** A place in the song. Without the band there are no sections: `section` is −1. */
export interface Place {
  section: number
  /** The first time through this section is 0, the next 1. */
  visit: number
  /** From 1, in the section. */
  bar: number
}
export interface PartNote extends Place {
  /** Beats into the bar, from 0. */
  beat: number
  /** Beats. */
  length: number
  midi: number
  velocity: number
  hand?: 'low' | 'high'
  /** Which of the part's scenes. */
  scene: number
}
export type PartMove = Place & { beat: number; what: 'bend' | 'mod' | 'knob' | 'pedal'; value: number; scene: number }

export interface HandPart {
  id: string
  name: string
  made: string
  /** The song it belongs to; '' for free play. */
  song: string
  /** Played with the band, so it knows its sections. Otherwise it goes round every `bars` bars. */
  withBand: boolean
  bars: number
  perBar: number
  bpm: number
  /** The key it was played in, 0 = C, or null if the song had none. */
  tonic: number | null
  split: number
  level: number
  scenes: HandScene[]
  notes: PartNote[]
  moves: PartMove[]
  /** The band plays it in this song, in place of its own keys. */
  given: boolean
}

export const MOST_NOTES = 12000
export const placeKey = (p: Place): string => `${p.section}/${p.visit}/${p.bar}`

/** Follows the song from beat to beat, counting how often each section has come round. */
export class Whereabouts {
  private visits = new Map<number, number>()
  private last: { section: number; bar: number } | null = null
  at(section: number, bar: number): Place {
    // The same section starting over, or going back for its last line, is another time through.
    if (this.last?.section !== section || bar < this.last.bar) this.visits.set(section, (this.visits.get(section) ?? -1) + 1)
    this.last = { section, bar }
    return { section, bar, visit: this.visits.get(section)! }
  }
  reset(): void {
    this.visits.clear()
    this.last = null
  }
}

/** The part, sorted into bars for playing. */
export class PartBook {
  private notes = new Map<string, PartNote[]>()
  private moves = new Map<string, PartMove[]>()
  private visits = new Map<string, number>()
  constructor(readonly part: HandPart) {
    const put = <T extends Place>(m: Map<string, T[]>, x: T): void => {
      const k = placeKey(x)
      const row = m.get(k)
      if (row) row.push(x)
      else m.set(k, [x])
      const bar = `${x.section}/${x.bar}`
      this.visits.set(bar, Math.max(this.visits.get(bar) ?? 0, x.visit))
    }
    part.notes.forEach((n) => put(this.notes, n))
    part.moves.forEach((n) => put(this.moves, n))
  }
  /** Where to look for what is played at a place. Later times through than were ever played use the last. */
  private from(p: Place, songBar: number): Place {
    if (!this.part.withBand) return { section: -1, visit: 0, bar: ((songBar - 1) % Math.max(1, this.part.bars)) + 1 }
    return { ...p, visit: Math.min(p.visit, this.visits.get(`${p.section}/${p.bar}`) ?? 0) }
  }
  /** What starts within a beat (from 1) of a bar. */
  beat(p: Place, songBar: number, beat: number): { notes: PartNote[]; moves: PartMove[] } {
    const k = placeKey(this.from(p, songBar))
    const here = (x: { beat: number }): boolean => Math.min(this.part.perBar - 1, Math.max(0, Math.floor(x.beat + 1e-6))) === beat - 1
    return { notes: (this.notes.get(k) ?? []).filter(here), moves: (this.moves.get(k) ?? []).filter(here) }
  }
}

/** Semitones from the key a part was played in to the key now, the short way round. */
export const partShift = (from: number | null, to: number | null): number => (from === null || to === null ? 0 : ((((to - from) % 12) + 18) % 12) - 6)

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {})
const num = (v: unknown, lo: number, hi: number): number | null => (typeof v === 'number' && v >= lo && v <= hi ? v : null)
const text = (v: unknown, or = ''): string => (typeof v === 'string' ? v.trim().slice(0, 80) : or)

/** Reads a saved part, or null if it is damaged beyond use. */
export function readPart(input: unknown): HandPart | null {
  const p = obj(input)
  const scenes = (Array.isArray(p.scenes) ? p.scenes : []).map((s) => readScene(s)).filter((s): s is HandScene => !!s)
  if (typeof p.id !== 'string' || !p.id || !scenes.length || !Array.isArray(p.notes)) return null
  const place = (v: Record<string, unknown>): (Place & { beat: number; scene: number }) | null => {
    const [section, visit, bar, beat] = [num(v.section, -1, 500), num(v.visit, 0, 500), num(v.bar, 1, 5000), num(v.beat, -1, 32)]
    return section === null || visit === null || bar === null || beat === null ? null : { section, visit, bar, beat, scene: num(v.scene, 0, scenes.length - 1) ?? 0 }
  }
  const notes = (p.notes as unknown[]).slice(0, MOST_NOTES).flatMap((x): PartNote[] => {
    const n = obj(x)
    const at = place(n)
    const [length, midi, velocity] = [num(n.length, 0, 2000), num(n.midi, 0, 127), num(n.velocity, 0, 1)]
    return at && length !== null && midi !== null && velocity !== null ? [{ ...at, length, midi, velocity, ...(n.hand === 'low' || n.hand === 'high' ? { hand: n.hand } : {}) }] : []
  })
  if (!notes.length) return null
  const moves = (Array.isArray(p.moves) ? (p.moves as unknown[]) : []).slice(0, MOST_NOTES).flatMap((x): PartMove[] => {
    const m = obj(x)
    const at = place(m)
    const value = num(m.value, -1, 1)
    return at && value !== null && ['bend', 'mod', 'knob', 'pedal'].includes(m.what as string) ? [{ ...at, value, what: m.what as PartMove['what'] }] : []
  })
  return {
    id: p.id, name: text(p.name) || 'My part', made: text(p.made), song: typeof p.song === 'string' ? p.song : '', withBand: p.withBand === true,
    bars: Math.round(num(p.bars, 1, 5000) ?? 1), perBar: num(p.perBar, 1, 24) ?? 4, bpm: num(p.bpm, 20, 400) ?? 72, tonic: num(p.tonic, 0, 11), split: num(p.split, 21, 108) ?? 60,
    level: num(p.level, 0, 1.5) ?? 1, scenes, notes, moves, given: p.given === true
  }
}

/** Sounds only this computer has are named by recordings that do not travel. */
export const hasOwnSounds = (s: HandScene): boolean => s.layers.some((l) => l && isOwn(l.sound))
