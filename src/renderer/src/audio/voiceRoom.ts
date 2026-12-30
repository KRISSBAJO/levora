/**
 * How much may sound at once. With eight layers and the pedal down, notes
 * already let go can add up to more than a computer plays in time, and the
 * sound breaks up. The least missed go first: let go, then oldest.
 */
import type { HandSound } from '@shared/band/handKeys'

/** What one note takes, in hundredths of the sound card's time; measured in the running app, where it is several times what a test bench says. */
const COST: Partial<Record<HandSound, number>> = {
  piano: 0.72, concert: 0.74, epiano: 0.8, tines: 0.96, organ: 0.93, pad: 0.8, strings: 0.64, choir: 0.82, softChoir: 0.82, shimmer: 1.22, glass: 0.87, dream: 1.23,
  bells: 1.13, pipes: 0.68, brass: 1.18, lead: 0.81, kora: 0.71, kalimba: 0.71, sub: 0.81,
  ballad: 1.21, bright: 1.1, crystal: 1.21, air: 1.21, analog: 1.09, fanfare: 1.04, velvet: 1.09, glide: 0.69, pulse: 1.09
}
export const costOf = (s: HandSound): number => COST[s] ?? 0.8
/** A third of the time, while the band leaves that much. */
export const MOST_COST = 34
/** What a band this full leaves for the player's hands: each of its notes takes about 0.4, beside the mixer and the effects. */
export const besideBand = (voices: number): number => Math.max(12, Math.min(MOST_COST, 42 - 0.4 * voices))

interface Entry {
  cost: number
  freed: boolean
  cut(): void
}
export class VoiceRoom {
  private entries = new Set<Entry>()
  /** As much as this computer has shown it can do. */
  private room: number
  /** As much as the band leaves. */
  private left = Infinity
  constructor(private most = MOST_COST) {
    this.room = most
  }
  /** The sound has broken up: this computer, just now, manages less than thought. */
  tighten(): void {
    if (!this.entries.size) return
    this.room = Math.max(this.most / 4, Math.min(this.room, this.load) * 0.7)
    this.shed(this.load - this.room)
  }
  /** Has had to make do with less. */
  get tight(): boolean {
    return Math.min(this.room, this.left) < this.most * 0.75
  }
  /** The band has grown or thinned out. Counts from the next note on: nothing held stops for it. */
  share(left: number): void {
    this.left = left
  }
  /** Called now and then while all is well: room comes back slowly. */
  ease(): void {
    this.room = Math.min(this.most, this.room + this.most / 240)
  }
  get load(): number {
    let sum = 0
    for (const e of this.entries) sum += e.cost
    return sum
  }
  /** Takes a note in, making room for it first. `cut` fades a note at once. */
  add(cost: number, cut: () => void): { free(): void; gone(): void } {
    this.shed(this.load + cost - Math.min(this.room, this.left))
    const e: Entry = { cost, freed: false, cut }
    this.entries.add(e)
    return { free: () => { e.freed = true }, gone: () => void this.entries.delete(e) }
  }
  private shed(over: number): void {
    for (const freed of [true, false]) {
      for (const e of this.entries) {
        if (over <= 1e-9) break
        if (freed && !e.freed) continue
        this.entries.delete(e)
        over -= e.cost
        e.cut()
      }
    }
  }
}
