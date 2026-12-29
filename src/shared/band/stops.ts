/**
 * The organ's stops: nine ranks that sound a key at other pitches as well, each on or off.
 * Kept as one number, a bit for each.
 */
export interface Stop {
  /** As written on an organ: the length of its longest pipe. */
  feet: string
  name: string
  /** Semitones from the key. */
  at: number
  /** On the tonewheel organ: a drawbar, 0–8, or a tone of its own beside them. */
  bar?: number
  tone?: number
  /** Beside the main rank, on the pipe organ. */
  rank: number
}
export const STOPS: readonly Stop[] = [
  { feet: '16', name: 'Deep', at: -12, bar: 8, rank: 0.8 },
  { feet: '5⅓', name: 'Rich', at: 7, bar: 6, rank: 0.34 },
  { feet: '8', name: 'Main', at: 0, bar: 8, rank: 1 },
  { feet: '4', name: 'Clear', at: 12, bar: 6, rank: 0.7 },
  { feet: '2⅔', name: 'Reedy', at: 19, tone: 0.6, rank: 0.8 },
  { feet: '2', name: 'Bright', at: 24, tone: 0.55, rank: 0.46 },
  { feet: '1⅗', name: 'Sweet', at: 28, tone: 0.45, rank: 0.42 },
  { feet: '1⅓', name: 'Crisp', at: 31, tone: 0.42, rank: 0.26 },
  { feet: '1', name: 'Sparkle', at: 36, tone: 0.38, rank: 0.26 }
]
export const ALL_STOPS = 2 ** STOPS.length - 1
export const MAIN = 1 << 2
/** The four that are drawbars. */
export const DRAWN = 0b1111
/** A little of the high drawbars is always there: it is the organ's own color. */
const OWN = [0, 0, 0, 0, 0, 3, 0, 0, 2]
export const hasStop = (stops: number, i: number): boolean => (stops & (1 << i)) !== 0
export const flipStop = (stops: number, i: number): number => stops ^ (1 << i)
/** The stops a sound comes with. */
export const madeStops = (sound: string): number => (sound === 'organ' ? DRAWN : MAIN)
export const isOrgan = (sound: string): boolean => sound === 'organ' || sound === 'pipes'

/** The nine drawbars these stops pull out. */
export const barsOf = (stops: number): number[] => STOPS.map((s, i) => (s.bar && hasStop(stops, i) ? s.bar : OWN[i]))
/** How loud each tone beside the drawbars is. */
export const tonesOf = (stops: number): number[] => STOPS.map((s, i) => (s.tone && hasStop(stops, i) ? s.tone : 0))
/** How loud each rank sounds. More of them are fuller, not many times louder. */
export function ranksOf(stops: number): number[] {
  const on = STOPS.map((s, i) => (hasStop(stops, i) ? s.rank : 0))
  const sum = on.reduce((a, b) => a + b, 0)
  return on.map((r) => (sum > 1 ? r / sum ** 0.25 : r))
}
