/**
 * Seamless worship: how one song becomes the next. Pure rules, no sound.
 *
 * - stop: the song ends and the stage waits (as it always did).
 * - pad: the song ends into a soft held chord, for talking and prayer. The
 *   next song is ready underneath it and starts when the operator says so.
 * - straight: the next song starts on the very next downbeat. Close tempos
 *   are joined by a fill that leans into the new key and glides to the new
 *   speed; far ones end, then count one bar in over the held chord.
 */
import { detectKey, keyName } from './coordination'
import { noteName, parseChordLine, pitchClass } from './harmony'

export type After = 'stop' | 'pad' | 'straight'
export const AFTERS: readonly After[] = ['stop', 'pad', 'straight']
export const isAfter = (v: unknown): v is After => AFTERS.includes(v as After)

export interface SongKey {
  /** 0 = C … 11 = B. */
  tonic: number
  minor: boolean
}

export const sameKey = (a: SongKey | null, b: SongKey | null): boolean => a === b || (!!a && !!b && a.tonic === b.tonic && a.minor === b.minor)
export const moveKey = (k: SongKey, semitones: number): SongKey => ({ ...k, tonic: (((k.tonic + semitones) % 12) + 12) % 12 })
export const keyLabel = (k: SongKey): string => keyName(k.tonic, k.minor)

/** A key as people write it ("G", "Bb minor", "F#m"), or null. */
export function readKey(text: string): SongKey | null {
  const m = /^\s*([A-Ga-g][#b♯♭]?)\s*(m(?!aj)|min|minor)?/i.exec(text)
  const tonic = m ? pitchClass(m[1][0].toUpperCase() + m[1].slice(1)) : null
  return tonic === null ? null : { tonic, minor: !!m![2] }
}

/** A song's key: as written on it, or heard in its chords. Null when it has neither. */
export function findKey(written: string, chordLines: string[]): SongKey | null {
  const heard = detectKey(chordLines.flatMap((l) => parseChordLine(l).flat()))
  return readKey(written) ?? (heard && { tonic: heard.tonic, minor: heard.minor })
}

/** The chord that leads home to a key: its dominant seventh. */
export const leadingChord = (k: SongKey): string => {
  const flat = keyLabel(k).length > 1 && keyLabel(k)[1] === 'b' || k.tonic === 5
  return `${noteName(k.tonic + 7, flat)}7`
}

/** Tempos a band can slide between in one bar without anyone noticing a gear change. */
export const closeTempos = (from: number, to: number): boolean => Math.max(from, to) / Math.min(from, to) <= 1.2

/** The tempo at a beat of the bar that joins two songs, 1-based: an even glide. */
export const glide = (from: number, to: number, beat: number, perBar: number): number => Math.round(from * (to / from) ** (beat / (perBar + 1)))

/**
 * The held chord: root and fifth low down, then root, ninth and fifth above.
 * No third, so it is at home under a major song, a minor one, or a prayer.
 */
export function padNotes(k: SongKey): number[] {
  const root = 41 + ((k.tonic - 5 + 12) % 12) // F2 to E3
  return [root, root + 7, root + 12, root + 14, root + 19, root + 24]
}
