import type { GuitarId } from '@shared/band/guitar'
import type { GuitarView } from './guitarView'
export interface Finger { string: number; fret: number; name: string }
export interface GuidePoint { string: number; fret: number; root: boolean }
export interface GuitarStage {
  size(view: GuitarView): void
  /** Which guitar, and the light it stands in. */
  dress(kind: GuitarId, tint: string): void
  knobs(at: { gain: number; tone: number; pickup: number }): void
  capo(fret: number): void
  /** Where the chord's fingers are. */
  hold(fingers: Finger[]): void
  guide(points: GuidePoint[]): void
  pluck(string: number, fret: number, power: number, muted: boolean): void
  still(string: number): void
  dispose(): void
}
export function mountGuitar(canvas: OffscreenCanvas, options: { calm: boolean; ratio: number; onLost(): void }): GuitarStage | null
