import { describe, expect, it } from 'vitest'
import { wordPieces } from '../../src/shared/ai/wordPieces'
import { MOST_PATHS, WordTracker, wordsOf, type Path } from '../../src/shared/ai/wordTracker'

const VERSE1 = ['Amazing grace how sweet the sound', 'That saved a wretch like me']
const CHORUS = ['Praise the Lord for ever', 'Sing his holy name']
const VERSE2 = ['Through many dangers toils and snares', 'We have already come']
const SONG = [VERSE1, CHORUS, VERSE2, CHORUS].flatMap((p) => p.map((text, i) => ({ text, start: !i })))
const book = new Map<string, number>()
const spell = (w: string): number[] => {
  if (!book.has(w)) book.set(w, book.size)
  return [book.get(w)!]
}
/** What the real model gives: pieces that were just sung score well, others a little below nothing. */
function fit(p: Path, sung: number[]): number[] {
  let best: number[] = p.ids.map(() => -1.5)
  for (let at = 0; at < sung.length; at++) {
    let n = 0
    while (n < p.ids.length && sung[at + n] === p.ids[n]) n++
    if (n > 2 && n > best.filter((x) => x > 0).length) best = p.ids.map((_, i) => (i < n ? 3 : -1.5))
  }
  return best
}
/** Sings pages two words at a look of two seconds, the way the page hears them. */
function sing(t: WordTracker, texts: string[], before: string[] = []): number[] {
  const all = [...before, ...texts].flatMap(wordsOf)
  const start = before.flatMap(wordsOf).length
  const seen: number[] = []
  for (let end = start + 2; end <= all.length; end += 2) {
    const window = all.slice(Math.max(0, end - 8), end).map((w) => spell(w)[0])
    const paths = t.paths()
    expect(paths.length).toBeLessThanOrEqual(MOST_PATHS)
    t.hear(paths, paths.map((p) => fit(p, window)), 2)
    const w = t.where()
    if (seen.at(-1) !== w.page && w.sure > 0.85) seen.push(w.page)
  }
  return seen
}

describe('following singers through a song', () => {
  it('goes through it page by page, and tells the second chorus from the first', () => {
    expect(sing(new WordTracker(SONG, spell), SONG.map((p) => p.text))).toEqual([0, 1, 2, 3, 4, 5, 6, 7])
  })
  it('hears a chorus sung again', () => {
    const t = new WordTracker(SONG, spell)
    sing(t, [...VERSE1, ...CHORUS])
    expect(sing(t, CHORUS, CHORUS)).toContain(2)
    expect(t.where().page).toBe(3)
  })
  it('finds the singers when the screen starts in the wrong place', () => {
    const t = new WordTracker(SONG, spell)
    t.reset(7)
    sing(t, VERSE2)
    expect(t.where()).toMatchObject({ page: 5, singing: true })
  })
  it('stays where it is through an instrumental, and goes on after it', () => {
    const t = new WordTracker(SONG, spell)
    sing(t, VERSE1)
    const page = t.where().page
    for (let i = 0; i < 20; i++) {
      const p = t.paths()
      t.hear(p, p.map((x) => x.ids.map(() => -0.6)), 2)
      expect(t.where()).toMatchObject({ page, singing: false })
    }
    sing(t, CHORUS)
    expect(t.where().page).toBe(3)
  })
  it('says how much of the page is left', () => {
    const t = new WordTracker(SONG, spell)
    sing(t, ['Amazing grace how sweet'])
    expect(t.where()).toMatchObject({ page: 0, left: 2 })
  })
  it('copes with a song without words', () => {
    const t = new WordTracker([{ text: ' … ', start: true }], spell)
    expect(t.paths()).toEqual([])
    t.hear([], [], 2)
    expect(t.where().page).toBe(-1)
  })
})

describe('cutting words into pieces', () => {
  it('joins the lowest pieces first and keeps letters it has no piece for', () => {
    const cut = wordPieces(['a', 'b', 'Ġ', 'c', "'", 'l', 'bc', 'Ġa', 'Ġab', "'l", "'ll"])
    expect(cut('abc')).toEqual([7, 6])
    expect(cut("ab'll")).toEqual([8, 10])
    expect(wordsOf('Ọlọ́run’s “love”, — 10 times')).toEqual(["Ọlọ́run's".normalize('NFC'), 'love', '10', 'times'])
  })
})
