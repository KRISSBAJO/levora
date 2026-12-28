/**
 * Level 4, adaptive performance: weighs what the band is doing (listening),
 * what the leader says (voice) and where the song is (arrangement), and
 * either suggests a change or, in Auto and when confident enough, makes it.
 *
 * The operator stays in control:
 * - Off does nothing. Suggest only proposes; the operator taps to accept.
 * - Anything the operator does wins: the AI stays out of that kind of change
 *   for a while (manual override).
 * - The AI can never stop the music, and after Stop or Panic it goes quiet
 *   until the operator starts playing again. It never touches the lock.
 */
import type { Feel } from '../groove'
import type { ListenEvent, ListenSnapshot } from './listen'
import type { AiSettings } from './settings'
import { suggestTransition, type SectionInfo } from './assist'
import { foldTempo } from './tempo'
import type { CueMatch } from './voice'

export type AiAction =
  | { kind: 'repeat' }
  /** Lets a held section move on (after "one more time"). */
  | { kind: 'release-repeat' }
  | { kind: 'build' }
  | { kind: 'bring-down' }
  | { kind: 'feel'; feel: Feel }
  | { kind: 'event'; event: 'fill' | 'fillLong' | 'break' | 'ending' }
  | { kind: 'tempo'; bpm: number }

export type AiCategory = 'tempo' | 'intensity' | 'feel' | 'event' | 'repeat'
export const categoryOf = (a: AiAction): AiCategory =>
  a.kind === 'build' || a.kind === 'bring-down'
    ? 'intensity'
    : a.kind === 'tempo'
      ? 'tempo'
      : a.kind === 'release-repeat'
        ? 'repeat'
        : a.kind

export type AiSource = 'listening' | 'voice' | 'arrangement'

export interface Suggestion {
  id: number
  action: AiAction
  label: string
  reason: string
  confidence: number
  source: AiSource
  createdAt: number
  expiresAt: number
  /** Only useful until the end of this bar (a fill before a new section). */
  untilBar?: number
}

export interface AiLogEntry {
  at: number
  text: string
  kind: 'auto' | 'accepted' | 'dismissed' | 'override' | 'heard'
}

/** What the director needs to know about the stage. */
export interface StageView {
  transport: 'stopped' | 'count-in' | 'playing'
  bpm: number
  bar: number
  feel: Feel
  intensity: number
  targetIntensity: number
  queuedEvent: string | null
  repeat: boolean
  locked: boolean
  sectionIndex: number
  barInSection: number
  sections: Array<SectionInfo & { bars: number; transition?: string }>
}

export interface DirectorSnapshot {
  suggestions: Suggestion[]
  log: AiLogEntry[]
  /** After Stop or Panic, until the operator plays again. */
  dormant: boolean
  /** Categories the operator took over, with when that ends (ms). */
  overrides: Partial<Record<AiCategory, number>>
}

export function describeAction(a: AiAction): string {
  switch (a.kind) {
    case 'repeat':
      return 'One more time'
    case 'release-repeat':
      return 'Move on'
    case 'build':
      return 'Build'
    case 'bring-down':
      return 'Bring down'
    case 'feel':
      return a.feel === 'praise' ? 'Praise feel' : 'Worship feel'
    case 'event':
      return { fill: 'Fill', fillLong: 'Long fill', break: 'Break', ending: 'Ending' }[a.event]
    case 'tempo':
      return `Tempo ${Math.round(a.bpm)}`
  }
}

/** How long the AI keeps out of a change after the operator makes one. */
export const OVERRIDE_MS = 10000
const SUGGESTION_MS = 8000
const LOG_MAX = 40

export class AdaptiveDirector {
  private snap: DirectorSnapshot = { suggestions: [], log: [], dormant: false, overrides: {} }
  private listeners = new Set<() => void>()
  private nextId = 1
  private anchorBpm: number | null = null
  private lastAuto: Partial<Record<AiCategory, number>> = {}
  private mismatchBars = 0
  private lastBar = -1
  private onceMore: { section: number; armedAt: number } | null = null
  private suggestedForBar = -1
  private prevView: { section: number; barInSection: number } | null = null

  constructor(
    public settings: AiSettings,
    private readonly now: () => number = Date.now
  ) {}

  subscribe = (l: () => void): (() => void) => {
    this.listeners.add(l)
    return () => this.listeners.delete(l)
  }
  getSnapshot = (): DirectorSnapshot => this.snap
  private set(patch: Partial<DirectorSnapshot>): void {
    this.snap = { ...this.snap, ...patch }
    for (const l of this.listeners) l()
  }
  private log(text: string, kind: AiLogEntry['kind']): void {
    this.set({ log: [{ at: this.now(), text, kind }, ...this.snap.log].slice(0, LOG_MAX) })
  }

  /* ---------- the operator ---------- */

  /** Every operator action on the stage (buttons, keys, pedals, phones). */
  noteOperator(type: string): void {
    const t = this.now()
    if (type === 'stop' || type === 'panic') {
      this.onceMore = null
      this.set({ dormant: true, suggestions: [] })
      if (this.settings.mode !== 'off') this.log(type === 'panic' ? 'Panic: AI paused until you play again' : 'Stopped: AI paused until you play again', 'override')
      return
    }
    if (type === 'play' || type === 'count-in') {
      this.forgetBars()
      this.set({ dormant: false, suggestions: [], overrides: {} })
      return
    }
    const cat: AiCategory | null =
      type === 'build' || type === 'bring-down'
        ? 'intensity'
        : type === 'feel'
          ? 'feel'
          : type === 'event'
            ? 'event'
            : type === 'repeat' || type === 'call'
              ? 'repeat'
              : type === 'set-bpm' || type === 'tap'
                ? 'tempo'
                : null
    if (!cat) return
    if (cat === 'repeat') this.onceMore = null
    if (cat === 'tempo') this.anchorBpm = null
    this.set({
      overrides: { ...this.snap.overrides, [cat]: t + OVERRIDE_MS },
      suggestions: this.snap.suggestions.filter((s) => categoryOf(s.action) !== cat)
    })
  }

  accept(id: number): AiAction | null {
    const s = this.snap.suggestions.find((x) => x.id === id)
    if (!s) return null
    this.set({ suggestions: this.snap.suggestions.filter((x) => x.id !== id) })
    this.log(`${s.label} (you accepted)`, 'accepted')
    if (s.action.kind === 'repeat') this.onceMore = { section: -1, armedAt: -1 }
    return s.action
  }

  dismiss(id: number): void {
    const s = this.snap.suggestions.find((x) => x.id === id)
    if (!s) return
    this.set({ suggestions: this.snap.suggestions.filter((x) => x.id !== id) })
    this.log(`${s.label} dismissed`, 'dismissed')
  }

  clear(): void {
    this.onceMore = null
    this.set({ suggestions: [] })
  }

  /** A new performance: bar numbers start again. */
  private forgetBars(): void {
    this.anchorBpm = null
    this.lastBar = -1
    this.suggestedForBar = -1
    this.mismatchBars = 0
    this.prevView = null
  }

  /* ---------- deciding ---------- */

  private blocked(cat: AiCategory): boolean {
    const until = this.snap.overrides[cat]
    return until !== undefined && until > this.now()
  }

  /**
   * Offers a change. Returns it if the AI should make it now (Auto, confident,
   * not overridden), otherwise shows it as a suggestion.
   */
  private propose(action: AiAction, reason: string, confidence: number, source: AiSource, untilBar?: number): AiAction | null {
    const mode = this.settings.mode
    const cat = categoryOf(action)
    if (mode === 'off' || this.snap.dormant || this.blocked(cat)) return null
    const t = this.now()
    const label = describeAction(action)
    if (mode === 'auto' && confidence >= this.settings.threshold && (cat === 'tempo' || t - (this.lastAuto[cat] ?? -Infinity) > 4000)) {
      this.lastAuto[cat] = t
      if (cat !== 'tempo') this.log(`${label}: ${reason} (${Math.round(confidence * 100)} %)`, 'auto')
      if (action.kind === 'repeat') this.onceMore = { section: -1, armedAt: -1 }
      return action
    }
    // One suggestion per kind of change; the newest wins. The same one again
    // keeps its card (and its id), so a button never moves under a finger.
    const same = this.snap.suggestions.find((x) => categoryOf(x.action) === cat && x.label === label)
    const rest = this.snap.suggestions.filter((x) => categoryOf(x.action) !== cat)
    const s: Suggestion = { id: same?.id ?? this.nextId++, action, label, reason, confidence, source, createdAt: same?.createdAt ?? t, expiresAt: t + SUGGESTION_MS, untilBar }
    this.set({ suggestions: [s, ...rest].slice(0, 4) })
    return null
  }

  /** A cue the leader said. */
  onVoice(m: CueMatch): AiAction[] {
    if (this.settings.mode === 'off') return []
    this.log(`Heard “${m.heard}” (${Math.round(m.confidence * 100)} %)`, 'heard')
    const a = this.propose(m.cue.action, `the leader said “${m.heard}”`, m.confidence, 'voice')
    return a ? [a] : []
  }

  /** A change in the band (louder, softer, stopped). */
  onListen(e: ListenEvent, stage: StageView, listen: ListenSnapshot): AiAction[] {
    if (stage.transport !== 'playing' || stage.locked) return []
    const out: AiAction[] = []
    const push = (a: AiAction | null): void => void (a && out.push(a))
    if (e.change === 'rise' && stage.targetIntensity < 5) {
      push(this.propose({ kind: 'build' }, `the band got louder (+${e.amount} dB)`, Math.min(0.9, 0.55 + e.amount / 25), 'listening'))
      if (listen.calibrated && listen.energyLevel >= 5 && stage.feel === 'worship')
        push(this.propose({ kind: 'feel', feel: 'praise' }, 'the band is at full energy', 0.55, 'listening'))
    } else if (e.change === 'drop' && stage.targetIntensity > 1) {
      push(this.propose({ kind: 'bring-down' }, `the band got softer (${e.amount} dB)`, Math.min(0.9, 0.55 + -e.amount / 25), 'listening'))
      if (listen.calibrated && listen.energyLevel <= 2 && stage.feel === 'praise')
        push(this.propose({ kind: 'feel', feel: 'worship' }, 'the band went quiet and gentle', 0.55, 'listening'))
    } else if (e.change === 'silence' && !stage.queuedEvent) {
      push(this.propose({ kind: 'event', event: 'break' }, 'the band stopped playing', 0.6, 'listening'))
    }
    return out
  }

  /** Called on every downbeat. */
  onBar(stage: StageView, listen: ListenSnapshot | null): AiAction[] {
    const t = this.now()
    // Old suggestions go, and a fill offered for the last bar goes when that bar has passed.
    const live = this.snap.suggestions.filter((s) => s.expiresAt > t && (s.untilBar === undefined || stage.bar <= s.untilBar))
    if (live.length !== this.snap.suggestions.length) this.set({ suggestions: live })
    if (stage.transport !== 'playing' || this.settings.mode === 'off' || this.snap.dormant || stage.locked) {
      if (stage.transport === 'stopped') this.forgetBars()
      return []
    }
    if (stage.bar === this.lastBar) return []
    this.lastBar = stage.bar
    this.anchorBpm ??= stage.bpm
    const out: AiAction[] = []
    const push = (a: AiAction | null): void => void (a && out.push(a))

    // "One more time": hold the section once, then let it move on.
    const prev = this.prevView
    this.prevView = { section: stage.sectionIndex, barInSection: stage.barInSection }
    if (this.onceMore) {
      const looped = prev && prev.section === stage.sectionIndex && prev.barInSection > 1 && stage.barInSection === 1
      if (this.onceMore.section < 0 && looped && stage.repeat) {
        // Heard in the last bar: the extra time has just begun, so let it move on after this one.
        this.onceMore = null
        out.push({ kind: 'release-repeat' })
        this.log('Section repeated once; moving on', 'auto')
      } else if (this.onceMore.section < 0) this.onceMore = { section: stage.sectionIndex, armedAt: stage.bar }
      else if (stage.barInSection === 1 && stage.bar > this.onceMore.armedAt && stage.repeat) {
        this.onceMore = null
        out.push({ kind: 'release-repeat' })
        this.log('Section repeated once; moving on', 'auto')
      } else if (stage.sectionIndex !== this.onceMore.section || !stage.repeat) this.onceMore = null
    }

    // Follow the band's tempo, within the drift the operator allows.
    const tempo = listen?.tempo
    if (this.settings.followTempo && tempo && tempo.confidence >= 0.5 && listen?.active) {
      const heard = foldTempo(tempo.bpm, stage.bpm)
      const diff = heard - stage.bpm
      const drift = Math.abs(heard - this.anchorBpm) / this.anchorBpm
      if (Math.abs(diff) >= 1.5 && drift <= this.settings.maxTempoDrift / 100) {
        if (this.settings.mode === 'auto' && tempo.confidence >= this.settings.threshold && !this.blocked('tempo')) {
          // Ease towards it, at most 2 BPM a bar, like a drummer settling in.
          push(this.propose({ kind: 'tempo', bpm: stage.bpm + Math.max(-2, Math.min(2, diff)) }, `the band is at ${heard.toFixed(1)} BPM`, tempo.confidence, 'listening'))
        } else {
          this.propose({ kind: 'tempo', bpm: Math.round(heard) }, `the band is playing at ${heard.toFixed(1)} BPM`, tempo.confidence, 'listening')
        }
      }
    }

    // Band energy against the drummer's intensity, held for two bars.
    if (listen?.calibrated && listen.active) {
      const gap = listen.energyLevel - stage.targetIntensity
      this.mismatchBars = Math.abs(gap) >= 2 ? this.mismatchBars + 1 : 0
      if (this.mismatchBars >= 2) {
        this.mismatchBars = 0
        push(
          gap > 0
            ? this.propose({ kind: 'build' }, `the band is stronger than the drums (energy ${listen.energyLevel}/5)`, 0.7, 'listening')
            : this.propose({ kind: 'bring-down' }, `the band is softer than the drums (energy ${listen.energyLevel}/5)`, 0.7, 'listening')
        )
      }
    }

    // A fill where the arrangement changes and none was planned.
    const sec = stage.sections[stage.sectionIndex]
    const next = stage.sections[stage.sectionIndex + 1] ?? null
    if (sec && next && !sec.transition && !stage.queuedEvent && !stage.repeat && stage.barInSection === sec.bars - 1 && this.suggestedForBar !== stage.bar) {
      this.suggestedForBar = stage.bar
      const f = suggestTransition(sec, next, stage.intensity)
      if (f) push(this.propose({ kind: 'event', event: f.event }, f.reason, f.confidence, 'arrangement', stage.bar))
    }
    return out
  }
}
