/**
 * The guests of the rehearsal room: a guitar, a saxophone and a trumpet that
 * play along with the band. The guitar keeps the rhythm; the horns leave the
 * verses to the singers and answer in the gaps.
 */
import type { Feel, GenreId } from '../groove'
import type { RhythmId } from './guitar'
import { soloBar, type FeelId, type PhraseId } from './sax'

export const GUESTS = [
  { id: 'guitar', name: 'Guitar' },
  { id: 'sax', name: 'Sax' },
  { id: 'trumpet', name: 'Trumpet' }
] as const
export type GuestId = (typeof GUESTS)[number]['id']
export type HornId = Exclude<GuestId, 'guitar'>

/** How a groove is phrased by a horn. */
export function guestFeel(genre: GenreId | undefined, feel: Feel): FeelId {
  if (feel === 'worship') return genre === 'american' ? 'smooth' : 'worship'
  if (genre === 'igbo' || genre === 'ghanaian' || genre === 'yoruba' || genre === 'african' || genre === 'caribbean') return 'highlife'
  if (genre === 'american' || genre === 'hymns' || genre === 'contemporary') return 'gospel'
  return 'praise'
}
type Event = 'ending' | 'break' | string | null

/** The guitar's rhythm for a bar; `free` rests it. */
export function guestRhythm(genre: GenreId | undefined, feel: FeelId, intensity: number, event: Event): RhythmId {
  if (event === 'ending') return 'ring'
  if (event === 'break') return 'free'
  if (genre === 'caribbean') return 'island'
  if (feel === 'highlife') return 'highlife'
  if (feel === 'praise') return 'praise'
  if (feel === 'gospel') return intensity >= 3 ? 'funk' : 'worship'
  return intensity <= 1 ? 'ring' : intensity === 2 ? 'picking' : 'worship'
}

export interface HornBar {
  who: HornId
  /** Both horns are here, so they take turns and join for the loud moments. */
  both: boolean
  section: string
  /** From 1, and how many the section has. */
  bar: number
  bars: number
  /** Counted from the top of the song. */
  count: number
  intensity: number
  feel: FeelId
  event: Event
}
const CHORUS = /chorus|refrain|hook|praise|vamp/i
const OPEN = /intro|interlude|instrumental|solo|turnaround/i
/** What a horn plays from this bar, or nothing: most bars belong to the singers. */
export function hornBar(o: HornBar): PhraseId | null {
  if (o.event === 'ending') return 'ending'
  if (o.event === 'break') return null
  const mine = !o.both || (Math.floor((o.count - 1) / 2) % 2 === 0) === (o.who === 'sax')
  // The last bar lifts everyone into what comes next.
  if (o.bar === o.bars && o.bars >= 4) {
    if (o.intensity >= 4) return o.who === 'trumpet' && o.feel !== 'worship' && o.feel !== 'smooth' ? 'fanfare' : 'rise'
    return mine ? 'rise' : null
  }
  if (OPEN.test(o.section)) return mine ? soloBar(o.feel, o.count - 1, o.who === 'sax' ? 'alto' : 'open') : null
  const place = (o.bar - 1) % 4
  if (CHORUS.test(o.section)) {
    if (o.bar === 1 && o.intensity >= 4) return 'shout'
    if (place === 1 && o.intensity >= 3) return mine ? 'riff' : null
    return place === 3 && mine ? 'answer' : null
  }
  return place === 3 && mine ? (o.intensity <= 2 ? 'swell' : 'answer') : null
}
