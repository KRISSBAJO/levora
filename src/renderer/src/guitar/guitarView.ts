/**
 * Where everything on the guitar is, in string-gaps: shared by the 3D picture
 * and by the fingers that play it, so what is touched is what is seen.
 * The neck runs from the left, the thin string on top, as in guitar music.
 */
export interface GuitarView {
  w: number
  h: number
  /** Pixels in one string-gap. */
  unit: number
  /** What can be seen, in gaps. */
  wide: number
  high: number
  /** Where the nut is, from the left edge. */
  nut: number
  /** Where neck and body meet; to the right of it a hand strums. */
  join: number
  /** Where the strings end. */
  bridge: number
  frets: number
  /** How far the strings lie below the middle of the picture. */
  drop: number
}
const BODY = 17.5

export function guitarView(w: number, h: number): GuitarView {
  let high = 15.6
  let wide = (high * w) / h
  // A narrow window shows a little less of the neck before it shows everything smaller.
  if (wide < 33) { wide = 33; high = (wide * h) / w }
  const nut = 2.1
  const join = wide - BODY
  const frets = join > 25 ? 15 : join > 17.5 ? 12 : 9
  return { w, h, unit: w / wide, wide, high, nut, join, bridge: join + 13.6, frets, drop: 1 }
}
/** How far along the strings a fret wire is. */
export function fretX(v: GuitarView, n: number): number {
  return v.nut + ((v.join - 0.5 - v.nut) * (1 - 2 ** (-n / 12))) / (1 - 2 ** (-v.frets / 12))
}
/** The middle of a fret, where the finger goes. An open string is touched on the nut. */
export const fingerX = (v: GuitarView, fret: number): number => (fret <= 0 ? v.nut - 0.75 : fretX(v, fret) - Math.min(0.55, (fretX(v, fret) - fretX(v, fret - 1)) * 0.42))
/** How high a string lies, from the middle string-gap; string 0 is the thick one, at the bottom. */
export const stringY = (string: number): number => string - 2.5
export const toPixels = (v: GuitarView, x: number, y: number): { x: number; y: number } => ({ x: x * v.unit, y: v.h / 2 + (v.drop - y) * v.unit })

export interface Spot {
  /** The string's place as a number: 2.4 is between the third and fourth. */
  y: number
  string: number
  /** On the neck, the fret; over the body, null. */
  fret: number | null
}
/** What is under a finger; null above and below the strings. */
export function spotAt(v: GuitarView, px: number, py: number, reach = 1.1): Spot | null {
  const x = px / v.unit
  const y = v.drop - (py - v.h / 2) / v.unit + 2.5
  if (y < -reach || y > 5 + reach) return null
  const string = Math.max(0, Math.min(5, Math.round(y)))
  if (x >= v.join) return { y, string, fret: null }
  let fret = 0
  while (fret < v.frets && x > fretX(v, fret)) fret++
  return { y, string, fret }
}
/** The strings a pick crosses between two places, in the order it meets them. */
export function crossed(from: number, to: number): number[] {
  const hit: number[] = []
  if (to > from) { for (let s = 0; s < 6; s++) if (from < s && to >= s) hit.push(s) }
  else for (let s = 5; s >= 0; s--) if (from > s && to <= s) hit.push(s)
  return hit
}
/** Knobs on the electric's body, in gaps from the join and from the strings' middle. */
export const KNOBS = { gain: { x: 11.2, y: -5.3 }, tone: { x: 14.6, y: -5.5 }, pickup: { x: 6.7, y: -5.3 } }
