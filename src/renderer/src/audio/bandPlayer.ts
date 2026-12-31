/**
 * The virtual band on the shared musical clock: the performance controller
 * asks it, beat by beat, what the musicians play, right after the drummer.
 * The bass guitarist (11A), keyboardist (11B), organist (11C) and
 * percussionist (11D), coordinated (11E): who plays follows the arrangement
 * and the operator's mutes, the chords can be transposed or taken live from
 * what the input hears, and the keys and organ share the space.
 */
import { bassBar, kickSteps, styleFor, type BassNote } from '@shared/band/bass'
import { keysBar, soundFor, type KeysNote } from '@shared/band/keys'
import { organBar, organStyleFor, type OrganNote } from '@shared/band/organ'
import { percussionBar, type PercHit } from '@shared/band/percussion'
import { detectKey, lineup, transposedKey, type Musician } from '@shared/band/coordination'
import { parseChordLine, transposeLine, type Chord } from '@shared/band/harmony'
import { signatureBar, type SignatureNote } from '@shared/band/signature'
import { DEFAULT_BAND, type BandSettings } from '@shared/band/settings'
import { beatsInBar, isCompound, type Groove, type PartId } from '@shared/groove'
import { joiningChord, type LiveState } from '../live/stageLogic'
import { nextBarState } from './grooveEngine'

/** A note for this beat: `at` is in beats from the start of the beat. */
export type BeatNote = (BassNote & { instrument: 'bass' }) | (KeysNote & { instrument: 'keys' }) | (OrganNote & { instrument: 'organ' })
  | (PercHit & { instrument: 'hand' })

export type RotarySpeed = 'slow' | 'fast' | 'off'

export class BandPlayer {
  liveShift=0
  private config: BandSettings = DEFAULT_BAND
  get settings(){return this.config}
  set settings(next:BandSettings){
    if(JSON.stringify(next)!==JSON.stringify(this.config))this.barKey=''
    const changed=next.signature!==this.config.signature
    this.config=next
    if(changed)this.onSilence?.('signature')
  }
  private barKey = ''
  private bar: BeatNote[] = []
  private keysVoicing: number[] = []
  private keysPushed = false
  private organVoicing: number[] = []
  /** Voice leading as it stood when this bar began, to work the bar out again for a live chord. */
  private barStart = { keysVoicing: [] as number[], keysPushed: false, organVoicing: [] as number[] }
  private rotary: RotarySpeed | null = null
  private rotaryChange: RotarySpeed | null = null
  private lines = new Map<string, Chord[][]>()
  private muted = new Set<Musician>()
  private muteListeners = new Set<() => void>()
  private barLiveChord: string | null = null
  /** The chord the live input is playing (Phase 11E), when the band follows it. */
  liveChord: Chord | null = null
  private home: Chord | null = null
  /** One chord held under a singer whose chords nobody knows, or null. */
  get pedal(): Chord | null {
    return this.home
  }
  set pedal(chord: Chord | null) {
    if (chord?.symbol === this.home?.symbol) return
    this.home = chord
    this.barKey = ''
  }
  private get live(): Chord | null {
    return this.home ?? (this.settings.followLive ? this.liveChord : null)
  }
  /** Called when the operator mutes a musician, to silence what is still ringing. */
  onSilence: ((m: Musician | 'signature') => void) | null = null

  reset(): void {
    this.barKey = ''
    this.bar = []
    this.keysVoicing = []
    this.keysPushed = false
    this.organVoicing = []
    this.rotary = null
    this.rotaryChange = null
  }

  /* ---------- the operator's mutes (on the stage, not saved) ---------- */

  isMuted(m: Musician): boolean {
    return this.muted.has(m)
  }

  /** Takes a musician out (or back in) from the next beat; whatever is ringing stops at once. */
  setMuted(m: Musician, muted: boolean): void {
    if (muted === this.muted.has(m)) return
    if (muted) {
      this.muted.add(m)
      this.onSilence?.(m)
    } else this.muted.delete(m)
    this.barKey = '' // work the bar out again with the new line-up
    for (const l of this.muteListeners) l()
  }

  private keysTaken = false
  /** Someone else has the keys part: the band's own keyboardist rests. */
  takeKeys(taken: boolean): void {
    if (taken === this.keysTaken) return
    this.keysTaken = taken
    if (taken) this.onSilence?.('keys')
  }

  subscribeMutes = (l: () => void): (() => void) => {
    this.muteListeners.add(l)
    return () => this.muteListeners.delete(l)
  }

  /** A new rotary speaker speed for the bar that was just worked out, once. */
  takeRotary(): RotarySpeed | null {
    const r = this.rotaryChange
    this.rotaryChange = null
    return r
  }

  private parse(line: string): Chord[][] {
    const t = this.settings.transpose + this.liveShift
    const key = `${t}|${line}`
    let c = this.lines.get(key)
    if (!c) {
      // Spelled for the key the line ends up in (Ab, not G#).
      const home = t ? detectKey(parseChordLine(line).flat()) : null
      c = parseChordLine(t ? transposeLine(line, t, home ? transposedKey(home, t) : '') : line)
      if (this.lines.size > 200) this.lines.clear()
      this.lines.set(key, c)
    }
    return c
  }

  private following(): boolean {
    return this.live !== null
  }

  /** The chord line for a section: its own, or the free-play vamp when no section has chords; transposed. */
  chordsFor(state: Pick<LiveState, 'sections' | 'sectionIndex'> & Partial<Pick<LiveState, 'joining' | 'onward'>>, sectionIndex?: number): Chord[][] {
    const joining = sectionIndex === undefined ? joiningChord(state) : ''
    if (joining) return this.parse(joining)
    const own = state.sections[sectionIndex ?? state.sectionIndex]?.chords
    if (own) return this.parse(own)
    return state.sections.some((s) => s.chords) ? [] : this.parse(this.settings.vamp)
  }

  /** The chord sounding now (for the stage display): the live one when following. */
  chordNow(state: LiveState): Chord | null {
    if (this.following()) return this.live
    const bars = this.chordsFor(state)
    if (!bars.length) return null
    const bar = bars[(state.barInSection - 1) % bars.length]
    const per = beatsInBar(state.timeSignature) / bar.length
    return bar[Math.min(bar.length - 1, Math.floor((state.beat - 1) / per))]
  }

  notesForBeat(state: LiveState, current: { groove: Groove; part: PartId; startBar: number } | null): BeatNote[] {
    const { bass, keys, organ, percussion } = this.settings
    if ((!bass.on && !keys.on && !organ.on && !percussion.on) || state.transport !== 'playing' || !current) return []
    const key = `${this.liveShift}:${state.bar}:${state.sectionIndex}:${state.barInSection}`
    const live = this.live?.symbol ?? null
    if (state.beat === 1 || key !== this.barKey) {
      // A new bar (or a new line-up): remember where the voice leading stood.
      if (key !== this.barKey) this.barStart = { keysVoicing: this.keysVoicing, keysPushed: this.keysPushed, organVoicing: this.organVoicing }
      this.barKey = key
      this.workOutBar(state, current)
    } else if (live !== this.barLiveChord) {
      // The live player changed chord mid-bar: the band moves with them from this beat.
      this.workOutBar(state, current)
    }
    const from = state.beat - 1
    return this.bar
      .filter((n) => n.at >= from - 1e-9 && n.at < from + 1 - 1e-9 && !(this.keysTaken && n.instrument === 'keys') && !this.muted.has(n.instrument === 'hand' ? 'percussion' : n.instrument))
      .map((n) => ({ ...n, at: n.at - from }))
  }

  /** What Levora's own instruments play on this beat. Drums alone still get the claps and stamps. */
  signatureForBeat(state: LiveState, current: { groove: Groove; part: PartId } | null): SignatureNote[] {
    const sound = this.settings.signature
    if (!sound || state.transport !== 'playing' || !current) return []
    const following = this.following()
    const from = state.beat - 1
    return signatureBar({
      sound,
      chords: following ? [[this.live!]] : this.chordsFor(state),
      live: following,
      barIndex: state.barInSection - 1,
      beatsPerBar: beatsInBar(state.timeSignature),
      compound: isCompound(state.timeSignature),
      swing: current.groove.swing,
      intensity: state.intensity,
      part: current.part,
      bassOn: this.settings.bass.on && !this.muted.has('bass'),
      seed: state.bar * 31 + state.sectionIndex + 53
    }).filter((n) => n.at >= from - 1e-9 && n.at < from + 1 - 1e-9).map((n) => ({ ...n, at: n.at - from }))
  }

  private workOutBar(state: LiveState, current: { groove: Groove; part: PartId; startBar: number }): void {
    const { bass, keys, organ, percussion } = this.settings
    const bpb = beatsInBar(state.timeSignature)
    const { groove, part, startBar } = current
    const spb = groove.stepsPerBeat
    const following = this.following()
    this.barLiveChord = this.live?.symbol ?? null
    // Following a live player, the band plays what it hears; there is no "next chord" to run into.
    const chords = following ? [[this.live!]] : this.chordsFor(state)
    let nextChord: Chord | null = null
    if (!following) {
      const next = nextBarState(state)
      const nextBars = next ? this.chordsFor(next) : []
      nextChord = nextBars.length ? nextBars[(next!.barInSection - 1) % nextBars.length][0] : null
    }
    const seed = state.bar * 31 + state.sectionIndex
    const keysSound = soundFor(keys.sound, state.feel)
    const who = lineup(this.settings, state.intensity, this.muted, keysSound === 'piano' || keysSound === 'epiano')
    const start = this.barStart
    this.bar = []
    if (who.bass) {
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
    if (who.keys) {
      const k = keysBar({
        chords,
        barIndex: state.barInSection - 1,
        beatsPerBar: bpb,
        sound: keysSound,
        padUnder: who.padUnder,
        intensity: state.intensity,
        part,
        nextChord,
        bassOn: who.bass,
        prevVoicing: start.keysVoicing,
        pushedIn: start.keysPushed,
        seed: seed + 7
      })
      this.keysVoicing = k.voicing
      this.keysPushed = k.pushed
      for (const n of k.notes) this.bar.push({ ...n, instrument: 'keys' })
    }
    if (who.organ) {
      const o = organBar({
        chords,
        barIndex: state.barInSection - 1,
        beatsPerBar: bpb,
        style: who.organHolds ? 'worship' : organStyleFor(organ.style, state.feel),
        intensity: state.intensity,
        part,
        nextChord,
        bassOn: who.bass,
        prevVoicing: start.organVoicing,
        rotary: organ.rotary,
        seed: seed + 13
      })
      this.organVoicing = o.voicing
      if (o.rotary !== this.rotary) this.rotaryChange = this.rotary = o.rotary
      // Sharing with the piano, the organ's right hand moves up out of its way.
      for (const n of o.notes) this.bar.push({ ...n, midi: n.midi >= 53 ? n.midi + who.organShift : n.midi, instrument: 'organ' })
    }
    if (who.percussion) {
      // The hand drums need no chords: they play with the drummer, counting bars from the song's start.
      const hits = percussionBar({
        barIndex: state.bar - 1,
        beatsPerBar: bpb,
        compound: isCompound(state.timeSignature),
        swing: groove.swing,
        ensemble: percussion.ensemble,
        drums: percussion.drums,
        levels: percussion.levels,
        intensity: state.intensity,
        part,
        seed: seed + 29
      })
      for (const h of hits) this.bar.push({ ...h, instrument: 'hand' })
    }
  }
}
