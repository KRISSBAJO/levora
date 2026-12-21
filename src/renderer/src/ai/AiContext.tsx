import type { KeyEstimate } from '@shared/band/coordination'
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { AdaptiveDirector, type AiAction, type DirectorSnapshot, type StageView } from '@shared/ai/director'
import { DEFAULT_AI } from '@shared/ai/settings'
import type { ListenSnapshot } from '@shared/ai/listen'
import { matchCue, type CueMatch } from '@shared/ai/voice'
import { usePerformance } from '../audio/PerformanceContext'
import type { PerformanceController } from '../audio/performance'
import type { LiveState } from '../live/stageLogic'
import { useSettings } from '../settings/SettingsContext'
import { ListeningEngine, type ListenStatus } from './listeningEngine'
import { createSpeechEngine, type SpeechStatus } from './speech'

interface AiValue {
  director: AdaptiveDirector
  listening: ListeningEngine
  speech: SpeechStatus
  /** The last cue heard (or typed), for the screen. */
  lastCue: (CueMatch & { at: number }) | null
  accept(id: number): void
  dismiss(id: number): void
  /** Runs a phrase through the cue matcher as if the leader had said it. */
  tryPhrase(text: string): CueMatch | null
  /** Turns the AI off at once (the stage's AI Off button). */
  turnOff(): void
}

const Ctx = createContext<AiValue | null>(null)

export const stageView = (s: LiveState): StageView => ({
  transport: s.transport,
  bpm: s.bpm,
  bar: s.bar,
  feel: s.feel,
  intensity: s.intensity,
  targetIntensity: s.targetIntensity,
  queuedEvent: s.queuedEvent,
  repeat: s.repeat,
  locked: s.locked,
  sectionIndex: s.sectionIndex,
  barInSection: s.barInSection,
  sections: s.sections
})

/**
 * Makes an AI change on the stage, through the same rules as the operator
 * (the lock applies). Each change is made only if it is not already so,
 * because stage buttons toggle (a second Fill would become a long fill).
 */
export function runAiAction(c: PerformanceController, a: AiAction): void {
  const s = c.getState()
  switch (a.kind) {
    case 'repeat':
      if (!s.repeat) c.dispatchAsAi({ type: 'repeat' })
      return
    case 'release-repeat':
      if (s.repeat) c.dispatchAsAi({ type: 'repeat' })
      return
    case 'build':
      if (s.targetIntensity < 5) c.dispatchAsAi({ type: 'build' })
      return
    case 'bring-down':
      if (s.targetIntensity > 1) c.dispatchAsAi({ type: 'bring-down' })
      return
    case 'feel':
      if ((s.nextFeel ?? s.feel) !== a.feel) c.dispatchAsAi({ type: 'feel', feel: a.feel })
      return
    case 'event':
      if (s.queuedEvent !== a.event && !(a.event === 'fill' && s.queuedEvent === 'fillLong')) c.dispatchAsAi({ type: 'event', event: a.event })
      return
    case 'tempo':
      c.dispatchAsAi({ type: 'set-bpm', bpm: a.bpm })
  }
}

export function AiProvider({ children }: { children: ReactNode }) {
  const perf = usePerformance()
  const { settings, update } = useSettings()
  const ai = settings?.ai ?? DEFAULT_AI
  const director = useMemo(() => new AdaptiveDirector(DEFAULT_AI), [])
  const listening = useMemo(() => new ListeningEngine(), [])
  const [speech, setSpeech] = useState<SpeechStatus>({ state: 'off' })
  const [lastCue, setLastCue] = useState<AiValue['lastCue']>(null)
  const controllerRef = useRef<PerformanceController | null>(null)
  controllerRef.current = perf?.controller ?? null
  director.settings = ai

  const run = useCallback((actions: AiAction[]) => {
    const c = controllerRef.current
    if (c) for (const a of actions) runAiAction(c, a)
  }, [])

  // The operator's own changes (buttons, keys, pedals, phones) take priority.
  useEffect(() => {
    const c = perf?.controller
    if (!c) return
    return c.onAction((action, by) => {
      if (by === 'operator') director.noteOperator(action.type)
    })
  }, [perf, director])

  // Each downbeat: let the director look at the band and the arrangement.
  useEffect(() => {
    const c = perf?.controller
    if (!c) return
    let lastBar = -1
    return c.subscribe(() => {
      const s = c.getSnapshot()
      listening.analyzer.prior = s.bpm
      if (s.transport !== 'playing') {
        lastBar = -1
        director.onBar(stageView(s), null)
        return
      }
      if (s.beat !== 1 || s.bar === lastBar) return
      lastBar = s.bar
      const snap: ListenSnapshot | null = listening.getStatus().state === 'listening' ? listening.getSnapshot() : null
      run(director.onBar(stageView(s), snap))
    })
  }, [perf, director, listening, run])

  // Changes heard in the band.
  useEffect(
    () =>
      listening.onEvent((e) => {
        const c = controllerRef.current
        if (c) run(director.onListen(e, stageView(c.getState()), listening.getSnapshot()))
      }),
    [listening, director, run]
  )

  // Listening on or off, or another input. The band also listens when it follows a live player's chords.
  const followLive = settings?.band.followLive ?? false
  useEffect(() => {
    if ((ai.listen && ai.mode !== 'off') || followLive) void listening.start(ai.inputDeviceId, ai.inputChannel)
    else void listening.stop()
  }, [listening, ai.listen, ai.mode, ai.inputDeviceId, ai.inputChannel, followLive])

  // The chords heard on the input go to the band (used only when it is set to follow them).
  useEffect(() => {
    const c = perf?.controller
    if (!c) return
    c.band.liveChord = null
    const off = listening.onChord((h) => {
      c.band.liveChord = h.chord
    })
    return () => {
      off()
      c.band.liveChord = null
    }
  }, [perf, listening])
  useEffect(() => {
    if (!followLive && perf) perf.controller.band.liveChord = null
  }, [followLive, perf])
  useEffect(() => () => void listening.stop(), [listening])

  const hearText = useCallback(
    (text: string, confidence: number): CueMatch | null => {
      const m = matchCue(text, confidence)
      if (!m) return null
      setLastCue({ ...m, at: Date.now() })
      run(director.onVoice(m))
      return m
    },
    [director, run]
  )

  // Spoken cues.
  useEffect(() => {
    if (!ai.voice || ai.mode === 'off') {
      setSpeech({ state: 'off' })
      return
    }
    const engine = createSpeechEngine()
    engine.start((text, conf) => void hearText(text, conf), setSpeech)
    return () => engine.stop()
  }, [ai.voice, ai.mode, hearText])

  const value = useMemo<AiValue>(
    () => ({
      director,
      listening,
      speech,
      lastCue,
      accept: (id) => {
        const a = director.accept(id)
        const c = controllerRef.current
        // Accepting is the operator's own choice.
        if (a && c) {
          runAiAction(c, a)
        }
      },
      dismiss: (id) => director.dismiss(id),
      tryPhrase: (text) => hearText(text, 1),
      turnOff: () => {
        director.clear()
        if (settings) void update({ ai: { ...settings.ai, mode: 'off' } })
      }
    }),
    [director, listening, speech, lastCue, hearText, settings, update]
  )
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useAi(): AiValue | null {
  return useContext(Ctx)
}

const emptyDirector: DirectorSnapshot = { suggestions: [], log: [], dormant: false, overrides: {} }
const emptySnap = (): DirectorSnapshot => emptyDirector
export function useDirector(): DirectorSnapshot {
  const ai = useAi()
  return useSyncExternalStore(ai?.director.subscribe ?? noop, ai?.director.getSnapshot ?? emptySnap)
}
export function useListening(): { status: ListenStatus; snap: ListenSnapshot | null } {
  const ai = useAi()
  const status = useSyncExternalStore(ai?.listening.subscribe ?? noop, ai?.listening.getStatus ?? offStatus)
  const snap = useSyncExternalStore(ai?.listening.subscribe ?? noop, ai?.listening.getSnapshot ?? nullSnap)
  return { status, snap: status.state === 'listening' ? snap : null }
}
const noop = (): (() => void) => () => {}
const OFF: ListenStatus = { state: 'off' }
const offStatus = (): ListenStatus => OFF
const nullSnap = (): ListenSnapshot | null => null

/** The chord and key heard on the live input (Phase 11E), updated as they change. */
export function useHeard(): { chord: string | null; key: KeyEstimate | null } {
  const ai = useAi()
  const [heard, setHeard] = useState<{ chord: string | null; key: KeyEstimate | null }>({ chord: null, key: null })
  useEffect(() => {
    if (!ai) return
    const read = (): void => {
      const h = ai.listening.getHeard()
      const chord = h.chord?.chord.symbol ?? null
      setHeard((prev) => (prev.chord === chord && prev.key?.name === h.key?.name ? prev : { chord, key: h.key }))
    }
    read()
    return ai.listening.subscribe(read)
  }, [ai])
  return heard
}
