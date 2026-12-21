/**
 * Chords for the band: chord symbols as church musicians write them
 * ("G", "Em7", "C/E", "D7sus4", "Bb", "F#m", "Cmaj7", "Ab2"), a chord line
 * per section with bars separated by "|" ("G D | Em C"), and transposition.
 */

const NOTE_NAMES_SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
const NOTE_NAMES_FLAT = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B']
const LETTER: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }

/** Pitch class (0 = C) of a note name like "F#", "Bb", "Eb". Null if not a note. */
export function pitchClass(name: string): number | null {
  const m = /^([A-Ga-g])([#b♯♭]?)$/.exec(name.trim())
  if (!m) return null
  const acc = m[2] === '#' || m[2] === '♯' ? 1 : m[2] === 'b' || m[2] === '♭' ? -1 : 0
  return (LETTER[m[1].toUpperCase()] + acc + 12) % 12
}

export type ChordQuality = 'major' | 'minor' | 'dominant' | 'major7' | 'minor7' | 'diminished' | 'augmented' | 'sus' | 'power'

export interface Chord {
  /** As written. */
  symbol: string
  root: number
  /** The note in the bass (slash chords), else the root. */
  bass: number
  quality: ChordQuality
  /** Chord tones as semitones above the root (always includes 0). */
  intervals: number[]
}

/** Reads a chord symbol; null if it is not one. "N.C." or "-" is no chord. */
export function parseChord(symbol: string): Chord | null {
  const s = symbol.trim()
  const m = /^([A-G][#b♯♭]?)([^/]*)(?:\/([A-G][#b♯♭]?))?$/.exec(s)
  if (!m) return null
  const root = pitchClass(m[1])
  if (root === null) return null
  const q = m[2]
  const bass = m[3] ? pitchClass(m[3]) : root
  if (bass === null) return null
  let quality: ChordQuality = 'major'
  let intervals = [0, 4, 7]
  if (/^(m|min|-)(?!aj)/.test(q)) {
    quality = /7/.test(q) ? 'minor7' : 'minor'
    intervals = quality === 'minor7' ? [0, 3, 7, 10] : [0, 3, 7]
    if (/b5/.test(q)) intervals = [0, 3, 6, 10]
  } else if (/^(dim|°|o)/.test(q)) {
    quality = 'diminished'
    intervals = /7/.test(q) ? [0, 3, 6, 9] : [0, 3, 6]
  } else if (/^(aug|\+)/.test(q)) {
    quality = 'augmented'
    intervals = [0, 4, 8]
  } else if (/^(maj|M|Δ)/.test(q)) {
    quality = 'major7'
    intervals = [0, 4, 7, 11]
  } else if (/^5$/.test(q)) {
    quality = 'power'
    intervals = [0, 7]
  } else if (/sus/.test(q)) {
    quality = 'sus'
    intervals = /sus2/.test(q) ? [0, 2, 7] : [0, 5, 7]
    if (/7/.test(q)) intervals.push(10)
  } else if (/^(7|9|11|13)/.test(q)) {
    quality = 'dominant'
    intervals = [0, 4, 7, 10]
  } else if (q !== '' && !/^(2|6|add\d+|add)/.test(q)) {
    return null
  }
  return { symbol: s, root, bass, quality, intervals }
}

/** The chords of a chord line, one array per bar ("G D | Em C" → [[G, D], [Em, C]]). Unknown symbols are skipped. */
export function parseChordLine(line: string): Chord[][] {
  if (!line.trim()) return []
  return line
    .split('|')
    .map((bar) =>
      bar
        .trim()
        .split(/\s+/)
        .filter(Boolean)
        .map(parseChord)
        .filter((c): c is Chord => c !== null)
    )
    .filter((bar) => bar.length > 0)
}

/** Symbols that are not chords, so the editor can point them out. */
export function badChords(line: string): string[] {
  return line
    .split(/[|\s]+/)
    .filter(Boolean)
    .filter((t) => !parseChord(t))
}

/**
 * The chord sounding at a beat: the bar's chords share it evenly
 * ("G D" in 4/4 = G on beats 1–2, D on 3–4). The line repeats if the
 * section is longer than it.
 */
export function chordAt(bars: Chord[][], barIndex: number, beatIndex: number, beatsPerBar: number): Chord | null {
  if (!bars.length) return null
  const bar = bars[((barIndex % bars.length) + bars.length) % bars.length]
  const per = beatsPerBar / bar.length
  return bar[Math.min(bar.length - 1, Math.floor(beatIndex / per))]
}

/** Whether a key name is flat-side (so transposed chords are spelled with flats). */
function prefersFlats(key: string): boolean {
  return /^(F|Bb|Eb|Ab|Db|Gb|Cb)(\s|m|$)/.test(key.trim()) || /^[A-G]b/.test(key.trim()) || /^(Dm|Gm|Cm|Fm|Bbm|Ebm)/.test(key.trim())
}

/** Moves a chord symbol by `semitones`, keeping its quality ("Em7" +2 → "F#m7"). */
export function transposeChord(symbol: string, semitones: number, flats = false): string {
  const m = /^([A-G][#b♯♭]?)([^/]*)(?:\/([A-G][#b♯♭]?))?$/.exec(symbol.trim())
  if (!m) return symbol
  const names = flats ? NOTE_NAMES_FLAT : NOTE_NAMES_SHARP
  const move = (n: string): string => names[(((pitchClass(n) ?? 0) + semitones) % 12 + 12) % 12]
  return move(m[1]) + m[2] + (m[3] ? `/${move(m[3])}` : '')
}

/** Moves a whole chord line, keeping its bars. `toKey` decides sharps or flats. */
export function transposeLine(line: string, semitones: number, toKey = ''): string {
  const flats = prefersFlats(toKey)
  return line.replace(/[A-G][#b♯♭]?[^\s|/]*(?:\/[A-G][#b♯♭]?)?/g, (sym) => (parseChord(sym) ? transposeChord(sym, semitones, flats) : sym))
}

/** Semitones from one key to another ("G" → "A" = 2), the shortest way. */
export function keyDistance(from: string, to: string): number {
  const a = pitchClass(from.trim().split(/[\sm]/)[0] ?? '')
  const b = pitchClass(to.trim().split(/[\sm]/)[0] ?? '')
  if (a === null || b === null) return 0
  const d = (b - a + 12) % 12
  return d > 6 ? d - 12 : d
}

/** Moves a key name ("Bb" +2 → "C", "G minor" +1 → "G# minor"). */
export function transposeKey(key: string, semitones: number): string {
  const m = /^([A-G][#b♯♭]?)(.*)$/.exec(key.trim())
  if (!m) return key
  const flats = prefersFlats(key) || semitones < 0
  return (flats ? NOTE_NAMES_FLAT : NOTE_NAMES_SHARP)[((pitchClass(m[1])! + semitones) % 12 + 12) % 12] + m[2]
}

export const noteName = (pc: number, flats = false): string => (flats ? NOTE_NAMES_FLAT : NOTE_NAMES_SHARP)[((pc % 12) + 12) % 12]
