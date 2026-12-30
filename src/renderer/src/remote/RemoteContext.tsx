import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import type { RemoteStatus } from '@shared/remote'
import { actionLabel } from '@shared/hardware'
import { bridge } from '../bridge'
import { usePerformance } from '../audio/PerformanceContext'
import { useHardware } from '../hardware/HardwareContext'
import { useLibrary } from '../setlist/LibraryContext'
import { useSettings } from '../settings/SettingsContext'
import { wordsDesk } from '../words/wordsDesk'
import { connectPhones } from './playing'
import { toRemoteState } from './remoteState'

interface RemoteValue {
  status: RemoteStatus | null
  /** The last command a phone sent, for the stage to show who did what. */
  last: { text: string; at: number } | null
}

const Ctx = createContext<RemoteValue>({ status: null, last: null })

/**
 * Links the stage to the phone remote: publishes what phones should see and
 * runs what they press through the same path as pedals (so the stage lock
 * applies and Stop and Panic always work).
 */
export function RemoteProvider({ children }: { children: ReactNode }) {
  const perf = usePerformance()
  const lib = useLibrary()
  const hw = useHardware()
  const { settings } = useSettings()
  const [status, setStatus] = useState<RemoteStatus | null>(null)
  const [last, setLast] = useState<RemoteValue['last']>(null)
  const enabled = settings?.remote.enabled ?? false
  const metronome = settings?.metronome ?? false

  useEffect(() => {
    let alive = true
    void bridge.getRemoteStatus().then((s) => alive && setStatus(s), () => {})
    const off = bridge.onRemoteStatus(setStatus)
    return () => {
      alive = false
      off()
    }
  }, [enabled])

  const performRef = useRef(hw.perform)
  performRef.current = hw.perform
  useEffect(
    () =>
      bridge.onRemoteCommand(({ action, device }) => {
        performRef.current(action)
        setLast({ text: `${actionLabel(action)} from ${device}`, at: Date.now() })
      }),
    []
  )

  const engine = perf?.engine
  useEffect(() => (engine ? connectPhones(engine) : undefined), [engine])

  // Publish the stage while the remote is on.
  const service = lib.stageSetlist
    ? {
        service: lib.stageSetlist.id.startsWith('song:') ? '' : lib.stageSetlist.name,
        index: lib.stageIndex,
        count: lib.stageSlots.length,
        nextSong: lib.stageSlots[lib.stageIndex + 1]?.label ?? ''
      }
    : null
  const serviceRef = useRef(service)
  serviceRef.current = service
  useEffect(() => {
    if (!enabled || !perf) return
    const c = perf.controller
    const publish = (): void => bridge.publishRemoteState({ ...toRemoteState(c.getSnapshot(), serviceRef.current, metronome, c.band), words: wordsDesk.now() })
    publish()
    const offs = [c.subscribe(publish), wordsDesk.subscribe(publish)]
    return () => offs.forEach((off) => off())
  }, [enabled, perf, metronome, service?.service, service?.index, service?.count, service?.nextSong]) // eslint-disable-line react-hooks/exhaustive-deps

  return <Ctx.Provider value={{ status, last }}>{children}</Ctx.Provider>
}

export function useRemote(): RemoteValue {
  return useContext(Ctx)
}
