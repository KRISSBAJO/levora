/**
 * Musical humanization: instead of plain random spread, each instrument
 * moves the way players do.
 * - The kick stays on the grid; the snare backbeat sits a little behind in
 *   worship and on top in praise; the hi-hat leans ahead in praise.
 * - Downbeats are strongest; off-beat hi-hats alternate loud and soft, like
 *   a real hand; ghost notes stay soft.
 * - Timing wanders slowly (a random walk), not note by note, so the feel
 *   breathes without sounding sloppy. Less spread at high intensity.
 */
import type { Feel } from '../live/stageLogic'
import type { Hit, Rand } from './grooveEngine'

export interface HumanizeContext {
  feel: Feel
  intensity: number
  /** 0-based beat in the bar. */
  beatIndex: number
  beatsPerBar: number
}

const ms = (n: number): number => n / 1000

export class SmartHumanizer {
  /** Slow timing drift, seconds; one per limb. */
  private drift = { feet: 0, hands: 0 }

  constructor(private readonly rand: Rand = Math.random) {}

  reset(): void {
    this.drift = { feet: 0, hands: 0 }
  }

  /** Called once per beat with that beat's hits (drum hits only; the click is never moved). */
  apply(hits: Hit[], ctx: HumanizeContext): Hit[] {
    const r = (): number => this.rand() * 2 - 1
    const tight = 1 - (ctx.intensity - 1) * 0.12 // 1 at intensity 1, 0.52 at 5
    // Random walk, pulled back to the grid so it never wanders far.
    this.drift.feet = this.drift.feet * 0.8 + r() * ms(1.2) * tight
    this.drift.hands = this.drift.hands * 0.85 + r() * ms(2) * tight
    const backbeat = ctx.beatsPerBar >= 4 ? ctx.beatIndex % 2 === 1 : ctx.beatIndex === Math.floor(ctx.beatsPerBar / 2)
    return hits.map((h) => {
      if (h.bus !== 'drums') return h
      const onBeat = h.at === 0
      let shift = 0
      let velocity = h.velocity
      switch (h.sound) {
        case 'kick':
          shift = this.drift.feet + r() * ms(1.5)
          if (onBeat && ctx.beatIndex === 0) velocity *= 1.05
          break
        case 'snare':
        case 'rim':
          if (velocity < 0.4) {
            velocity *= 0.85 + this.rand() * 0.15 // ghosts stay soft
            shift = this.drift.hands + r() * ms(4)
          } else {
            shift = this.drift.hands + (backbeat && onBeat ? ms(ctx.feel === 'worship' ? 7 : 2) : 0) + r() * ms(2.5)
            velocity *= 0.96 + this.rand() * 0.08
          }
          break
        case 'hatClosed':
        case 'hatOpen':
        case 'ride':
        case 'shaker':
        case 'tambourine':
          shift = this.drift.hands + (ctx.feel === 'praise' ? -ms(3) : 0) + r() * ms(3)
          // Strong-weak hand pattern: on the beat louder, between beats softer.
          velocity *= onBeat ? 1.02 + this.rand() * 0.06 : 0.78 + this.rand() * 0.1
          break
        default:
          shift = this.drift.hands + r() * ms(3)
          velocity *= 0.95 + this.rand() * 0.1
      }
      return { ...h, shift, velocity: Math.max(0.02, Math.min(1, velocity)) }
    })
  }
}
