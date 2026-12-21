/**
 * The virtual band on the shared musical clock: the performance controller
 * asks it, beat by beat, what the musicians play, right after the drummer.
 * The bass guitarist (11A), keyboardist (11B), organist (11C) and percussionist (11D).
 */
import { bassBar, kickSteps, styleFor, type BassNote } from '@shared/band/bass'
import { keysBar, soundFor, type KeysNote } from '@shared/band/keys'
import { organBar, organStyleFor, type OrganNote } from '@shared/band/organ'
import { percussionBar, type PercHit } from '@shared/band/percussion'
import { parseChordLine, type Chord } from '@shared/band/harmony'
import { DEFAULT_BAND, type BandSettings } from '@shared/band/settings'
import { beatsInBar, isCompound, type Groove, type PartId } from '@shared/groove'
import type { LiveState } from '../live/stageLogic'
import { nextBarState } from './grooveEngine'

/** A note for this beat: `at` is in beats from the start of the beat. */
export type BeatNote = (BassNote & { instrument: 'bass' }) | (KeysNote & { instrument: 'keys' }) | (OrganNote & { instrument: 'organ' })
  | (PercHit & { instrument: 'hand' })

export type RotarySpeed = 'slow' | 'fast' | 'off'

export class BandPlayer {
  settings: BandSettings = DEFAULT_BAND
  private barKey = ''
  private bar: BeatNote[] = []
  private keysVoicing: number[] = []
  private keysPushed = false
  private organVoicing: number[] = []
  private rotary: RotarySpeed | null = null
  private rotaryChange: RotarySpeed | null = null
  private lines = new Map<string, Chord[][]>()

  reset(): void {
    this.barKey = ''
    this.bar = []
    this.keysVoicing = []
    this.keysPushed = false
    this.organVoicing = []
    this.rotary = null
    this.rotaryChange = null
  }

  /** A new rotary speaker speed for the bar that was just worked out, once. */
  takeRotary(): RotarySpeed | null {
    const r = this.rotaryChange
    this.rotaryChange = null
    return r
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
    const { bass, keys, organ, percussion } = this.settings
    if ((!bass.on && !keys.on && !organ.on && !percussion.on) || state.transport !== 'playing' || !current) return []
    const bpb = beatsInBar(state.timeSignature)
    const key = `${state.bar}:${state.sectionIndex}:${state.barInSection}`
    if (state.beat === 1 || key !== this.barKey) {
      this.barKey = key
      const { groove, part, startBar } = current
      const spb = groove.stepsPerBeat
      const next = nextBarState(state)
      const nextBars = next ? this.chordsFor(next) : []
      const nextChord = nextBars.length ? nextBars[(next!.barInSection - 1) % nextBars.length][0] : null
      const chords = this.chordsFor(state)
      const seed = state.bar * 31 + state.sectionIndex
      this.bar = []
      if (bass.on) {
        const notes = bassBar({
          chords,
          barIndex: state.barInSection - 1,
          beatsPerBar: bpb,
          stepsPerBeat: spb,
          swing: groove.swing,
          kick: kickSteps(groove.parts[part], state.bar - startBar, bpb * spb, state.intensity),
          style: styleFor(bass.style, state.feel),
          intensity: state.intensity,
          part,
          nextChord,
          seed
        })
        for (const n of notes) this.bar.push({ ...n, instrument: 'bass' })
      }
      if (keys.on) {
        const k = keysBar({
          chords,
          barIndex: state.barInSection - 1,
          beatsPerBar: bpb,
          sound: soundFor(keys.sound, state.feel),
          padUnder: keys.padUnder,
          intensity: state.intensity,
          part,
          nextChord,
          bassOn: bass.on,
          prevVoicing: this.keysVoicing,
          pushedIn: this.keysPushed,
          seed: seed + 7
        })
        this.keysVoicing = k.voicing
        this.keysPushed = k.pushed
        for (const n of k.notes) this.bar.push({ ...n, instrument: 'keys' })
      }
      if (organ.on) {
        const o = organBar({
          chords,
          barIndex: state.barInSection - 1,
          beatsPerBar: bpb,
          style: organStyleFor(organ.style, state.feel),
          intensity: state.intensity,
          part,
          nextChord,
          bassOn: bass.on,
          prevVoicing: this.organVoicing,
          rotary: organ.rotary,
          seed: seed + 13
        })
        this.organVoicing = o.voicing
        if (o.rotary !== this.rotary) this.rotaryChange = this.rotary = o.rotary
        for (const n of o.notes) this.bar.push({ ...n, instrument: 'organ' })
      }
      if (percussion.on) {
        // The hand drums need no chords: they play with the drummer, counting bars from the song's start.
        const hits = percussionBar({
          barIndex: state.bar - 1,
          beatsPerBar: bpb,
          compound: isCompound(state.timeSignature),
          swing: groove.swing,
          ensemble: percussion.ensemble,
          drums: percussion.drums,
          intensity: state.intensity,
          part,
          seed: seed + 29
        })
        for (const h of hits) this.bar.push({ ...h, instrument: 'hand' })
      }
    }
    const from = state.beat - 1
    return this.bar.filter((n) => n.at >= from - 1e-9 && n.at < from + 1 - 1e-9).map((n) => ({ ...n, at: n.at - from }))
  }
}
