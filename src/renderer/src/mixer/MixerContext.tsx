import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { defaultMixer, type MixerSettings } from '@shared/mixer'
import type { AudioEngine } from '../audio/engine'
import { useSettings } from '../settings/SettingsContext'

/** What the faders and knobs change: the mixer plus the master and click faders. */
export interface MixState {
  mixer: MixerSettings
  master: number
  click: number
}

interface MixerValue {
  mix: MixState
  /** Applies at once to the sound; saved a moment later. */
  change(fn: (m: MixState) => MixState): void
  /** True until the last change is saved. */
  saving: boolean
}

const Ctx = createContext<MixerValue | null>(null)
const SAVE_DELAY = 400

/**
 * Owns the live mix. A fader drag changes the sound on every movement but is
 * written to disk once it settles, so a sound check never floods storage.
 */
export function MixerProvider({ engine, children }: { engine: AudioEngine | null; children: ReactNode }) {
  const { settings, update } = useSettings()
  const fromSettings = useMemo<MixState | null>(
    () => (settings ? { mixer: settings.mixer, master: settings.masterVolume, click: settings.clickVolume } : null),
    [settings?.mixer, settings?.masterVolume, settings?.clickVolume] // eslint-disable-line react-hooks/exhaustive-deps
  )
  const [draft, setDraft] = useState<MixState | null>(null)
  const pending = useRef<ReturnType<typeof setTimeout> | null>(null)
  const latest = useRef<MixState | null>(null)
  const mix = draft ?? fromSettings ?? { mixer: defaultMixer(), master: 0.8, click: 0.7 }

  // Settings changed elsewhere (reset, another screen): follow them unless an edit is waiting to save.
  useEffect(() => {
    if (!pending.current) setDraft(null)
  }, [fromSettings])

  useEffect(() => {
    if (!engine) return
    engine.setMixer(mix.mixer)
    engine.setMasterVolume(mix.master)
    engine.setClickVolume(mix.click)
  }, [engine, mix])

  const flush = useCallback(() => {
    pending.current = null
    const m = latest.current
    if (!m) return
    void update({ mixer: m.mixer, masterVolume: m.master, clickVolume: m.click }).then(() => {
      if (!pending.current) setDraft(null)
    })
  }, [update])

  const change = useCallback(
    (fn: (m: MixState) => MixState) => {
      setDraft((d) => {
        const next = fn(d ?? latest.current ?? mix)
        latest.current = next
        return next
      })
      if (pending.current) clearTimeout(pending.current)
      pending.current = setTimeout(flush, SAVE_DELAY)
    },
    [flush, mix]
  )

  // Save straight away if the app closes or the provider goes.
  useEffect(
    () => () => {
      if (pending.current) {
        clearTimeout(pending.current)
        flush()
      }
    },
    [flush]
  )

  const value = useMemo(() => ({ mix, change, saving: draft !== null }), [mix, change, draft])
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useMixer(): MixerValue {
  const v = useContext(Ctx)
  if (!v) throw new Error('useMixer needs MixerProvider')
  return v
}
