import type { Shape, SynthPatch } from '@shared/band/synthPatches'

export type SynthEvent =
  | { type: 'on'; id: number; at: number; midi: number; velocity: number }
  | { type: 'damp'; id: number; at: number; lift: number }
  | { type: 'off' | 'cut'; id: number; at: number }

export const PLAIN: Shape
export class Synth {
  constructor(rate: number, patch: SynthPatch, shape?: Partial<Shape>)
  voices: { id: number }[]
  /** Notes that have ended since last asked. */
  ended: number[]
  shape: Shape
  cents: number
  push(e: SynthEvent): void
  process(left: Float32Array, right: Float32Array, frame: number): void
}
