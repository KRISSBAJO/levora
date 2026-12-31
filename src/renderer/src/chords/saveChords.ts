import type { Song } from '@shared/setlist'
import { readWords, wordsKey } from '../display/words'
import { repertoire } from '../live/repertoire'
import { allSheets, readSheet, saveSheet, sheetText, writeSheet } from '../words/sheets'
import { sheetOf, songOf, stageWords, type ChordSong, type Timing } from './chordBook'

export interface Chosen {
  song: ChordSong
  timing: Timing
  /** Bars the operator typed, by part. */
  edits: Record<number, string>
}

const same = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase()
/** Levora's own songs keep their name, their words and their arrangement. */
export const hasTune = (title: string): boolean => repertoire.some((r) => same(`${r.song.title} (chord book)`, title))
export const freeTitle = (title: string): string => (repertoire.some((r) => same(r.song.title, title)) ? `${title} (chord book)` : title)

/**
 * The words go to Words Only and to the stage's screen; the chords go to the
 * band, as a song in Setlists. What is already here is only replaced on a yes.
 */
export async function saveChords(chosen: Chosen[], songs: Song[], save: (s: Song) => Promise<unknown>, ask: (question: string) => boolean): Promise<string> {
  const sheets = allSheets([...repertoire.map((r) => r.song), ...songs])
  const titled = new Set<string>()
  const all = chosen.map((c) => {
    // Two songs of one name in the same book: both are kept.
    let title = c.song.title
    for (let n = 2; titled.has(title.toLowerCase()); n++) title = `${c.song.title} (${n})`
    titled.add(title.toLowerCase())
    const sheet = sheets.find((s) => same(s.title, title))
    const known = songs.find((s) => same(s.title, title))
    const text = sheetOf(c.song)
    const other = !!known || (!!sheet && writeSheet(readSheet(text)) !== sheetText(sheet))
    return { ...c, title: known?.title ?? sheet?.title ?? title, sheet, known, text, other }
  })
  const over = all.filter((s) => s.other)
  const replace = !over.length || ask(`You already have ${over.length === 1 ? over[0].title : `${over.length} of these songs`}. Replace the words and chords you have with the ones from this book?`)
  const saving = replace ? all : all.filter((s) => !s.other)
  for (const s of saving) {
    await save({ ...songOf({ ...s.song, title: s.title }, s.timing, s.known?.id ?? '', s.edits), title: s.title })
    if (!s.text) continue
    saveSheet(s.title, s.text, s.sheet?.own ? s.title : '')
    if (s.known || !readWords(wordsKey(s.title), s.title).length) localStorage.setItem(wordsKey(s.title), JSON.stringify(stageWords(s.song)))
  }
  const kept = all.length - saving.length
  return [
    saving.length ? `Saved ${saving.length} ${saving.length === 1 ? 'song' : 'songs'}: words here, chords for the band in Setlists › Songs.` : '',
    kept ? `${kept} you already had ${kept === 1 ? 'was' : 'were'} left as ${kept === 1 ? 'it was' : 'they were'}.` : ''
  ].filter(Boolean).join(' ')
}
