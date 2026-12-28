import { praise, type Recipe } from '@shared/ace'
import type { GenreId } from '@shared/groove'
import type { BandIconName } from '../band/BandIcon'

/** What can be in the band, and the words the engine is sent for each. */
export const PLAYERS = [
  { id: 'kit', name: 'Drum kit', icon: 'snare', words: 'punchy acoustic drum kit' },
  { id: 'talking', name: 'Talking drum', icon: 'talking', words: 'talking drum answering the snare' },
  { id: 'hands', name: 'Congas', icon: 'congas', words: 'congas and hand drums' },
  { id: 'shekere', name: 'Shekere', icon: 'shekere', words: 'shekere and agogo bells' },
  { id: 'bass', name: 'Bass', icon: 'finger', words: 'nimble picked bass guitar' },
  { id: 'guitar', name: 'Guitar', icon: 'guitar', words: 'syncopated clean electric guitars' },
  { id: 'piano', name: 'Piano', icon: 'piano', words: 'gospel piano' },
  { id: 'organ', name: 'Organ', icon: 'organ', words: 'Hammond organ swells' },
  { id: 'brass', name: 'Brass', icon: 'brass', words: 'bright brass stabs' },
  { id: 'strings', name: 'Strings', icon: 'strings', words: 'warm strings' },
  { id: 'pads', name: 'Warm pads', icon: 'pad', words: 'soft atmospheric pads' }
] as const satisfies ReadonlyArray<{ id: string; name: string; icon: BandIconName; words: string }>
export type PlayerId = (typeof PLAYERS)[number]['id']

export interface AiStyle {
  id: GenreId
  name: string
  words: string
  shape: string
  bpm: number
  players: PlayerId[]
}

export const AI_STYLES: AiStyle[] = [
  { id: 'nigerian', name: 'Nigerian praise', words: 'Nigerian fast praise, Yoruba juju and gospel highlife', shape: 'Percussion break, rolling fill, full band return', bpm: 138, players: ['kit', 'talking', 'shekere', 'bass', 'guitar', 'piano', 'organ', 'brass'] },
  { id: 'yoruba', name: 'Yoruba juju', words: 'Yoruba juju gospel, rolling and joyful', shape: 'Talking drum conversation, then the whole band', bpm: 112, players: ['kit', 'talking', 'shekere', 'bass', 'guitar'] },
  { id: 'ghanaian', name: 'Highlife', words: 'Ghanaian gospel highlife, sunny and dancing', shape: 'Guitar opening, steady groove, brass answer', bpm: 116, players: ['kit', 'hands', 'shekere', 'bass', 'guitar', 'brass'] },
  { id: 'southAfrican', name: 'South African', words: 'South African gospel, wide and uplifting', shape: 'Slow opening, strong lift, big finish', bpm: 104, players: ['kit', 'hands', 'bass', 'piano', 'organ'] },
  { id: 'american', name: 'Church drive', words: 'American gospel shout, driving and bright', shape: 'Organ call, band answer, driving finish', bpm: 128, players: ['kit', 'bass', 'guitar', 'piano', 'organ', 'brass'] },
  { id: 'contemporary', name: 'Modern worship', words: 'Contemporary worship, spacious and rising', shape: 'Quiet opening, slow build, full chorus', bpm: 74, players: ['kit', 'bass', 'guitar', 'piano', 'pads'] },
  { id: 'prophetic', name: 'Quiet prayer', words: 'Gentle worship for prayer, still and tender', shape: 'Slow swells with no sudden changes', bpm: 62, players: ['piano', 'strings', 'pads'] },
  { id: 'caribbean', name: 'Caribbean', words: 'Caribbean gospel reggae, relaxed and warm', shape: 'Bass and drums opening, full band, short break', bpm: 84, players: ['kit', 'hands', 'bass', 'guitar', 'organ'] }
]

/** The description sent to the engine for a style and a band. */
export function describe(style: AiStyle, players: readonly PlayerId[]): string {
  if (style.id === 'nigerian' && players.length === style.players.length && style.players.every((p) => players.includes(p))) return praise
  const band = PLAYERS.filter((p) => players.includes(p.id)).map((p) => p.words).join(', ')
  return `Instrumental ${style.words}. ${band ? `${band[0].toUpperCase()}${band.slice(1)}. ` : ''}${style.shape}. Warm wide studio mix, no vocals or speech.`
}

/** A style's own tempo and description, keeping the key and length already chosen. */
export const startRecipe = (style: AiStyle, from: Recipe): Recipe => ({ ...from, bpm: style.bpm, prompt: describe(style, style.players) })
