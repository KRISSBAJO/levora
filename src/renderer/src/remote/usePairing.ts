import { useEffect, useState } from 'react'
import { bridge } from '../bridge'
import { useSettings } from '../settings/SettingsContext'
import { useRemote } from './RemoteContext'

/** Turning phones on and showing a code to scan, for every place that adds one. */
export function usePairing() {
  const { settings, update } = useSettings()
  const { status } = useRemote()
  const [error, setError] = useState('')
  const [pick, setPick] = useState(0)
  const [wanted, setWanted] = useState(false)
  const fail = (e: unknown): void => setError((e as Error).message.replace(/^Error invoking remote method '[^']+': (Error: )?/, ''))
  const code = status?.pairing?.code
  // The code runs out by itself: ask again so the page never shows a dead one.
  const until = status?.pairing?.expiresAt
  const [, tick] = useState(0)
  useEffect(() => {
    if (!until) return
    const t = setTimeout(() => tick((n) => n + 1), Math.max(0, until - Date.now()) + 50)
    return () => clearTimeout(t)
  }, [until])
  const running = !!status?.running
  // "Add" turns the phones on first when they are off, then shows the code.
  useEffect(() => {
    if (!wanted || !running) return
    setWanted(false)
    void bridge.openRemotePairing().catch(fail)
  }, [wanted, running])
  const on = settings?.remote.enabled ?? false
  const urls = status?.urls ?? []
  const url = urls[Math.min(pick, urls.length - 1)] as string | undefined
  const turn = (enabled: boolean): void => { if (settings) void update({ remote: { ...settings.remote, enabled } }).catch(fail) }
  return {
    status, on, running, urls, url, setPick, code, fail,
    /** The code can be scanned now. */
    live: !!code && !!until && until > Date.now(),
    /** Only the desktop app can serve phones. */
    desktop: status?.supported !== false,
    busy: wanted && !error && !status?.error,
    error: error || status?.error || '',
    add: (): void => { setError(''); if (!on) turn(true); setWanted(true) },
    turnOff: (): void => { setWanted(false); turn(false) },
    done: (): void => { setWanted(false); void bridge.closeRemotePairing().catch(fail) }
  }
}
