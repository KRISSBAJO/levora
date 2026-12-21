import { createContext, useContext, useEffect, useState, useSyncExternalStore, type ReactNode } from 'react'
import { useSettings } from '../settings/SettingsContext'
import type { LiveState } from '../live/stageLogic'
import { AudioEngine, type EngineStatus, type KitLoadResult } from './engine'
import { BUILT_IN_KIT_ID, builtInKit, type Kit } from '@shared/kit'
import { bridge } from '../bridge'
import { PerformanceController } from './performance'

interface PerformanceValue {
  engine: AudioEngine
  controller: PerformanceController
  /** Makes `kit` the playing kit (after it is edited in Drum Studio, say). */
  loadKit(kit: Kit): Promise<KitLoadResult>
}

const Ctx = createContext<PerformanceValue | null>(null)

/**
 * Owns the audio engine and the performance for the whole app session, above
 * the router, so moving between screens never stops the music.
 */
export function PerformanceProvider({ children }: { children: ReactNode }) {
  const { settings } = useSettings()
  const [value, setValue] = useState<PerformanceValue | null>(null)

  // Created once, as soon as settings (default tempo and meter) are known.
  useEffect(() => {
    if (!settings || value) return
    const engine = new AudioEngine()
    const controller = new PerformanceController(engine, {
      bpm: settings.defaultTempo,
      timeSignature: settings.defaultTimeSignature
    })
    const loadKit = (kit: Kit): Promise<KitLoadResult> => engine.setKit(kit, (id) => bridge.readSample(id))
    setValue({ engine, controller, loadKit })
    // Development builds only: lets the engine be inspected from devtools.
    if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__levora = { engine, controller }
  }, [settings, value])

  useEffect(() => () => value?.controller.dispose(), [value])

  // Keep the engine in step with saved audio settings.
  useEffect(() => {
    if (!value || !settings) return
    value.engine.setMasterVolume(settings.masterVolume)
    value.engine.setClickVolume(settings.clickVolume)
    value.engine.setLatencyMode(settings.latencyMode)
    value.controller.setMetronome(settings.metronome)
  }, [value, settings])

  // Load the chosen kit at startup and whenever another kit is chosen.
  useEffect(() => {
    if (!value || !settings) return
    const id = settings.activeKitId || BUILT_IN_KIT_ID
    let cancelled = false
    bridge
      .listKits()
      .then((kits) => {
        if (cancelled) return
        void value.loadKit(kits.find((k) => k.id === id) ?? builtInKit())
      })
      .catch(() => void value.loadKit(builtInKit()))
    return () => {
      cancelled = true
    }
  }, [value, settings?.activeKitId]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!value || !settings) return
    void value.engine.setOutputDevice(settings.outputDeviceId)
  }, [value, settings?.outputDeviceId]) // eslint-disable-line react-hooks/exhaustive-deps

  // Same tree shape before and after the engine exists, so the app never remounts.
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function usePerformance(): PerformanceValue | null {
  return useContext(Ctx)
}

const noop = (): (() => void) => () => {}

export function useLiveState(controller: PerformanceController): LiveState {
  return useSyncExternalStore(controller.subscribe, controller.getSnapshot)
}

export function useEngineStatus(engine: AudioEngine | undefined): EngineStatus | null {
  return useSyncExternalStore(
    engine ? (l) => engine.subscribe(l) : noop,
    () => engine?.getStatus() ?? null
  )
}
