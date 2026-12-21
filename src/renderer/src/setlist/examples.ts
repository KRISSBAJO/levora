import { localId, newSection, type Song } from '@shared/setlist'
import type { TimeSignature } from '@shared/types'

/**
 * The example Sunday service from the roadmap, as editable songs. Titles
 * and tempos are the roadmap's illustrative rehearsal settings; the
 * arrangements are generic starting points to check against the band's
 * own charts.
 */
const EXAMPLES: Array<{ title: string; bpm: number; sig: TimeSignature; feel: Song['feel']; grooves?: Partial<Song['grooves']> }> = [
  { title: 'You Are Worthy', bpm: 68, sig: '4/4', feel: 'worship' },
  { title: 'Way Maker', bpm: 72, sig: '4/4', feel: 'worship', grooves: { worship: 'builtin:atmospheric-worship' } },
  { title: 'Imela', bpm: 76, sig: '6/8', feel: 'worship' },
  { title: 'This Kind God', bpm: 118, sig: '4/4', feel: 'praise', grooves: { praise: 'builtin:nigerian-moderate-praise' } },
  { title: 'Victory Is Mine', bpm: 132, sig: '4/4', feel: 'praise', grooves: { praise: 'builtin:victory-praise' } }
]

export function exampleSongs(): Song[] {
  return EXAMPLES.map((e) => {
    const praise = e.feel === 'praise'
    return {
      id: '',
      title: e.title,
      artist: '',
      key: '',
      bpm: e.bpm,
      timeSignature: e.sig,
      feel: e.feel,
      intensity: praise ? 3 : 2,
      grooves: { worship: '', praise: '', ...e.grooves },
      sections: [
        { ...newSection('Intro', 4), transition: 'fill' },
        newSection('Verse', 8),
        { ...newSection('Chorus', 8), intensity: praise ? 4 : 3, transition: 'fill' },
        newSection('Verse', 8),
        { ...newSection('Chorus', 8), repeats: 2, intensity: praise ? 5 : 4, transition: 'fillLong' },
        praise
          ? { ...newSection('Vamp', 8), hold: true, intensity: 5 }
          : { ...newSection('Bridge', 8), intensity: 4, transition: 'fill' },
        { ...newSection('Outro', 4), intensity: praise ? 4 : 2, id: localId() }
      ],
      end: 'ending',
      notes: 'Example arrangement: check it against your chart and adjust sections, bars and repeats.'
    }
  })
}
