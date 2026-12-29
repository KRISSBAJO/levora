/**
 * Where the 3D piano stands in the picture. The scene and the page share this, so the keys
 * that are touched lie exactly over the keys that are seen. One white key is one unit wide;
 * x runs along the keys, y is up from their tops, and z is towards the player.
 */
const BLACK = new Set([1, 3, 6, 8, 10])
export const isBlack = (midi: number): boolean => BLACK.has(((midi % 12) + 12) % 12)

export const KEY = { long: 7.4, black: 4.66, blackWide: 0.6, blackHigh: 0.62, cheek: 1.25, lip: 0.85 }

export interface Range { first: number; last: number }
/** How many keys fit: a whole piano when there is room, and fewer where fingers need them wide. */
export function rangeFor(width: number): Range {
  if (width >= 1560) return { first: 21, last: 108 }
  const octaves = Math.max(2, Math.min(6, Math.floor(width / 215)))
  const first = octaves >= 6 ? 24 : octaves >= 4 ? 36 : 48
  return { first, last: first + octaves * 12 }
}
/** The same number of keys, moved by octaves until this one is among them. */
export function moveTo(range: Range, midi: number): Range {
  if (midi < 21 || midi > 108) return range
  const span = range.last - range.first
  let { first } = range
  while (midi < first) first -= 12
  while (midi > first + span) first += 12
  // Past the end of a real piano, the last key is the end.
  if (first < 21) first = 21
  if (first + span > 108) first = 108 - span
  return first === range.first ? range : { first, last: first + span }
}
export function whitesIn({ first, last }: Range): number {
  let n = 0
  for (let m = first; m <= last; m++) if (!isBlack(m)) n++
  return n
}
/** The left edge of a white key, or the middle of a black one, in white keys from the left. */
export function placeOf(midi: number, first: number): number {
  let n = 0
  for (let m = first; m < midi; m++) if (!isBlack(m)) n++
  return n
}

export interface View { eye: [number, number, number]; pitch: number; tanV: number; aspect: number }
const WIDE = 0.3
/** The camera: the front edge fills the width, and lies along the bottom. */
export function viewFor(w: number, h: number, whites: number): View {
  const aspect = w / Math.max(1, h)
  // A tall picture is seen more from above, so the strings fill it.
  const pitch = aspect < 1.3 ? 0.98 : 0.86
  const tanV = WIDE / aspect
  const depth = (whites / 2 + KEY.cheek) / WIDE
  const drop = -depth * tanV * 0.955
  const sin = Math.sin(pitch), cos = Math.cos(pitch)
  // From the middle of the front edge, back along the way the camera looks.
  const y = -KEY.lip + sin * depth - cos * drop
  const z = 0.5 + cos * depth + sin * drop
  return { eye: [whites / 2, y, z], pitch, tanV, aspect }
}
/** A place in the scene as x·d, y·d and d, in pixels of the picture. */
function seen(v: View, w: number, h: number, x: number, y: number, z: number): [number, number, number] {
  const sin = Math.sin(v.pitch), cos = Math.cos(v.pitch)
  const dx = x - v.eye[0], dy = y - v.eye[1], dz = z - v.eye[2]
  const d = -dy * sin - dz * cos
  const up = dy * cos - dz * sin
  return [(w / 2) * (dx / (v.tanV * v.aspect) + d), (h / 2) * (d - up / v.tanV), d]
}
export function toScreen(v: View, w: number, h: number, x: number, y: number, z: number): { x: number; y: number } {
  const [a, b, d] = seen(v, w, h, x, y, z)
  return { x: a / d, y: b / d }
}
/** The place at this height that a pixel shows. */
export function fromScreen(v: View, w: number, h: number, px: number, py: number, y: number): { x: number; z: number } {
  const sin = Math.sin(v.pitch), cos = Math.cos(v.pitch)
  const across = ((px / w) * 2 - 1) * v.tanV * v.aspect, up = (1 - (py / h) * 2) * v.tanV
  const t = (y - v.eye[1]) / (up * cos - sin)
  return t > 0 ? { x: v.eye[0] + across * t, z: v.eye[2] - (cos + up * sin) * t } : { x: v.eye[0], z: -Infinity }
}
/** Where a string runs, across the piano. */
export const stringX = (midi: number, range: Range, whites: number): number => ((midi - range.first + 0.5) / (range.last - range.first + 1)) * (whites - 0.9) + 0.45
/** What can be touched inside the grand at a pixel: the tuning pins, the dampers, or a string. */
export function insideAt(v: View, w: number, h: number, px: number, py: number, range: Range, whites: number): { part: 'pins' | 'dampers' | 'strings'; midi: number } | null {
  const pins = fromScreen(v, w, h, px, py, -0.2)
  const top = fromScreen(v, w, h, px, py, 0.9)
  const { x } = fromScreen(v, w, h, px, py, 0.5)
  if (x < 0 || x > whites || pins.z > -8.6) return null
  const midi = Math.max(range.first, Math.min(range.last, range.first + Math.floor(((x - 0.45) / (whites - 0.9)) * (range.last - range.first + 1))))
  return { part: pins.z > -14.9 ? 'pins' : top.z <= -17.7 && top.z >= -20.3 ? 'dampers' : 'strings', midi }
}
/** Lays a flat box of `wide` by `tall` pixels along the tops of the keys, its top edge at their far end. */
export function layFlat(v: View, w: number, h: number, whites: number, wide: number, tall: number): string {
  const at = (px: number, py: number) => seen(v, w, h, (px / wide) * whites, 0, -KEY.long + (py / tall) * KEY.long)
  const c = at(0, 0)
  const a = at(1, 0).map((n, i) => n - c[i]), b = at(0, 1).map((n, i) => n - c[i])
  // Kept near 1, so the browser rounds nothing away.
  const k = 1 / c[2]
  return `matrix3d(${[a[0], a[1], 0, a[2], b[0], b[1], 0, b[2], 0, 0, c[2], 0, c[0], c[1], 0, c[2]].map((n) => (n * k).toFixed(9)).join(',')})`
}
/** Where a black key's top is seen to lie, among the tops of the white keys: left, width and length, in white keys. */
export function overWhites(v: View, middle: number): { left: number; wide: number; top: number; long: number } {
  const k = v.eye[1] / (v.eye[1] - KEY.blackHigh)
  const x = (n: number) => v.eye[0] + (n - v.eye[0]) * k
  const z = (n: number) => v.eye[2] + (n - v.eye[2]) * k
  const left = x(middle - KEY.blackWide / 2)
  const back = Math.max(-KEY.long, z(-KEY.long))
  return { left, wide: x(middle + KEY.blackWide / 2) - left, top: back + KEY.long, long: z(-KEY.long + KEY.black) - back }
}

/* ---------- the panels behind the keys ---------- */

/** A sloping panel: where its middle is, and how far it leans towards the player. */
export const ORGAN = { y: 0.6, z: -11.6, tilt: 0.3 }
export const SYNTH = { y: 0.5, z: -14.6, tilt: 0.16 }
export function organTabs(whites: number): { x: number; z: number; wide: number; deep: number }[] {
  const each = (whites * 0.82) / 10
  return Array.from({ length: 10 }, (_, i) => ({ x: (i - 4.5) * each, z: 0.15, wide: each * 0.88, deep: 3.3 }))
}
export function synthSpots(whites: number): { wide: number; dials: { x: number; z: number; r: number }[]; buttons: { x: number; z: number; wide: number }[] } {
  const wide = Math.max(7, Math.min(12, whites * 0.3))
  const side = whites / 2 + KEY.cheek - wide / 2 - 1
  const r = Math.min(1, side * 0.16)
  const dials = [-1, 1].flatMap((s) => [-3.5, 0.75].flatMap((z) => (s < 0 ? [0.8, 0.32] : [0.32, 0.8]).map((k) => ({ x: s * (wide / 2 + side * k), z, r }))))
  const each = (side - 0.4) / 5
  const buttons = [-1, 1].flatMap((s) => Array.from({ length: 5 }, (_, i) => ({ x: s < 0 ? -(wide / 2 + 0.6 + (4.5 - i) * each) : wide / 2 + 0.6 + (i + 0.5) * each, z: 4, wide: each * 0.88 })))
  return { wide, dials, buttons }
}
/** The part of the picture that a flat piece of a panel fills. */
export function rectOf(v: View, w: number, h: number, on: typeof ORGAN, middle: number, x: number, y: number, z: number, wide: number, deep: number): { x: number; y: number; w: number; h: number } {
  const sin = Math.sin(on.tilt), cos = Math.cos(on.tilt)
  const at = [-1, 1].flatMap((i) => [-1, 1].map((j) => { const dz = z + (j * deep) / 2; return toScreen(v, w, h, middle + x + (i * wide) / 2, on.y + y * cos - dz * sin, on.z + y * sin + dz * cos) }))
  const xs = at.map((p) => p.x), ys = at.map((p) => p.y)
  const left = Math.min(...xs), top = Math.min(...ys)
  return { x: left, y: top, w: Math.max(...xs) - left, h: Math.max(...ys) - top }
}
