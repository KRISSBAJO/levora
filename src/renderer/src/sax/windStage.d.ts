import type { SaxZone } from '@shared/band/sax'
import type { SaxView } from './saxView'
export interface WindScene<Fingers = unknown> {
  size(view: SaxView): void
  /** Which horn, and the light it stands in. */
  dress(kind: string, tint: string): void
  /** The notes to touch along the horn. */
  zones(list: SaxZone[]): void
  /** Fingers go down and the horn sounds. */
  blow(midi: number, fingers: Fingers, force: number): void
  /** How hard it is blown, while it sounds. */
  breath(force: number): void
  rest(): void
  dispose(): void
}
export type MountWind<Fingers> = (canvas: OffscreenCanvas, options: { calm: boolean; ratio: number; onLost(): void }) => WindScene<Fingers> | null
