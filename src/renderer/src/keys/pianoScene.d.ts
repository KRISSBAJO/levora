import type { Range, View } from './pianoView'
export type Body = 'grand' | 'organ' | 'synth'
export interface PianoStage {
  size(w: number, h: number, range: Range, view: View): void
  body(kind: Body, tint: string): void
  light(midi: number, color: string, on: boolean, strength: number, who: string): void
  /** How far the pedal holds the dampers up, 0–1, and how far the pins are turned, −1 to 1. */
  inside(foot: number, tune: number): void
  /** How each tab, or each knob and button, stands: 0–1. */
  panel(values: number[]): void
  clear(who: string): void
  dispose(): void
}
export function mountPiano(canvas: OffscreenCanvas, options: { calm: boolean; ratio: number; onLost(): void }): PianoStage | null
