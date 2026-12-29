/**
 * How much may sound at once. With eight layers and the pedal down, notes
 * already let go can add up to more than a computer plays in time, and the
 * sound breaks up. The least missed go first: let go, then oldest.
 */
import type { HandSound } from '@shared/band/handKeys'

/** What one note takes, in hundredths of what a processor core can do; measured. */
const COST: Partial<Record<HandSound, number>> = {
  piano: 0.18, concert: 0.16, epiano: 0.16, tines: 0.33, organ: 0.13, pad: 0.19, strings: 0.08, choir: 0.19, softChoir: 0.19, shimmer: 0.48, glass: 0.2, dream: 0.55,
  bells: 0.46, pipes: 0.06, brass: 0.57, lead: 0.2, kora: 0.13, kalimba: 0.13, sub: 0.2,
  // Made in one place each, which takes less out of the rest than so many nodes: counted at half.
  ballad: 0.39, bright: 0.38, crystal: 0.39, air: 0.41, analog: 0.23, fanfare: 0.2, velvet: 0.21, glide: 0.4, pulse: 0.3
}
export const costOf = (s: HandSound): number => COST[s] ?? 0.2
export const MOST_COST = 14

interface Entry {
  cost: number
  freed: boolean
  cut(): void
}
export class VoiceRoom {
  private entries = new Set<Entry>()
  constructor(private most = MOST_COST) {}
  get load(): number {
    let sum = 0
    for (const e of this.entries) sum += e.cost
    return sum
  }
  /** Takes a note in, making room for it first. `cut` fades a note at once. */
  add(cost: number, cut: () => void): { free(): void; gone(): void } {
    let over = this.load + cost - this.most
    for (const freed of [true, false]) {
      for (const e of this.entries) {
        if (over <= 1e-9) break
        if (freed && !e.freed) continue
        this.entries.delete(e)
        over -= e.cost
        e.cut()
      }
    }
    const e: Entry = { cost, freed: false, cut }
    this.entries.add(e)
    return { free: () => { e.freed = true }, gone: () => void this.entries.delete(e) }
  }
}
