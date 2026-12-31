/** The tunes Levora can recognise: every song on the stage's shelf whose melody it has, the church's imported hymns included. */
import type { KnownTune } from '@shared/ai/singer'
import type { Song } from '@shared/setlist'
import { themes } from '../audio/carolThemes'
import { keyOf, beatsPerBar } from '../live/stageLogic'
import { repertoire, stageScores } from '../live/repertoire'
import { songToStage } from '../live/songStage'

export interface StageTune extends KnownTune {
  song: Song
  /** Where each bar of the tune is in the song: bar 0 of the tune is places[0]. */
  places: { section: number; bar: number }[]
}

let made: { count: number; tunes: StageTune[] } | null = null
export function stageTunes(): StageTune[] {
  if (made?.count === repertoire.length) return made.tunes
  const tunes: StageTune[] = []
  for (const { song } of repertoire) {
    const id = song.grooves[song.feel]
    const theme = themes.get((id && stageScores.get(id)?.description) || '')
    if (!theme) continue
    const stage = songToStage(song)
    const perBar = beatsPerBar(stage.timeSignature)
    const key = keyOf(stage)
    if (!key) continue
    const notes: KnownTune['notes'] = []
    const places: StageTune['places'] = []
    const seen = new Set<string>()
    stage.sections.forEach((s, section) => {
      if (/^(intro|outro|amen|finale)/i.test(s.name)) return
      const bars = Array.from({ length: s.bars }, (_, i) => theme.line(s.name, i + 1))
      // Every verse has the same tune; the last may close differently.
      const alike = JSON.stringify(bars.slice(0, -1).map((b) => b.map((n) => [n.midi, n.at])))
      if (!bars.some((b) => b.length) || seen.has(alike)) return
      seen.add(alike)
      bars.forEach((bar, i) => {
        const from = places.length * perBar
        places.push({ section, bar: i + 1 })
        for (const n of bar) notes.push({ midi: n.midi, beat: from + n.at, beats: n.beats })
      })
    })
    if (notes.length >= 12) tunes.push({ id: song.id, title: song.title, perBar, bpm: stage.bpm, key, notes, song, places })
  }
  made = { count: repertoire.length, tunes }
  return tunes
}
