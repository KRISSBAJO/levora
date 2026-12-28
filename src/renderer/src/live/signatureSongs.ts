import { DEFAULT_BAND, drumsFor, type BandSettings, type Ensemble } from '@shared/band/settings'
import { pitchClass, transposeLine } from '@shared/band/harmony'
import { SIGNATURE_SOUNDS, type SignatureId } from '@shared/band/signature'
import { grooveFromSpec } from '@shared/builtinGrooves'
import { GROOVE_LIBRARY } from '@shared/grooveLibrary'
import { createSong, newSection, type Song } from '@shared/setlist'
import type { Groove } from '@shared/groove'

/** [groove, key, BPM, percussion, verse, chorus, bridge]. Chords are written in C; no song's melody or words are used. */
type Chart = [string, string, number, Ensemble, string, string, string]
const charts: Record<SignatureId, Chart> = {
  'lagos-fire': ['lagos-fire', 'F', 136, 'nigerian', 'C | F | C | G', 'F | G | C | Am7', 'C | C | F | G'],
  'highlife-sunrise': ['highlife-sunrise', 'G', 116, 'highlife', 'C | F | G | C', 'F | C/E | Dm7 G | C', 'Am7 | F | C/G | G'],
  'township-glory': ['township-log-praise', 'Eb', 112, 'afrobeat', 'C | F | C/G | G', 'F | G | Em7 | Am7', 'F | C/E | Dm7 | G'],
  'thunder-feet': ['zulu-stomp-praise', 'Ab', 104, 'worship', 'C | F | C/G G | C', 'C | F | G | C', 'F | C | G | C'],
  'congo-celebration': ['congo-celebration', 'A', 132, 'highlife', 'C | F | G | F', 'C | F | G | G', 'F | G | C | C'],
  'sahel-dance': ['sahel-dance-128', 'D', 104, 'afrobeat', 'Am | G | F | G', 'Am | C | G | F', 'F | G | Am | Am'],
  'afro-fusion': ['afro-fusion-praise', 'Bb', 102, 'afrobeat', 'Am7 | F | C | G', 'F | G | Am7 | C/E', 'Dm7 | Em7 | F | G'],
  'ogene-victory': ['ogene-victory', 'C', 126, 'nigerian', 'C | C | F | G', 'F | C | G | C', 'C | G | F | G'],
  'river-of-kora': ['kora-river-68', 'D', 58, 'worship', 'C | G/B | Am7 | F', 'F | C/E | G | Am7', 'Dm7 | F | C/G | G'],
  'savannah-dawn': ['savannah-dawn', 'G', 72, 'worship', 'C | Am7 | F | G', 'F | G | Em7 | Am7', 'F | C/E | Dm7 | G'],
  'throne-room': ['throne-room', 'Bb', 70, 'worship', 'C | F/A | Am7 | G', 'F | C | G | Am7', 'Am7 | F | C/E | G'],
  'upper-room': ['upper-room', 'E', 64, 'worship', 'C | C | F | F', 'Am7 | F | C | G', 'F | G | Am7 | G'],
  'healing-rain': ['healing-rain-68', 'F', 60, 'worship', 'C | Em7 | F | G', 'F | G | C | Am7', 'Dm7 | C/E | F | G'],
  'midnight-watch': ['midnight-watch', 'D', 62, 'worship', 'Am7 | F | C | G', 'F | C/E | G | G', 'F | G | Am7 | C/E']
}

/** The section plan: name, bars, intensity, which chords, and how it leads on. */
const praise = [['Intro', 4, 2, 0, 'fill'], ['Call', 8, 3, 0, 'fill'], ['Response', 8, 4, 1, 'fill'], ['Call', 8, 3, 0, 'fill'],
  ['Response', 8, 4, 1, 'fill'], ['Percussion', 4, 3, 0, 'fill'], ['Build', 4, 4, 2, 'fillLong'], ['Celebration', 16, 5, 1, 'fill'], ['Outro', 4, 2, 0, 'none']] as const
const worship = [['Intro', 4, 1, 0, 'none'], ['Verse', 8, 2, 0, 'fill'], ['Chorus', 8, 3, 1, 'none'], ['Verse', 8, 2, 0, 'fill'],
  ['Chorus', 8, 4, 1, 'none'], ['Bridge', 8, 3, 2, 'fillLong'], ['Lift', 8, 5, 1, 'none'], ['Outro', 4, 1, 0, 'none']] as const

export function signatureSong(id: SignatureId): { song: Song; groove: Groove; band: BandSettings } {
  const { name, mood } = SIGNATURE_SOUNDS.find((s) => s.id === id)!
  const [key, tonic, bpm, ensemble, ...lines] = charts[id]
  const written = lines.map((l) => transposeLine(l, pitchClass(tonic)!, tonic))
  const source = grooveFromSpec(GROOVE_LIBRARY.find((g) => g.key === key)!)
  const song: Song = { ...createSong('signature-' + id, name), bpm, key: tonic, feel: mood, timeSignature: source.timeSignature }
  song.sections = (mood === 'praise' ? praise : worship).map(([section, bars, intensity, line, transition]) => ({
    ...newSection(section, bars), intensity, transition, chords: written[line]
  }))
  const groove = { ...source, id: 'builtin:' + song.id, name, bpm, fullBand: true, description: 'Signature sound · ' + source.name }
  song.grooves = { worship: '', praise: '', [mood]: groove.id }
  const soft = mood === 'worship'
  const log = id === 'township-glory' || id === 'afro-fusion'
  // Where a kora or kalimba carries the song, the keyboard holds chords beneath it.
  const plucked = id === 'river-of-kora' || id === 'savannah-dawn' || id === 'healing-rain'
  const quiet = id === 'upper-room' || id === 'midnight-watch'
  const drums = { ...drumsFor(ensemble), ogene: id === 'ogene-victory', agogo: ensemble === 'nigerian', djembe: ensemble === 'afrobeat' }
  return {
    song,
    groove,
    band: {
      ...DEFAULT_BAND,
      signature: id,
      vamp: written[1],
      // The melody guitar and horns belong with praise; worship leaves that space to the voices.
      ...(soft || log || id === 'thunder-feet' ? {} : { production: true }),
      arrangement: soft ? 'build' : 'everyone',
      bass: { on: !quiet, style: soft || log ? 'finger' : 'african' },
      keys: { on: !quiet, sound: plucked ? 'pad' : id === 'afro-fusion' ? 'epiano' : 'piano', padUnder: soft && !plucked },
      organ: { ...DEFAULT_BAND.organ, on: id === 'thunder-feet' || id === 'lagos-fire' || id === 'throne-room', style: soft ? 'worship' : 'gospel' },
      percussion: { on: !quiet, ensemble, drums }
    }
  }
}
