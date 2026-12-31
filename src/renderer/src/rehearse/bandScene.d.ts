import type { PlayerId } from './bandView'
export interface BandScene {
  size(w: number, h: number): void
  /** Who is in the band now; the others wait in the dark. */
  players(on: Partial<Record<PlayerId, boolean>>, lead: PlayerId | null): void
  /** Whether the music runs, and the light it stands in. */
  mood(playing: boolean, praise: boolean, energy: number): void
  /** Someone sounds a note now, for so many milliseconds. */
  note(who: PlayerId, midi: number, velocity: number, length: number, fingers: unknown): void
  ease(): void
  silence(): void
  dispose(): void
}
export function mountBand(canvas: OffscreenCanvas, options: { calm: boolean; ratio: number; onLost(): void }): BandScene | null
