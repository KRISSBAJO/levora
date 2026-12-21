/**
 * The virtual band on the shared musical clock: the performance controller
 * asks it, beat by beat, what the musicians play, right after the drummer.
 * For now the bass guitarist (Phase 11A).
 */
import { bassBar, kickSteps, styleFor, type BassNote } from '@shared/band/bass'
import { parseChordLine, type Chord } from '@shared/band/harmony'
import { DEFAULT_BAND, type BandSettings } from '@shared/band/settings'
import { beatsInBar, type Groove, type PartId } from '@shared/groove'
import type { LiveState } from '../live/stageLogic'
import { nextBarState } from './grooveEngine'

/** A note for this beat: `at` is in beats from the start of the beat. */
export interface BeatNote extends BassNote {
  instrument: 'bass'
}

export class BandPlayer {
  settings: BandSettings = DEFAULT_BAND
  private barKey = ''
  private bar: BassNote[] = []
  private lines = new Map<string, Chord[][]>()

  reset(): void {
    this.barKey = ''
    this.bar = []
  }

  private parse(line: string): Chord[][] {
    let c = this.lines.get(line)
    if (!c) {
      c = parseChordLine(line)
      if (this.lines.size > 200) this.lines.clear()
      this.lines.set(line, c)
    }
    return c
  }

  /** The chord line for a section: its own, or the free-play vamp when no section has chords. */
  chordsFor(state: Pick<LiveState, 'sections' | 'sectionIndex'>, sectionIndex = state.sectionIndex): Chord[][] {
    const own = state.sections[sectionIndex]?.chords
    if (own) return this.parse(own)
    return state.sections.some((s) => s.chords) ? [] : this.parse(this.settings.vamp)
  }

  /** The chord sounding now (for the stage display). */
  chordNow(state: LiveState): Chord | null {
    const bars = this.chordsFor(state)
    if (!bars.length) return null
    const bar = bars[(state.barInSection - 1) % bars.length]
    const per = beatsInBar(state.timeSignature) / bar.length
    return bar[Math.min(bar.length - 1, Math.floor((state.beat - 1) / per))]
  }

  notesForBeat(state: LiveState, current: { groove: Groove; part: PartId; startBar: number } | null): BeatNote[] {
    if (!this.settings.bass.on || state.transport !== 'playing' || !current) return []
    const bpb = beatsInBar(state.timeSignature)
    const key = `${state.bar}:${state.sectionIndex}:${state.barInSection}`
    if (state.beat === 1 || key !== this.barKey) {
      this.barKey = key
      const { groove, part, startBar } = current
      const spb = groove.stepsPerBeat
      const next = nextBarState(state)
      const nextBars = next ? this.chordsFor(next) : []
      const nextChord = nextBars.length ? nextBars[(next!.barInSection - 1) % nextBars.length][0] : null
      this.bar = bassBar({
        chords: this.chordsFor(state),
        barIndex: state.barInSection - 1,
        beatsPerBar: bpb,
        stepsPerBeat: spb,
        swing: groove.swing,
        kick: kickSteps(groove.parts[part], state.bar - startBar, bpb * spb, state.intensity),
        style: styleFor(this.settings.bass.style, state.feel),
        intensity: state.intensity,
        part,
        nextChord,
        seed: state.bar * 31 + state.sectionIndex
      })
    }
    const from = state.beat - 1
    return this.bar.filter((n) => n.at >= from && n.at < from + 1).map((n) => ({ ...n, at: n.at - from, instrument: 'bass' as const }))
  }
}
