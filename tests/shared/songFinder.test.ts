import { describe, expect, it } from 'vitest'
import { MOST_RUNS, SongFinder, SongProof, type Run, type Tune } from '../../src/shared/ai/songFinder'

const book = new Map<string, number>()
const spell = (w: string): number[] => {
  if (!book.has(w)) book.set(w, book.size)
  return [book.get(w)!]
}
const tune = (title: string, lines: string[], today = false): Tune => ({ title, today, pages: lines.map((text, i) => ({ text, start: true, chorus: i === 1 })) })
const TUNES = [
  tune('Grace', ['Amazing grace how sweet the sound', 'Praise the Lord for ever and ever', 'Through many dangers toils and snares'], true),
  tune('Rock', ['Rock of ages cleft for me let me hide']),
  tune('Come King', ['Come thou almighty King help us thy name']),
  tune('Come Fount', ['Come thou fount of every blessing tune my heart'])
]
/** The words sung, from their first: each scores well until they part. */
const hear = (f: SongFinder, sung: string, good = 3): void => {
  const ids = sung.split(' ').filter(Boolean).flatMap(spell)
  const runs = f.runs()
  f.hear(runs, runs.map((r: Run) => {
    let same = true
    return r.ids.map((id, i) => ((same &&= ids[i] === id) ? good : -1.5))
  }))
}

describe('finding the song being sung', () => {
  it('leads with a song that is clear of the others', () => {
    const f = new SongFinder(TUNES, spell)
    hear(f, 'Rock of ages cleft for me let')
    expect(f.guesses()[0]).toMatchObject({ title: 'Rock', page: 0 })
    expect(f.lead()).toMatchObject({ tune: { title: 'Rock' }, page: 0 })
    f.forget()
    expect(f.guesses()).toEqual([])
    expect(f.lead()).toBeNull()
  })
  it('knows a song by its chorus, and one on today’s list by any verse', () => {
    const f = new SongFinder(TUNES, spell)
    for (let i = 0; i < 2; i++) hear(f, 'Praise the Lord for ever and ever')
    expect(f.lead()).toMatchObject({ tune: { title: 'Grace' }, page: 1 })
    const g = new SongFinder(TUNES, spell)
    for (let i = 0; i < 2; i++) hear(g, 'Through many dangers toils and snares')
    expect(g.lead()).toMatchObject({ tune: { title: 'Grace' }, page: 2 })
  })
  it('never decides between two songs that begin alike', () => {
    const f = new SongFinder(TUNES, spell)
    for (let i = 0; i < 3; i++) hear(f, 'Come thou', 8)
    expect(f.lead()).toBeNull()
    const g = new SongFinder([tune('A', ['The same first line in both']), tune('B', ['The same first line in both'])], spell)
    for (let i = 0; i < 3; i++) hear(g, 'The same first line in both')
    expect(g.guesses().map((x) => x.title)).toEqual(['A', 'B'])
    expect(g.lead()).toBeNull()
  })
  it('hears nothing in talk or a band', () => {
    const f = new SongFinder(TUNES, spell)
    for (let i = 0; i < 5; i++) hear(f, '')
    expect(f.guesses()).toEqual([])
    hear(f, 'Amazing grace how', 2)
    expect(f.guesses()).toEqual([])
    expect(f.lead()).toBeNull()
  })
  it('goes through a long songbook by turns, with today’s songs at every look', () => {
    const many = [TUNES[0], ...Array.from({ length: 150 }, (_, i) => tune(`Song ${i}`, [`Line${i} one two three four five`]))]
    const f = new SongFinder(many, spell)
    const seen = new Set<string>()
    for (let i = 0; i < 3; i++) {
      const runs = f.runs()
      expect(runs.length).toBeLessThanOrEqual(MOST_RUNS)
      expect(runs.filter((r) => r.at.some((a) => a.tune === 0))).toHaveLength(3)
      runs.forEach((r) => seen.add(r.ids.join()))
    }
    expect(seen.size).toBe(153)
    for (let i = 0; i < 5; i++) hear(f, 'Line140 one two three four five')
    expect(f.lead()?.tune.title).toBe('Song 140')
  })
})

describe('proving it', () => {
  const quote = 'What a friend we have in Jesus'
  const FRIEND = (today: boolean): Tune => ({ title: 'Friend', today, pages: [{ text: `${quote}\nAll our sins and griefs to bear`, start: true }, { text: 'What a privilege to carry', start: false }] })
  /** Each step is what the last seconds held. */
  const listen = (today: boolean, windows: string[]): unknown[] => {
    const p = new SongProof(FRIEND(today), 0, spell)
    return windows.map((w) => {
      const sung = w.split(' ').filter(Boolean).flatMap(spell)
      const paths = p.paths()
      return p.hear(paths, paths.map(({ ids }) => {
        const at = sung.indexOf(ids[0])
        let same = at >= 0
        return ids.map((id, i) => ((same &&= sung[at + i] === id) ? 3 : -1.5))
      }), 2)
    })
  }
  it('takes a song that goes on, and leaves one that was only quoted', () => {
    expect(listen(false, ['What a friend we', quote, quote + ' All our sins']).at(-1)).toMatchObject({ title: 'Friend', page: 0 })
    const talk = listen(false, ['What a friend we', quote, quote, '', ''])
    expect(talk.slice(0, 3)).toEqual([null, null, null])
    expect(talk[3]).toBe(false)
  })
  it('is quicker with a song on today’s list', () => {
    expect(listen(true, ['What a friend we', quote]).at(-1)).toMatchObject({ title: 'Friend' })
  })
})
