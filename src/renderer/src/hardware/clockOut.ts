import type { HandBeat } from '../audio/handRig'

const CLOCK = 0xf8
const START = 0xfa
const STOP = 0xfc

/**
 * MIDI clock for other music software: 24 pulses to a quarter note, Start on
 * the first downbeat and Stop when the band stops. The pulses run through the
 * count-in, so the other program knows the tempo before it has to play.
 */
export class ClockOut {
  /** Audio time to the computer's own clock, evened out: the audio clock moves in small jumps. */
  private offset: number | null = null
  private startedAt: number | null = null

  constructor(
    private readonly send: (byte: number, at: number) => void,
    /** When a moment on the audio clock is heard, on the performance.now() clock, ms. */
    private readonly heardAt: (time: number) => number,
    private readonly now: () => number = () => performance.now()
  ) {}

  beat(b: HandBeat | null): void {
    if (!b) return this.stop()
    const raw = this.heardAt(b.time) - b.time * 1000
    this.offset = this.offset === null || Math.abs(raw - this.offset) > 30 ? raw : this.offset + (raw - this.offset) * 0.1
    const at = b.time * 1000 + this.offset
    if (b.countIn) this.stop() // a new song counted in: the other program waits for its downbeat too
    else if (this.startedAt === null && b.beat === 1) {
      this.startedAt = at - 1
      this.send(START, this.startedAt)
    }
    const n = b.compound ? 12 : 24
    for (let i = 0; i < n; i++) this.send(CLOCK, at + (i * b.length * 1000) / n)
  }

  /** Never before a Start that is still on its way, or the other program would run on alone. */
  stop(): void {
    if (this.startedAt !== null) this.send(STOP, Math.max(this.now(), this.startedAt + 1))
    this.startedAt = null
  }
}
