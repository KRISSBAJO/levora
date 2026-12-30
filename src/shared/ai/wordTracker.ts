/**
 * Finds where singers are in a song whose words are known.
 *
 * It never writes down what it hears. Every couple of seconds it asks a
 * listening model how well the last few seconds fit the words from the likely
 * places in the song, and keeps every place in mind at once. A chorus sung
 * again is told from the first by what came before it, and when nothing fits
 * (an instrumental, a prayer, talking) it stays where it is.
 */

export interface TrackPage {
  text: string
  /** Starts a part of the song: singers jump to these. */
  start: boolean
  /** The first slide of a chorus. */
  chorus?: boolean
}
/** A run of words to try against the sound. */
export interface Path {
  /** The word pieces, as the model numbers them. */
  ids: number[]
  /** After how many pieces each word is complete, and which word of the song it is. A run that is sung in several places has several. */
  ends: { n: number; words: number[] }[]
}
export interface Heard {
  /** The page being sung. */
  page: number
  /** 0 to 1: how sure. */
  sure: number
  /** Words of this page still to come. */
  left: number
  /** The word of the song just sung, counted from its first. */
  at: number
  /** The words of the song were heard in the last look. */
  singing: boolean
}

/** Pieces in one run: about as much as is sung in one look. */
const LONG = 16
/** Runs tried in one look. */
export const MOST_PATHS = 32
/** Taken off each piece, so that words not yet sung never count as heard. */
const PIECE = -0.3
/** How much one look counts. Looks overlap, so it is less than all. */
const TRUST = 0.6
const WORST = -12
/** Below this the best run is no better than chance, and nobody is singing these words. */
export const FITS = 5
/** Nobody sings the words of a song faster than this for long. */
const WORDS_A_SECOND = 2.5
/** How unlikely each move is, in natural logs. */
const SKIP = -3
const BACK = -6
const REPEAT = -1
const JUMP = -7
const ANYWHERE = -11
const NEVER = -1e9

export const wordsOf = (text: string): string[] =>
  text.normalize('NFC').replace(/[’‘`]/g, "'").split(/[^\p{L}\p{M}\p{N}'-]+/u).filter((w) => /[\p{L}\p{N}]/u.test(w))

export class WordTracker {
  /** The pieces of each word. */
  private readonly ids: number[][] = []
  private readonly pageOf: number[] = []
  /** First word of each page that has words, and of each part. */
  private readonly lines: number[] = []
  private readonly parts: number[] = []
  private score: Float64Array
  private singing = false
  private turn = 0

  constructor(pages: readonly TrackPage[], spell: (word: string) => number[]) {
    pages.forEach((p, i) => {
      const words = wordsOf(p.text)
      if (!words.length) return
      if (p.start || !this.parts.length) this.parts.push(this.ids.length)
      this.lines.push(this.ids.length)
      for (const w of words) {
        this.ids.push(spell(w))
        this.pageOf.push(i)
      }
    })
    this.score = new Float64Array(this.ids.length)
    this.reset(0)
  }
  get words(): number {
    return this.ids.length
  }

  /** The operator chose this page: singing is expected from its start. */
  reset(page: number): void {
    const at = this.pageOf.findIndex((p) => p >= page)
    this.score.fill(ANYWHERE)
    this.singing = false
    if (at < 0) return
    // Not yet sung, so the likeliest place is just before its first word.
    if (at) this.score[at - 1] = -1
    this.score[at] = 0
  }

  private best(): number {
    let b = 0
    for (let w = 1; w < this.score.length; w++) if (this.score[w] > this.score[b]) b = w
    return b
  }
  private partOf(w: number): [number, number] {
    let i = this.parts.length - 1
    while (i > 0 && this.parts[i] > w) i--
    return [this.parts[i], this.parts[i + 1] ?? this.ids.length]
  }

  /** What to try against the next look: from around where the singers are, and from other places they may have gone. */
  paths(most = MOST_PATHS): Path[] {
    const total = this.ids.length
    const made = new Map<string, Path>()
    const add = (from: number, loop: boolean): void => {
      const [start, end] = this.partOf(from)
      const ids: number[] = []
      const ends: { n: number; word: number }[] = []
      for (let w = from, k = 0; k < LONG; k++, w++) {
        if (loop && w === end) w = start
        if (w >= total || ids.length + this.ids[w].length > LONG) break
        ids.push(...this.ids[w])
        ends.push({ n: ids.length, word: w })
      }
      if (ids.length < 3) return
      const key = ids.join()
      const old = made.get(key)
      if (!old) {
        if (made.size < most) made.set(key, { ids, ends: ends.map((e) => ({ n: e.n, words: [e.word] })) })
        return
      }
      // The same words in another place cost nothing more to try.
      old.ends.forEach((e, i) => {
        if (!e.words.includes(ends[i].word)) e.words.push(ends[i].word)
      })
    }
    const b = this.best()
    for (let w = Math.max(0, b - 12); w <= Math.min(total - 1, b + 2); w++) add(w, false)
    const [start, end] = this.partOf(b)
    // This part again.
    for (let w = Math.max(start, end - 6, b - 12); w < Math.min(end, b + 3); w++) add(w, true)
    for (const p of this.parts) add(p, false)
    // The rest of the song by turns, so a leader who goes somewhere unexpected is found within a few looks.
    const n = this.lines.length
    for (let i = 0; i < n && made.size < most; i++) add(this.lines[(this.turn + i) % n], false)
    this.turn = (this.turn + 8) % Math.max(1, n)
    return [...made.values()]
  }

  /** The answer for each piece of each path: how much likelier the sound makes it, in natural logs. */
  hear(paths: readonly Path[], fits: readonly ArrayLike<number>[], seconds: number): void {
    const n = this.score.length
    if (!n) return
    const heard = new Float64Array(n).fill(NEVER)
    let top = NEVER
    paths.forEach((p, i) => {
      let sum = 0
      let k = 0
      for (const e of p.ends) {
        while (k < e.n) sum += fits[i][k++] + PIECE
        if (e.n < 3) continue
        top = Math.max(top, sum)
        for (const w of e.words) heard[w] = Math.max(heard[w], sum)
      }
    })
    this.singing = top >= FITS
    if (!this.singing) return

    const reach = Math.round(seconds * WORDS_A_SECOND) + 1
    let all = NEVER
    for (const s of this.score) all = Math.max(all, s)
    const next = new Float64Array(n)
    let max = NEVER
    for (let w = 0; w < n; w++) {
      let v = all + ANYWHERE
      const [start, end] = this.partOf(w)
      const near = w - start < 7
      for (let from = Math.max(0, w - reach - 14); from < Math.min(n, w + 9); from++) {
        const d = w - from
        v = Math.max(v, this.score[from] + (d < 0 ? BACK - 0.3 * -d : d <= reach ? 0 : SKIP - 0.3 * (d - reach)))
      }
      if (near) {
        v = Math.max(v, all + JUMP)
        for (let from = Math.max(start, end - 4); from < end; from++) v = Math.max(v, this.score[from] + REPEAT)
      }
      next[w] = v + TRUST * Math.max(WORST, heard[w])
      max = Math.max(max, next[w])
    }
    for (let w = 0; w < n; w++) next[w] -= max
    this.score = next
  }

  where(): Heard {
    if (!this.score.length) return { page: -1, sure: 0, left: 0, at: -1, singing: false }
    const mass = new Map<number, number>()
    let all = 0
    this.score.forEach((s, w) => {
      const m = Math.exp(s)
      all += m
      mass.set(this.pageOf[w], (mass.get(this.pageOf[w]) ?? 0) + m)
    })
    const [page, m] = [...mass].reduce((a, b) => (b[1] > a[1] ? b : a))
    let at = -1
    this.score.forEach((s, w) => {
      if (this.pageOf[w] === page && (at < 0 || s > this.score[at])) at = w
    })
    return { page, sure: m / all, left: this.pageOf.lastIndexOf(page) - at, at, singing: this.singing }
  }
}
