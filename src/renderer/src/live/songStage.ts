import type { Feel } from '@shared/groove'
import type { Setlist, SetlistItem, Song } from '@shared/setlist'
import type { After } from '@shared/band/flow'
import type { StyleId } from '@shared/band/styles'
import type { Section, StageSong } from './stageLogic'

/** Grooves a song asks for, by feel ('' = the stage's choice for the time signature). */
export type SongGrooves = { worship: string; praise: string; style?: StyleId }

export interface StageSlot {
  /** What the stage plays, or null for an empty placeholder. */
  song: StageSong | null
  grooves: SongGrooves
  /** Song id for history; '' for spontaneous worship. */
  songId: string
  /** Shown in the setlist strip. */
  label: string
  /** What happens when it ends. */
  after: After
}

/**
 * A song's arrangement as stage sections: repeats become consecutive
 * sections ("Chorus 1/2", "Chorus 2/2") and only the last of them carries
 * the saved transition, so the band fills into what comes next.
 */
export function songSections(song: Song): Section[] {
  const out: Section[] = []
  for (const s of song.sections) {
    const copies = s.hold ? 1 : s.repeats
    for (let i = 0; i < copies; i++) {
      const lastCopy = i === copies - 1
      out.push({
        name: copies > 1 ? `${s.name} ${i + 1}/${copies}` : s.name,
        bars: s.bars,
        ...(s.hold ? { hold: true } : {}),
        ...(lastCopy && s.transition !== 'none' ? { transition: s.transition } : {}),
        // Feel and intensity apply when the first copy starts.
        ...(i === 0 && s.feel ? { feel: s.feel } : {}),
        ...(i === 0 && s.intensity ? { intensity: s.intensity } : {}),
        ...(s.chords ? { chords: s.chords } : {})
      })
    }
  }
  return out
}

export function songToStage(song: Song, bpm: number | null = null): StageSong {
  return {
    title: song.title,
    key: song.key,
    bpm: bpm ?? song.bpm,
    timeSignature: song.timeSignature,
    feel: song.feel,
    intensity: song.intensity,
    sections: songSections(song),
    autoEnding: song.end === 'ending'
  }
}

/** Spontaneous worship: one held four-bar section that loops until the operator moves on or ends. */
export function spontaneousStage(label: string, feel: Feel, bpm: number, timeSignature: StageSong['timeSignature']): StageSong {
  return {
    title: label || 'Spontaneous worship',
    bpm,
    timeSignature,
    feel,
    intensity: 2,
    sections: [{ name: 'Spontaneous', bars: 4, hold: true }],
    autoEnding: false
  }
}

/** Every slot of a service as the stage will play it. */
export function setlistSlots(setlist: Setlist, songs: Song[]): StageSlot[] {
  const byId = new Map(songs.map((s) => [s.id, s]))
  return setlist.items.map((item: SetlistItem) => {
    if (item.kind === 'spontaneous') {
      return {
        song: spontaneousStage(item.label, item.feel, item.bpm ?? 66, item.timeSignature),
        grooves: { worship: '', praise: '' },
        songId: '',
        label: item.label || 'Spontaneous worship',
        after: item.after ?? 'stop'
      }
    }
    const song = byId.get(item.songId)
    if (!song) return { song: null, grooves: { worship: '', praise: '' }, songId: '', label: item.label || 'Empty slot', after: item.after ?? 'stop' }
    return { song: songToStage(song, item.bpm), grooves: song.style ? { ...song.grooves, style: song.style } : song.grooves, songId: song.id, label: song.title, after: item.after ?? 'stop' }
  })
}
