import type { TimeSignature } from '@shared/types'
import type { StageSlot } from './songStage'
import type { Readiness } from './readiness'
import { beatsPerBar } from './stageLogic'
import { sectionName } from './moment'
import { badTiming, missingWords } from '../display/words'

/** 'idle' is not a problem: something this church may not use, such as a projector. */
export type Tone = 'ok' | 'warn' | 'fail' | 'idle'
export interface Note {
  text: string
  /** Where it is put right. */
  fix: 'lyrics' | 'songs'
}
export interface SongCheck {
  index: number
  label: string
  music: Tone
  words: Tone
  notes: Note[]
}

export const worst = (tones: Tone[]): Tone =>
  tones.includes('fail') ? 'fail' : tones.includes('warn') ? 'warn' : tones.includes('ok') ? 'ok' : 'idle'

const few = (names: string[]): string => {
  const each = [...new Set(names)]
  return each.length > 3 ? `${each.slice(0, 2).join(', ')} and ${each.length - 2} more` : each.join(', ')
}

/** Everything one song needs, before anyone is watching. */
export function checkSong(
  slot: StageSlot,
  index: number,
  has: {
    /** Every groove on this computer, with its time signature. */
    grooves: Map<string, TimeSignature>
    /** Someone in the band plays chords. */
    chords: boolean
    words(title: string): string[]
  }
): SongCheck {
  const { song } = slot
  if (!song) return { index, label: slot.label, music: 'fail', words: 'idle', notes: [{ text: 'No song chosen', fix: 'songs' }] }
  const notes: Note[] = []
  const spontaneous = !slot.songId

  const labels = song.sections.map((_, i) => sectionName(song.sections, i))

  const asked = [slot.grooves.worship, slot.grooves.praise].filter(Boolean)
  if (asked.some((id) => !has.grooves.has(id))) notes.push({ text: 'Its groove is missing; another plays', fix: 'songs' })
  else if (asked.some((id) => has.grooves.get(id) !== song.timeSignature)) notes.push({ text: `Its groove is not in ${song.timeSignature}; another plays`, fix: 'songs' })
  if (has.chords && !spontaneous) {
    const bare = labels.filter((_, i) => !song.sections[i].chords?.trim())
    if (bare.length) notes.push({ text: bare.length === song.sections.length ? 'No chords for the band' : `No chords in ${few(bare)}`, fix: 'songs' })
  }
  const music: Tone = notes.length ? 'warn' : 'ok'

  const written = has.words(song.title)
  const missing = missingWords(written, labels)
  if (spontaneous || !written.some((w) => w?.trim())) return { index, label: slot.label, music, words: 'idle', notes }
  if (missing.length) notes.push({ text: `No words for ${few(missing)}`, fix: 'lyrics' })
  const meter = beatsPerBar(song.timeSignature)
  const late = labels.filter((_, i) => written[i]?.trim() && badTiming(written[i], song.sections[i].bars, meter))
  if (late.length) notes.push({ text: `Words timed wrongly in ${few(late)}`, fix: 'lyrics' })
  return { index, label: slot.label, music, words: missing.length || late.length ? 'warn' : 'ok', notes }
}

/** The sound tile: what the stage itself reports, and what the operator heard. */
export function soundTone(ready: Readiness, heard: boolean | null): { tone: Tone; text: string } {
  const wrong = ready.checks.filter((c) => c.level !== 'ok' && ['audio', 'device', 'kit', 'groove'].includes(c.id))
  const bad = wrong.find((c) => c.level === 'fail') ?? wrong[0]
  if (bad) return { tone: bad.level, text: bad.detail }
  if (heard === false) return { tone: 'fail', text: 'Check the volume, the cable and the output' }
  return heard ? { tone: 'ok', text: 'Heard in the room' } : { tone: 'idle', text: 'Listen for kick and snare' }
}
