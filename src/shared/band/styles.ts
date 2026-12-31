/**
 * How a song sounds: a drum groove and the band that belongs with it. A song
 * that names a style is played in it wherever it is played, whatever the band
 * was last set to for something else.
 */
import { grooveFromSpec } from '../builtinGrooves'
import { GROOVE_LIBRARY } from '../grooveLibrary'
import type { Feel, Groove } from '../groove'
import type { TimeSignature } from '../types'
import { DEFAULT_BAND, drumsFor, type BandSettings, type BassStyle, type Ensemble, type KeysSound } from './settings'

interface Style {
  id: string
  name: string
  /** A groove of the library; it gives the time signature and the feel. */
  groove: string
  /** A usual tempo, until the song's own is known. */
  bpm: number
  /** 2: gentle, 3: lively. Where the song starts from before it builds. */
  level: 2 | 3
  keys: KeysSound
  /** A soft pad under the keys. */
  pad?: true
  bass: BassStyle
  /** Drawbars, when there is an organ. */
  organ?: number[]
  gospelOrgan?: true
  percussion?: Ensemble
  /** A guitar picks along (and horns, in praise). */
  guitar?: true
}

const SOFT = [3, 0, 8, 5, 0, 2, 0, 0, 0]
const CHURCH = [6, 0, 8, 6, 0, 5, 0, 0, 3]
const FULL = [8, 8, 8, 0, 0, 0, 0, 0, 0]

export const SONG_STYLES = [
  { id: 'quiet', name: 'Quiet worship', groove: 'upper-room', bpm: 68, level: 2, keys: 'piano', pad: true, bass: 'finger' },
  { id: 'ballad', name: 'Worship ballad', groove: 'soft-worship', bpm: 72, level: 2, keys: 'piano', bass: 'finger', organ: SOFT },
  { id: 'modern', name: 'Modern worship', groove: 'sa-worship', bpm: 74, level: 2, keys: 'epiano', pad: true, bass: 'finger', guitar: true },
  { id: 'anthem', name: 'Big anthem', groove: 'powerful-worship', bpm: 76, level: 3, keys: 'piano', pad: true, bass: 'finger', guitar: true },
  { id: 'drive', name: 'Upbeat praise', groove: 'driving-praise', bpm: 114, level: 3, keys: 'piano', bass: 'finger', guitar: true },
  { id: 'gospel', name: 'Gospel praise', groove: 'church-drive', bpm: 112, level: 3, keys: 'epiano', bass: 'gospel', organ: FULL, gospelOrgan: true, percussion: 'gospel' },
  { id: 'swing', name: 'Gospel swing', groove: 'gospel-shuffle-44', bpm: 96, level: 3, keys: 'piano', bass: 'gospel', organ: FULL, gospelOrgan: true },
  { id: 'sway', name: 'Swaying 6/8', groove: 'healing-rain-68', bpm: 58, level: 2, keys: 'piano', pad: true, bass: 'finger', guitar: true },
  { id: 'waltz', name: 'Hymn in three', groove: 'hymn-34', bpm: 88, level: 2, keys: 'piano', bass: 'finger', organ: CHURCH },
  { id: 'hymn', name: 'Gentle hymn', groove: 'hymn-ballad-44', bpm: 78, level: 2, keys: 'piano', bass: 'finger', organ: CHURCH },
  { id: 'march', name: 'Marching hymn', groove: 'hymn-march-44', bpm: 104, level: 3, keys: 'piano', bass: 'finger', organ: CHURCH },
  { id: 'highlife', name: 'Highlife praise', groove: 'highlife-sunrise', bpm: 116, level: 3, keys: 'epiano', bass: 'african', guitar: true, percussion: 'highlife' },
  { id: 'naija', name: 'Nigerian praise', groove: 'nigerian-moderate-praise', bpm: 112, level: 3, keys: 'piano', bass: 'african', organ: FULL, gospelOrgan: true, percussion: 'nigerian', guitar: true },
  { id: 'afro68', name: 'African 6/8', groove: 'african-worship-68', bpm: 60, level: 2, keys: 'piano', bass: 'finger', organ: SOFT, percussion: 'worship' }
] as const satisfies readonly Style[]
export type StyleId = (typeof SONG_STYLES)[number]['id']
const STYLES: readonly (Style & { id: StyleId })[] = SONG_STYLES

export const isStyle = (v: unknown): v is StyleId => STYLES.some((s) => s.id === v)
export const styleOf = (id: StyleId): Style => STYLES.find((s) => s.id === id)!

const made = new Map<StyleId, Groove>()
/** The style's drums. The same object each time, so the drummer does not start over. */
export function styleGroove(id: StyleId): Groove {
  let g = made.get(id)
  if (!g) {
    const s = styleOf(id)
    const source = grooveFromSpec(GROOVE_LIBRARY.find((x) => x.key === s.groove)!)
    g = { ...source, id: `style:${id}`, name: s.name, bpm: s.bpm, ...(s.guitar ? { fullBand: true } : {}) }
    made.set(id, g)
  }
  return g
}
export const styleMeter = (id: StyleId): TimeSignature => styleGroove(id).timeSignature
export const styleFeel = (id: StyleId): Feel => styleGroove(id).feel

/** The style's band. What the operator set for the whole service, such as the key change, stays. */
export function styleBand(id: StyleId, own: BandSettings): BandSettings {
  const s = styleOf(id)
  return {
    ...DEFAULT_BAND,
    ...(s.guitar ? { production: true } : {}),
    bass: { on: true, style: s.bass },
    keys: { on: true, sound: s.keys, padUnder: s.pad === true },
    organ: { ...DEFAULT_BAND.organ, on: !!s.organ, style: s.gospelOrgan ? 'gospel' : 'worship', drawbars: s.organ ?? DEFAULT_BAND.organ.drawbars },
    percussion: { on: !!s.percussion, ensemble: s.percussion ?? 'worship', drums: drumsFor(s.percussion ?? 'worship') },
    arrangement: 'build',
    transpose: own.transpose,
    followLive: own.followLive
  }
}
