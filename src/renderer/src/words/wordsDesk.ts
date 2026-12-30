/** Lets pedals, phones and the projector window turn the slides of Words Only, whichever page is in front. */
import type { RemoteWords } from '@shared/remote'

export interface WordsHands {
  step(d: 1 | -1): void
  black(): void
}
let hands: WordsHands | null = null
let now: RemoteWords | null = null
const listeners = new Set<() => void>()

export const wordsDesk = {
  /** What the room sees while Words Only has the screen, else null. */
  now: (): RemoteWords | null => now,
  show(next: RemoteWords | null): void {
    if (JSON.stringify(next) === JSON.stringify(now)) return
    now = next
    for (const l of listeners) l()
  },
  subscribe(l: () => void): () => void {
    listeners.add(l)
    return () => void listeners.delete(l)
  },
  hold(h: WordsHands): () => void {
    hands = h
    return () => {
      if (hands === h) hands = null
    }
  },
  /** Runs what a pedal or phone asked. True when it is not for the band: either it turned a slide, or the church plays and Levora must stay silent. */
  take(action: string): boolean {
    if (action === 'next-words') hands?.step(1)
    else if (action === 'previous-words') hands?.step(-1)
    else if (action === 'blank-words') hands?.black()
    else return !!now && (action === 'play' || action === 'count-in' || action === 'pad')
    return true
  }
}
