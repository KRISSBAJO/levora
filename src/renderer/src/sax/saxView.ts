/**
 * Where a horn and its notes are: shared by the 3D picture and by the
 * finger that plays it, so what is touched is what is seen. The horn lies with
 * its bell to the left, so low notes are on the left, as on a piano.
 */
import type { SaxZone } from '@shared/band/sax'

export interface SaxView {
  w: number
  h: number
  /** Pixels in one unit. */
  unit: number
  wide: number
  high: number
  /** Height of the tube, from the middle of the picture. */
  axis: number
  /** Where the body turns into the bell, and where the neck begins. */
  left: number
  right: number
  /** Size of the horn against the drawing. */
  scale: number
}
export function saxView(w: number, h: number): SaxView {
  const high = 10
  const wide = (high * w) / h
  const left = Math.max(1.3, Math.min(3.45, wide * 0.17)), right = wide - Math.max(1.6, wide * 0.19)
  return { w, h, unit: h / high, wide, high, axis: -1.75, left, right, scale: Math.max(0.42, Math.min(1, (right - left) / 15.5)) }
}
/** Along the tube, 0 the lowest note and 1 the highest. */
export const noteX = (v: SaxView, i: number, many: number): number => v.left - 0.4 * v.scale + ((v.right - v.left + 0.6 * v.scale) * (i + 0.5)) / many
export const toPixels = (v: SaxView, x: number, y: number): { x: number; y: number } => ({ x: x * v.unit, y: v.h / 2 - y * v.unit })
/** The note under a finger; past either end it is the last one. Null when the finger is not on the horn. */
export function zoneAt(v: SaxView, list: SaxZone[], px: number, py: number, reach = 2.5): SaxZone | null {
  const x = px / v.unit, y = (v.h / 2 - py) / v.unit
  if (Math.abs(y - v.axis) > reach || !list.length) return null
  const a = v.left - 0.4 * v.scale, b = v.right + 0.2 * v.scale
  return list[Math.max(0, Math.min(list.length - 1, Math.floor(((x - a) / (b - a)) * list.length)))]
}
