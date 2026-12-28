import type { RemoteState } from '@shared/remote'
import { beatsPerBar, describeNext, type LiveState } from '../live/stageLogic'

export interface ServiceInfo {
  service: string
  index: number
  count: number
  nextSong: string
}

/** The stage as a phone shows it. Pure, so it is cheap to compare and test. */
export function toRemoteState(s: LiveState, service: ServiceInfo | null, metronome: boolean): RemoteState {
  const section = s.sections[s.sectionIndex]
  return {
    transport: s.transport === 'count-in' ? 'count-in' : s.transport === 'stopped' ? 'stopped' : 'playing',
    bpm: s.bpm,
    timeSignature: s.timeSignature,
    bar: s.bar,
    beat: s.beat,
    beatsPerBar: beatsPerBar(s.timeSignature),
    section: section?.name ?? '',
    sectionBar: s.barInSection,
    sectionBars: section?.bars ?? 0,
    feel: s.feel,
    intensity: s.intensity,
    repeat: s.repeat,
    locked: s.locked,
    metronome,
    pad: !!s.pad,
    next: describeNext(s),
    song: s.songTitle,
    songIndex: service?.count ? service.index + 1 : 0,
    songCount: service?.count ?? 0,
    nextSong: service?.nextSong ?? '',
    service: service?.service ?? ''
  }
}
