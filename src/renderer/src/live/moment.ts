import type { Moment } from '@shared/moment'
import { familyOf } from './calls'
import type { LiveState } from './stageLogic'

/** What the rest of the screen is doing, for the place we would come back to. */
export const around: Pick<Moment, 'screen' | 'stageMode'> = { screen: '', stageMode: false }

/** The band's place, or null when there is nothing to come back to. */
export function momentOf(s: LiveState, where: { setlistId: string; slot: number; rehearsal: number | null }, at = Date.now()): Moment | null {
  if (s.transport === 'stopped' && !s.pad) return null
  return {
    at,
    ...where,
    title: s.songTitle,
    sections: s.sections.map((x) => ({ name: x.name, bars: x.bars, intensity: x.intensity ?? 3 })),
    section: s.sectionIndex,
    bar: s.barInSection,
    bpm: s.joining ?? s.bpm,
    feel: s.feel,
    intensity: s.intensity,
    repeat: s.repeat,
    shift: s.director?.shift ?? 0,
    pad: s.transport === 'stopped' ? s.pad : null,
    ...around
  }
}

/** Changes when the place is worth writing down again: each bar, not each beat. */
export const placeKey = (s: LiveState): string =>
  s.transport === 'stopped' && !s.pad ? '' : [s.transport, s.songTitle, s.songNo, s.bar, s.sectionIndex, s.barInSection, s.pad?.tonic, s.pad?.minor].join('|')

/** "Chorus 2" for the second of three sections all written "Chorus". */
export function sectionName(sections: { name: string }[], i: number): string {
  const name = sections[i]?.name ?? ''
  if (/\d/.test(name)) return name
  const same = sections.map((s, j) => j).filter((j) => familyOf(sections[j].name) === familyOf(name))
  return same.length > 1 && same.every((j) => !/\d/.test(sections[j].name)) ? `${name} ${same.indexOf(i) + 1}` : name
}
