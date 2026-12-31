import { describe, expect, it } from 'vitest'
import { GENRE_IDS } from '@shared/groove'
import { guestFeel, guestRhythm, hornBar, type HornBar } from '@shared/band/guests'

const bar = (o: Partial<HornBar>): HornBar => ({ who: 'sax', both: true, section: 'Verse', bar: 1, bars: 8, count: 1, intensity: 3, feel: 'praise', event: null, ...o })
/** What each horn plays through a section of eight bars. */
const through = (o: Partial<HornBar>) => (['sax', 'trumpet'] as const).map((who) => Array.from({ length: 8 }, (_, i) => hornBar(bar({ ...o, who, bar: i + 1, count: i + 1 }))))

describe('The guests of the rehearsal room', () => {
  it('leave most of a verse to the singers', () => {
    for (const line of through({})) expect(line.filter(Boolean).length).toBeLessThanOrEqual(2)
  })
  it('take turns, so two horns never answer the same gap', () => {
    for (const section of ['Verse', 'Chorus', 'Intro']) {
      const [sax, trumpet] = through({ section, intensity: 3 })
      for (let i = 0; i < 8; i++) expect(sax[i] && trumpet[i]).toBeFalsy()
    }
  })
  it('open a big chorus together, and lift its last bar', () => {
    const [sax, trumpet] = through({ section: 'Chorus 2', intensity: 5 })
    expect([sax[0], trumpet[0]]).toEqual(['shout', 'shout'])
    expect([sax[7], trumpet[7]]).toEqual(['rise', 'fanfare'])
  })
  it('stay away in a break and close the ending', () => {
    expect(hornBar(bar({ event: 'break' }))).toBeNull()
    expect(hornBar(bar({ event: 'ending' }))).toBe('ending')
    expect(guestRhythm('nigerian', 'praise', 5, 'break')).toBe('free')
    expect(guestRhythm('nigerian', 'praise', 5, 'ending')).toBe('ring')
  })
  it('know every kind of music there is', () => {
    for (const g of GENRE_IDS) for (const f of ['worship', 'praise'] as const) expect(guestRhythm(g, guestFeel(g, f), 3, null)).not.toBe('free')
    expect(guestRhythm('caribbean', guestFeel('caribbean', 'praise'), 3, null)).toBe('island')
    expect(guestFeel('igbo', 'praise')).toBe('highlife')
  })
})
