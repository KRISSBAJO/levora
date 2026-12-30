/**
 * Tells which of the church's songs is being sung. It asks the listening
 * model how well the sound fits the opening and the chorus of every song. One
 * that is clear of all the others must then carry on as the song does: a
 * preacher may quote the first line of a hymn, but only singers go on.
 */
import { WordTracker, wordsOf, type Path, type TrackPage } from './wordTracker'

export interface Tune {
  title: string
  pages: readonly TrackPage[]
  /** On today's list: tried at every look, and at every verse. */
  today: boolean
}
export interface Guess {
  title: string
  /** The slide it was heard on. */
  page: number
  /** 0 to 1. */
  sure: number
}
export interface Run {
  ids: number[]
  at: { tune: number; page: number }[]
}

/** Pieces of each song that are tried: about the first line. */
const LONG = 9
export const MOST_RUNS = 64
/** Off each piece, as in WordTracker. */
const PIECE = -0.3
/** Worth showing to the operator. Talking stays below it, unless the talk is of the song. */
const MAYBE = 8
/** Singing scores 15 to 60; a preacher naming a hymn, about 7. */
const CERTAIN = 14
const CLEAR = 8
/** What a look leaves of the one before. */
const FADE = 0.6

export class SongFinder {
  private readonly always: Run[] = []
  private readonly others: Run[] = []
  private readonly score: Float64Array
  private readonly page: number[]
  private turn = 0
  private won: { tune: Tune; page: number } | null = null

  constructor(private readonly tunes: readonly Tune[], spell: (word: string) => number[]) {
    this.score = new Float64Array(tunes.length)
    this.page = tunes.map(() => 0)
    const made = new Map<string, Run>()
    // Today's songs first, so that a line two songs share is tried at every look.
    for (const today of [true, false]) {
      tunes.forEach((t, tune) => {
        if (t.today !== today) return
        t.pages.forEach((p, page) => {
          if (page && !(p.start && (today || p.chorus))) return
          const ids = wordsOf(p.text + ' ' + (t.pages[page + 1]?.text ?? '')).flatMap(spell).slice(0, LONG)
          if (ids.length < 3) return
          const key = ids.join()
          let run = made.get(key)
          if (!run) {
            made.set(key, (run = { ids, at: [] }))
            ;(today ? this.always : this.others).push(run)
          }
          if (!run.at.some((a) => a.tune === tune)) run.at.push({ tune, page })
        })
      })
    }
  }

  /** What to try against the next look. A long songbook is gone through by turns. */
  runs(): Run[] {
    // A quarter is always kept for songs that are not on the list.
    const mine = this.always.slice(0, this.others.length ? MOST_RUNS * 0.75 : MOST_RUNS)
    const n = this.others.length
    const room = Math.min(n, MOST_RUNS - mine.length)
    // A likely song is tried again at once, not when its turn comes round.
    const rest = new Set(this.others.filter((r) => r.at.some((a) => this.score[a.tune] >= MAYBE)).slice(0, room / 2))
    for (let i = 0; i < n && rest.size < room; i++, this.turn = (this.turn + 1) % n) rest.add(this.others[this.turn])
    return [...mine, ...rest]
  }

  hear(runs: readonly Run[], fits: readonly ArrayLike<number>[]): void {
    const now = new Map<number, number>()
    runs.forEach((r, i) => {
      let sum = 0
      let best = 0
      r.ids.forEach((_, k) => {
        sum += fits[i][k] + PIECE
        if (k > 1) best = Math.max(best, sum)
      })
      for (const { tune, page } of r.at) {
        if (best <= (now.get(tune) ?? -1)) continue
        now.set(tune, best)
        if (best > this.score[tune] * FADE) this.page[tune] = page
      }
    })
    this.score.forEach((s, t) => (this.score[t] = Math.max(s * FADE, now.get(t) ?? 0)))
    const order = [...now].sort((a, b) => b[1] - a[1])
    const [first, second] = order
    const wins = first && first[1] >= CERTAIN && first[1] - Math.max(second?.[1] ?? 0, ...this.score.filter((_, t) => t !== first[0]).map((s) => s * FADE)) >= CLEAR
    this.won = wins ? { tune: this.tunes[first[0]], page: this.page[first[0]] } : null
  }

  /** The likeliest songs, best first. */
  guesses(): Guess[] {
    return [...this.score.keys()].filter((t) => this.score[t] >= MAYBE).sort((a, b) => this.score[b] - this.score[a]).slice(0, 4)
      .map((t) => ({ title: this.tunes[t].title, page: this.page[t], sure: Math.min(1, this.score[t] / 30) }))
  }
  /** The song that was clear of all the others in the last look. It has yet to be proved. */
  lead(): { tune: Tune; page: number } | null {
    return this.won
  }
  forget(): void {
    this.score.fill(0)
    this.won = null
  }
}

/** Words that must follow after the song was first heard. */
const ONWARD = 3
/** Looks without that, and it was only a quotation. */
const PATIENCE = 5

/** Listens on for the next words of a song that has just been guessed. */
export class SongProof {
  private readonly tracker: WordTracker
  private from = -1
  private looks = 0
  /** A song that is not on today's list has to go past its first line as well: that is the line people quote. */
  private readonly past: number

  constructor(readonly tune: Tune, page: number, spell: (word: string) => number[]) {
    this.tracker = new WordTracker(tune.pages, spell)
    this.tracker.reset(page)
    const before = tune.pages.slice(0, page).reduce((n, p) => n + wordsOf(p.text).length, 0)
    this.past = tune.today ? 0 : before + wordsOf(tune.pages[page].text.split('\n')[0]).length + 1
  }
  paths(): Path[] {
    return this.tracker.paths()
  }
  /** The song and its slide when it is proved, false when it is not this song, null to listen on. */
  hear(paths: readonly Path[], fits: readonly ArrayLike<number>[], seconds: number): Guess | false | null {
    this.tracker.hear(paths, fits, seconds)
    const w = this.tracker.where()
    this.looks++
    if (w.singing) {
      if (this.from < 0) this.from = w.at
      else if (w.at >= this.from + ONWARD && w.at >= this.past) return { title: this.tune.title, page: w.page, sure: w.sure }
    }
    return this.looks > PATIENCE || (!w.singing && this.looks > 2) ? false : null
  }
}
