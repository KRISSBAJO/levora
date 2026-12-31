import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { sanitizeSong, type Song } from '@shared/setlist'
import { DEFAULT_BAND } from '@shared/band/settings'
import { badChords } from '@shared/band/harmony'
import { SONG_STYLES, styleBand, styleGroove } from '@shared/band/styles'
import { factsOf } from '../../src/renderer/src/chords/songFacts'
import { songGroove } from '../../src/renderer/src/setlist/LibraryContext'
import { ChordBookReview } from '../../src/renderer/src/chords/ChordBookReview'
import { bookOf, chordIn, guessTiming, gutter, keyOf, sheetOf, songOf, stageWords, type ChordLine, type ChordSong, type PdfItem, type PdfPage, type Timing } from '../../src/renderer/src/chords/chordBook'
import { freeTitle, saveChords, type Chosen } from '../../src/renderer/src/chords/saveChords'
import { readWords, wordsKey } from '../../src/renderer/src/display/words'
import { allSheets } from '../../src/renderer/src/words/sheets'

const W = 6
/** A column as it is typed: "# " a title, "* " the chorus look, '' an empty line. */
const column = (x: number, lines: string[]): PdfItem[] =>
  lines.flatMap((l, i) => {
    const font = l.startsWith('# ') ? 'bold' : l.startsWith('* ') ? 'slanted' : 'plain'
    const text = font === 'plain' ? l : l.slice(2)
    // Chords are separate pieces of text, placed by hand.
    const pieces = /^\s*[A-G]\S*(\s{2,}\S+)*\s*$/.test(text) ? [...text.matchAll(/\S+/g)].map((m) => ({ at: m.index, s: m[0] })) : text.trim() ? [{ at: 0, s: text }] : []
    return pieces.map((p) => ({ text: p.s, x: x + p.at * W, y: 740 - i * 15, width: p.s.length * W, size: 13, font }))
  })
const page = (left: string[], right: string[] = []): PdfPage => ({ width: 612, items: [...column(50, left), ...column(330, right)] })

const BOOK = [page([
  '# Morning Light (Capo 2)',
  'G         C     D   G',
  'Morning light is over me',
  'Em        D',
  'Every hill can see (2x)',
  '',
  'Evening light is over me',
  'Every star can see',
  '',
  '* CHORUS:   C      D',
  '* Shine, shine on',
  '(Repeat 3x)',
  '',
  '[means "nothing at all"]'
], [
  '# River Song (Chords: A D E)',
  'Down beside the river',
  'I will sing again',
  '',
  '# STONE UPON STONE',
  'A   E/G#m   F#M   D (through all song)',
  '',
  'Stone upon a stone',
  'F#m',
  'So the wall is made',
  '',
  'C#7sus4         D',
  'And it holds us all'
])]

describe('chords as books print them', () => {
  it('reads what the band can play and refuses words', () => {
    expect(['G', 'F#m7', 'D/F#', 'Bsus', '(Am)', 'Cmaj7', 'CM7', 'B♭', 'E/G#m', 'C#m7b5'].map(chordIn)).toEqual(['G', 'F#m7', 'D/F#', 'Bsus', 'Am', 'Cmaj7', 'Cmaj7', 'Bb', 'E/G#', 'C#m7b5'])
    expect(['God', 'Amen', 'Be', 'Emmanuel', 'I', 'Dad', 'Go'].map(chordIn)).toEqual(Array(7).fill(null))
  })
})

describe('a chord book', () => {
  const songs = bookOf(BOOK, 'my_book.pdf')
  const [morning, river, stone] = songs
  it('takes both columns in turn and finds every title', () => {
    expect(gutter(BOOK[0])).toBeGreaterThan(200)
    expect(gutter(BOOK[0])).toBeLessThanOrEqual(330)
    expect(songs.map((s) => [s.title, s.capo])).toEqual([['Morning Light', 2], ['River Song', 0], ['Stone Upon Stone', 0]])
  })
  it('puts each chord over its letter, and writes repeats out', () => {
    expect(morning.parts.map((p) => [p.name, p.lines.length, p.repeats])).toEqual([['Verse 1', 3, 1], ['Verse 2', 2, 1], ['Chorus', 1, 3]])
    expect(morning.parts[0].lines[0]).toEqual({ text: 'Morning light is over me', chords: [{ name: 'G', at: 0 }, { name: 'C', at: 10 }, { name: 'D', at: 16 }, { name: 'G', at: 20 }] })
    expect(morning.parts[2].lines[0]).toMatchObject({ text: 'Shine, shine on', chords: [{ name: 'C' }, { name: 'D' }] })
    expect(sheetOf(morning)).toBe('[Verse 1]\nMorning light is over me\nEvery hill can see\nEvery hill can see\n\n[Verse 2]\nEvening light is over me\nEvery star can see\n\n[Chorus]\nShine, shine on\n\nShine, shine on\n\nShine, shine on')
  })
  it('gives the band bars, as they sound with the capo, and lends verses their chords', () => {
    const t: Timing = { ...guessTiming(morning), perChord: 0.5, bpm: 90 }
    const song = songOf(morning, t)
    expect(keyOf(morning)).toBe('A')
    expect(song).toMatchObject({ title: 'Morning Light', key: 'A', bpm: 90 })
    expect(song.sections.map((s) => [s.name, s.bars, s.repeats, s.chords])).toEqual([
      ['Intro', 4, 1, 'A D | E A | F#m E | F#m E'], ['Verse 1', 4, 1, 'A D | E A | F#m E | F#m E'], ['Verse 2', 4, 1, 'A D | E A | F#m E | F#m E'], ['Chorus', 1, 3, 'D E'], ['Outro', 2, 1, 'A']
    ])
    expect(stageWords(morning)).toHaveLength(song.sections.length)
    expect(songOf(morning, t, 'x', { 1: 'A |  D  E ||' }).sections[2]).toMatchObject({ bars: 2, chords: 'A | D E' })
  })
  it('uses chords written once for the whole song, and puts slips right', () => {
    expect(songOf(river, guessTiming(river)).sections.map((s) => s.chords !== '')).toEqual([true, true, true])
    expect(stone.parts[0].lines[0]).toEqual({ text: '', chords: ['A', 'E/G#', 'F#m', 'D'].map((name) => ({ name, at: 0 })) })
  })
  it('never makes a section the stage cannot hold', () => {
    const long = { title: 'L', capo: 0, parts: [{ name: 'Verse 1', repeats: 1, lines: Array.from({ length: 40 }, () => ({ text: 'word word', chords: [{ name: 'C#m7b5', at: 0 }, { name: 'G#m7/D#', at: 5 }] })) }] }
    const [s] = songOf(long, { perChord: 2, bpm: 72, timeSignature: '4/4', style: 'ballad' }).sections.slice(1)
    expect(s.bars).toBeLessThanOrEqual(64)
    expect(s.chords.length).toBeLessThanOrEqual(400)
    expect(s.chords.endsWith('|')).toBe(false)
  })
  it('says why a PDF cannot be used', () => {
    expect(() => bookOf([{ width: 600, items: [] }], 'scan.pdf')).toThrow('pictures')
    expect(() => bookOf([page(['Only words here', 'and more words'])], 'words.pdf')).toThrow('No chords')
  })
  it('reads a sheet with one song and no special title', () => {
    expect(bookOf([page(['Hill Song', 'G      D', 'Up the hill we go', 'C      G', 'Down the hill we go'])], 'x.pdf').map((s) => [s.title, s.parts.length])).toEqual([['Hill Song', 1]])
  })

  it('saves only what is ticked, with the bars as corrected', async () => {
    const save = vi.fn()
    render(<ChordBookReview found={songs} onSave={save} onClose={() => {}} />)
    expect(screen.getByRole('button', { name: 'Save 0 songs' })).toBeDisabled()
    await userEvent.click(screen.getByLabelText('Add Morning Light'))
    await userEvent.click(screen.getByRole('button', { name: '1 bar a chord' }))
    await userEvent.click(screen.getByRole('button', { name: 'Bars for the band' }))
    const chorus = screen.getByLabelText('Bars of Chorus, part 3')
    expect(chorus).toHaveValue('D | E')
    await userEvent.clear(chorus)
    await userEvent.type(chorus, 'D | Hx')
    expect(screen.getByRole('alert')).toHaveTextContent('Not a chord: Hx')
    expect(screen.getByRole('button', { name: 'Save 1 song' })).toBeDisabled()
    await userEvent.type(chorus, '{Backspace}{Backspace}E')
    await userEvent.click(screen.getByRole('button', { name: 'Save 1 song' }))
    expect(save).toHaveBeenCalledWith([expect.objectContaining({ edits: { 2: 'D | E' }, timing: expect.objectContaining({ perChord: 1 }) })])
  })
  it('finds a song by a line of it', async () => {
    render(<ChordBookReview found={songs} onSave={vi.fn()} onClose={() => {}} />)
    await userEvent.type(screen.getByLabelText('Find in the book'), 'wall is')
    expect(within(screen.getByRole('list', { name: 'Songs in the book' })).getAllByRole('listitem')).toHaveLength(1)
  })
})

describe('every song with a sound of its own', () => {
  // Invented words; the shape is one that books print: a short chorus, and a last line that only says "sing it again".
  const line = (text: string, ...names: string[]): ChordLine => ({ text, chords: names.map((name, i) => ({ name, at: i * 3 })) })
  const praise: ChordSong = { title: 'Hill of Gold', capo: 0, parts: [
    { name: 'Verse 1', repeats: 1, lines: [line('Carry all my gladness', 'G', 'Em'), line('Up the hill of gold', 'C', 'Dsus', 'D')] },
    { name: 'Chorus', repeats: 1, lines: [line('Now let every river run', 'Am', 'D7'), line('Over every stone it knows', 'G', 'Em', 'F', 'D7')] },
    { name: 'Verse 2', repeats: 1, lines: [line('Carry all…', 'G')] }
  ] }
  it('sings the verse and the chorus again where the book only reminds', () => {
    const song = songOf(praise, { perChord: 1, bpm: 75, timeSignature: '4/4', style: 'ballad' })
    expect(song.sections.map((s) => [s.name, s.bars])).toEqual([['Intro', 4], ['Verse 1', 4], ['Chorus', 6], ['Verse 2', 4], ['Chorus', 6], ['Outro', 4]])
    expect(song.sections[3].chords).toBe('G | Em | C | Dsus D')
    expect(stageWords(praise)[3]).toBe(stageWords(praise)[1])
    expect(song.sections[4].intensity).toBeGreaterThan(song.sections[1].intensity!)
    expect(song.sections[5].chords.endsWith('| G')).toBe(true)
  })
  it('never leaves the band silent where the book prints no chords', () => {
    const song = { title: 'x', capo: 0, parts: [{ name: 'Verse 1', repeats: 1, lines: [{ text: 'one two three four', chords: [{ name: 'G', at: 0 }, { name: 'C', at: 8 }] }] }, { name: 'Bridge', repeats: 1, lines: [{ text: 'five', chords: [] }] }] }
    expect(songOf(song, guessTiming(song)).sections.every((s) => s.chords)).toBe(true)
  })
  it('knows how familiar songs go', () => {
    expect(factsOf('Give Thanks')).toEqual({ style: 'ballad', bpm: 75 })
    expect(factsOf('Amazing Grace (chord book)')?.style).toBe('waltz')
    expect(factsOf('Hill of Gold')).toBeNull()
  })
  it('brings its own drums and band, whatever the stage was last set to', () => {
    const last = { ...DEFAULT_BAND, transpose: 2, bass: { on: true, style: 'african' as const }, percussion: { on: true, ensemble: 'nigerian' as const, drums: DEFAULT_BAND.percussion.drums } }
    const band = styleBand('ballad', last)
    expect(band).toMatchObject({ transpose: 2, bass: { style: 'finger' }, percussion: { on: false } })
    const kits = SONG_STYLES.map((s) => JSON.stringify(styleGroove(s.id).parts.mainA))
    expect(new Set(kits).size).toBe(SONG_STYLES.length)
    for (const s of SONG_STYLES) {
      const g = styleGroove(s.id)
      expect(songGroove({ worship: '', praise: '', style: s.id }, g.feel, g.timeSignature, new Map())).toBe(g)
    }
    const song = songOf(praise, { ...guessTiming(praise), style: 'sway' }, 'id')
    expect(sanitizeSong(JSON.parse(JSON.stringify(song))).style).toBe('sway')
    expect(sanitizeSong({ ...song, style: 'nonsense' })).not.toHaveProperty('style')
    expect(badChords(song.sections.map((s) => s.chords).join(' | '))).toEqual([])
  })
})

describe('saving songs with chords', () => {
  beforeEach(() => localStorage.clear())
  const chosen = (n: number, title?: string): Chosen => {
    const song = bookOf(BOOK, 'b.pdf')[n]
    return { song: { ...song, title: title ?? song.title }, timing: guessTiming(song), edits: {} }
  }
  it('gives the words to the screen and the chords to the band', async () => {
    const save = vi.fn(async (s: Song) => s)
    const ask = vi.fn(() => true)
    expect(await saveChords([chosen(0), chosen(1)], [], save, ask)).toContain('Saved 2 songs')
    expect(ask).not.toHaveBeenCalled()
    expect(save.mock.calls.map(([s]) => [s.id, s.title])).toEqual([['', 'Morning Light'], ['', 'River Song']])
    expect(allSheets([]).find((s) => s.title === 'Morning Light')?.own).toBe(true)
    expect(readWords(wordsKey('Morning Light'), 'Morning Light')).toHaveLength(5)
  })
  it('replaces a song only when told to, and keeps its place in services', async () => {
    const old = { ...songOf(chosen(0).song, guessTiming(chosen(0).song), 'old-id'), title: 'morning light' }
    const save = vi.fn(async (s: Song) => s)
    expect(await saveChords([chosen(0), chosen(1)], [old], save, () => false)).toContain('1 you already had was left as it was')
    expect(save.mock.calls.map(([s]) => s.title)).toEqual(['River Song'])
    await saveChords([chosen(0)], [old], save, () => true)
    expect(save.mock.calls.at(-1)![0]).toMatchObject({ id: 'old-id', title: 'morning light' })
  })
  it("leaves Levora's own songs alone", () => {
    expect(freeTitle('Amazing Grace')).toBe('Amazing Grace (chord book)')
    expect(freeTitle('Morning Light')).toBe('Morning Light')
  })
})
