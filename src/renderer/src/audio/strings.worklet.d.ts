export const LOWEST: number
export const HIGHEST: number
export const UNDAMPED: number
export class Strings {
  constructor(rate: number)
  lift: number
  quiet: boolean
  re: Float32Array
  key(midi: number, down: boolean): void
  still(): void
  process(input: Float32Array | undefined, left: Float32Array, right: Float32Array): void
}
