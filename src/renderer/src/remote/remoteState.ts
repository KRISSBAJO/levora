import { findCall } from '../live/calls'
import type { Chord } from '@shared/band/harmony'
import { findKey, keyLabel, moveKey } from '@shared/band/flow'
import type { RemoteState, TeamChart } from '@shared/remote'
import { beatsPerBar, describeNext, nextUp, type LiveState } from '../live/stageLogic'

export interface ServiceInfo {
  service: string
  index: number
  count: number
  nextSong: string
}

/** The part of the band player that knows the chords. */
export interface ChordSource {
  settings: { transpose: number; followLive: boolean; bass: { on: boolean }; keys: { on: boolean }; organ: { on: boolean } }
  liveShift: number
  liveChord: Chord | null
  chordsFor(state: Pick<LiveState, 'sections' | 'sectionIndex'>, index?: number): Chord[][]
  chordNow(state: LiveState): Chord | null
}

const NEXT_BARS = 8

/** The chords as the band sounds them, for a musician's screen. */
export function toChart(s: LiveState, band?: ChordSource): TeamChart {
  const up = nextUp(s)
  const names = s.sections.map((x) => x.name)
  // With no chords written the band plays its own loop; a drummer alone plays none.
  const known = !!band && (s.sections.some((x) => x.chords) || band.settings.bass.on || band.settings.keys.on || band.settings.organ.on)
  const line = (i: number, max: number): string[][] => {
    const bars = known && s.sections[i] ? band.chordsFor(s, i) : []
    return bars.length ? Array.from({ length: Math.min(max, s.sections[i].bars, 64) }, (_, b) => bars[b % bars.length].map((c) => c.symbol)) : []
  }
  const to = s.transport === 'count-in' ? s.sectionIndex : [s.nextSection, s.called, s.sectionIndex + 1].find((i) => i != null && names[i] === up.name) ?? -1
  const shift = band ? band.settings.transpose + band.liveShift : 0
  const home = s.songKey ? moveKey(s.songKey, shift) : known ? findKey('', names.map((_, i) => line(i, 64).flat().join(' '))) : null
  const live = !!band?.settings.followLive && band.liveChord !== null
  return {
    key: home ? keyLabel(home) : '',
    chord: (known || live) && s.transport === 'playing' ? (band?.chordNow(s)?.symbol ?? '') : '',
    live,
    bars: line(s.sectionIndex, 64),
    sections: names,
    index: s.sectionIndex,
    next: up.name,
    counting: up.counting && s.transport !== 'stopped',
    barsLeft: up.bars,
    beatsLeft: up.beats,
    nextBars: up.counting && s.transport !== 'count-in' ? line(to, NEXT_BARS) : []
  }
}

/** The stage as a phone shows it. Pure, so it is cheap to compare and test. */
export function toRemoteState(s: LiveState, service: ServiceInfo | null, metronome: boolean, band?: ChordSource): RemoteState {
  const section = s.sections[s.sectionIndex]
  const to = s.nextSection ?? s.called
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
    calls: ['verse', 'chorus', 'bridge', 'tag'].filter((n) => n === 'tag' || findCall(s.sections, s.sectionIndex, n) !== null),
    called: s.tag ? 'tag' : ['verse', 'chorus', 'bridge', 'tag'].find((n) => to !== null && findCall(s.sections, to, n) === to) ?? '',
    pad: !!s.pad,
    next: describeNext(s),
    song: s.songTitle,
    songIndex: service?.count ? service.index + 1 : 0,
    songCount: service?.count ?? 0,
    nextSong: service?.nextSong ?? '',
    service: service?.service ?? '',
    chart: toChart(s, band)
  }
}
