/**
 * Plays the patterns of the Keys Studio, and keeps moving sounds on the beat.
 *
 * With the band it follows the band's own beats. Without it, it keeps time by
 * itself at the stage tempo, from the moment the first key goes down. Notes
 * are placed on the audio clock a few hundredths of a second ahead, so a
 * change of chord is heard from the very next note.
 */
import { patternNotes, type HeldKey, type PatternId } from '@shared/band/handPlay'
import type { HandSound, Held } from '@shared/band/handKeys'
import type { HandBeat } from './handRig'
import { createTickSource, type TickSource } from './timer'

export interface HandOutput {
  now(): number
  playHand(sound: HandSound, midi: number, velocity: number, delay?: number, layer?: number, scene?: string): Held
  moveHand(beat: HandBeat): void
  restHand(): void
}
export interface FreeTime {
  /** Seconds in a beat. */
  length: number
  perBar: number
  compound: boolean
}

interface Hand {
  layer: number
  scene: string
  sound: HandSound
  pattern: PatternId
  /** With the time each one counts from, and to. */
  keys: Map<number, HeldKey & { from: number; to: number }>
  next: number
  /** Every step up to here has been played. */
  done: number
}

/** How far ahead notes and beats are placed, seconds. */
const AHEAD = 0.05
/** A chord this late was meant for the step just gone. */
const CATCH = 0.06
const BEATS_AHEAD = 0.14

export class HandPlayer {
  private hands = new Map<string, Hand>()
  private beats: (HandBeat & { moved?: boolean })[] = []
  private band = false
  private needed = false
  private wanted = false
  private ringing: { held: Held; hand: Hand; from: number; until: number }[] = []
  private watchers = new Set<(midi: number, delay: number, length: number) => void>()

  constructor(private out: HandOutput, private free: () => FreeTime, private ticks: TickSource = createTickSource()) {}

  /** Runs only while a layer has a pattern or moves. */
  need(on: boolean): void {
    this.wanted = on
    if (on && !this.needed) {
      this.needed = true
      this.ticks.start(() => this.tick())
    } else if (!on && !this.hands.size) this.end()
  }
  private end(): void {
    if (!this.needed) return
    this.needed = false
    this.ticks.stop()
    this.quiet()
    this.out.restHand()
    if (!this.band) this.beats = []
  }

  /** A beat of the band, a little before it is heard; null when the band stops. */
  bandBeat(beat: HandBeat | null): void {
    if (!beat) {
      // Keys still held carry on from the same place.
      this.band = false
      return
    }
    if (!this.band) this.beats = this.beats.filter((b) => b.time < beat.time - 0.01)
    this.band = true
    this.beats.push(beat)
    this.trim()
    if (this.needed) this.tick()
  }

  onNote(l: (midi: number, delay: number, length: number) => void): () => void {
    this.watchers.add(l)
    return () => this.watchers.delete(l)
  }

  /** The first key after a silence: without the band, the bar starts here. */
  begin(): void {
    if (this.band || this.hands.size) return
    this.beats = []
  }

  add(layer: number, scene: string, sound: HandSound, pattern: PatternId, midi: number, velocity: number, delay = 0): Held {
    const now = this.out.now()
    const id = `${layer}/${scene}`
    let hand = this.hands.get(id)
    if (!hand || hand.sound !== sound || hand.pattern !== pattern) this.hands.set(id, (hand = { layer, scene, sound, pattern, keys: new Map(), next: 0, done: now - CATCH }))
    const mine = hand
    const key = mine.next++
    // A hair early, so a chord set for a beat counts on that beat.
    mine.keys.set(key, { midi, velocity, from: delay > 0.02 ? now + delay - 0.005 : 0, to: Infinity })
    return {
      release: (delay = 0) => {
        const k = mine.keys.get(key)
        if (k && delay > 0.02) k.to = this.out.now() + delay - 0.005
        else mine.keys.delete(key)
        this.tidy(id, mine)
      }
    }
  }

  private tidy(id: string, hand: Hand): void {
    if (hand.keys.size || this.hands.get(id) !== hand) return
    this.hands.delete(id)
    // Placed for a step that has not come yet: the next chord will play that step instead.
    const now = this.out.now()
    this.ringing = this.ringing.filter((r) => {
      if (r.hand !== hand || r.from <= now) return true
      r.held.cancel?.()
      r.held.release()
      return false
    })
  }

  /** Lets go of every note now. */
  quiet(): void {
    for (const r of this.ringing) r.held.release()
    this.ringing = []
    this.hands.clear()
  }
  dispose(): void {
    this.wanted = false
    this.quiet()
    this.end()
    this.ticks.close?.()
    this.watchers.clear()
  }

  private trim(): void {
    const now = this.out.now()
    while (this.beats.length > 1 && this.beats[0].time + this.beats[0].length < now - 0.5) this.beats.shift()
  }

  /** Public for tests. */
  tick(): void {
    const now = this.out.now()
    this.ringing = this.ringing.filter((r) => {
      if (r.until > now) return true
      r.held.release()
      return false
    })
    // Patterns held from the scene before have been let go.
    if (!this.wanted && !this.hands.size) return this.end()
    // A new audio device starts its clock again from zero.
    if (this.beats.length && this.beats[0].time > now + 1) {
      for (const h of this.hands.values()) h.done = now
      this.ringing.forEach((r) => r.held.release())
      this.ringing = []
      this.beats = this.beats.filter((b) => b.time < now + 1)
    }
    for (const [id, h] of this.hands) {
      for (const [key, k] of h.keys) if (k.to <= now) h.keys.delete(key)
      this.tidy(id, h)
    }
    if (!this.band) this.keepTime(now)
    for (const b of this.beats) {
      if (b.moved || b.time > now + BEATS_AHEAD) continue
      b.moved = true
      if (b.time + b.length > now) this.out.moveHand(b)
    }
    const until = now + AHEAD
    this.beats.forEach((b, i) => {
      const next = this.beats[i + 1]?.time ?? Infinity
      const per = b.compound ? 2 : 4
      for (let s = 0; s < per; s++) {
        const time = b.time + (b.length * s) / per
        if (time > until || time < now - CATCH || time > next - 0.01) continue
        this.step((b.beat - 1) * per + s, time, b.length / per, b.compound, now)
      }
    })
    for (const h of this.hands.values()) h.done = Math.max(h.done, until)
  }

  private keepTime(now: number): void {
    const { length, perBar, compound } = this.free()
    let last: HandBeat | undefined = this.beats.at(-1)
    // Nothing to follow, or left far behind by a stall: start a new bar.
    if (!last || last.time + last.length < now - 0.25) {
      last = { time: now + 0.025, length, perBar, compound, bar: 1, beat: 1 }
      this.beats = [last]
    }
    while (last.time + last.length < now + BEATS_AHEAD) {
      const over: boolean = last.beat >= perBar
      last = { time: last.time + last.length, length, perBar, compound, bar: last.bar + (over ? 1 : 0), beat: over ? 1 : last.beat + 1 }
      this.beats.push(last)
    }
    this.trim()
  }

  private step(step: number, time: number, sixteenth: number, compound: boolean, now: number): void {
    const delay = Math.max(0, time - now)
    for (const h of this.hands.values()) {
      if (time <= h.done) continue
      const keys = [...h.keys.values()].filter((k) => k.from <= time && time < k.to)
      for (const n of patternNotes(h.pattern, step, compound, keys)) {
        const length = n.length * sixteenth
        this.ringing.push({ held: this.out.playHand(h.sound, n.midi, n.velocity, delay, h.layer, h.scene), hand: h, from: time, until: time + length })
        for (const w of this.watchers) w(n.midi, delay * 1000, length * 1000)
      }
    }
  }
}
