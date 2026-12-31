/**
 * Lets an instrument nobody is playing cost nothing. The audio thread works out
 * everything that is joined to the speakers, silent or not; a reverb and echo
 * running for a resting player take the time the others need.
 */
export class Doze {
  private awake = false
  private timer = 0
  private quiet = 0

  /** `rings` is how long the instrument still sounds once its last note has ended, in seconds, or null while one is held. */
  constructor(private out: AudioNode, private dest: AudioNode, private rings: () => number | null) {}

  /** Call before every note. */
  stir(): void {
    this.quiet = 0
    if (!this.awake) {
      this.awake = true
      this.out.connect(this.dest)
    }
    if (!this.timer) this.timer = window.setInterval(() => this.look(), 1000)
  }
  private look(): void {
    const tail = this.rings()
    if (tail === null) { this.quiet = 0; return }
    if (++this.quiet > tail + 1) this.end()
  }
  end(): void {
    window.clearInterval(this.timer)
    this.timer = 0
    if (this.awake) this.out.disconnect(this.dest)
    this.awake = false
  }
}

/** Joins two parts of a sound only while the second is wanted, letting it fade before it goes. */
export class Joint {
  private on = false
  private timer = 0
  constructor(private from: AudioNode, private to: AudioNode) {}
  set(on: boolean, linger = 0.5): void {
    if (on === this.on) return
    this.on = on
    if (!on) this.timer = window.setTimeout(() => { this.timer = 0; try { this.from.disconnect(this.to) } catch { /* the instrument has gone */ } }, linger * 1000)
    else if (this.timer) { window.clearTimeout(this.timer); this.timer = 0 }
    else this.from.connect(this.to)
  }
}
