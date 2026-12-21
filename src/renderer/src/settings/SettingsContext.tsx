import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { AppSettings, LevoraBridge } from '@shared/types'

interface SettingsState {
  settings: AppSettings | null
  /** The theme actually shown, after resolving "system". */
  resolvedTheme: 'dark' | 'light'
  update(patch: Partial<AppSettings>): Promise<void>
  reset(): Promise<void>
  error: string | null
}

const SettingsContext = createContext<SettingsState | null>(null)

export function SettingsProvider({ bridge, children }: { bridge: LevoraBridge; children: ReactNode }) {
  const [settings, setSettings] = useState<AppSettings | null>(null)
  const [systemDark, setSystemDark] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let alive = true
    Promise.all([bridge.getSettings(), bridge.getSystemIsDark()])
      .then(([s, dark]) => {
        if (!alive) return
        setSettings(s)
        setSystemDark(dark)
      })
      .catch((err: Error) => alive && setError(err.message))
    const off = bridge.onSystemThemeChange(setSystemDark)
    return () => {
      alive = false
      off()
    }
  }, [bridge])

  const resolvedTheme: 'dark' | 'light' =
    settings?.theme === 'light' ? 'light' : settings?.theme === 'system' && !systemDark ? 'light' : 'dark'

  useEffect(() => {
    document.documentElement.dataset.theme = resolvedTheme
  }, [resolvedTheme])

  const update = useCallback(
    async (patch: Partial<AppSettings>) => {
      // Optimistic: the UI responds immediately, then takes the saved value.
      setSettings((prev) => (prev ? { ...prev, ...patch } : prev))
      try {
        setSettings(await bridge.updateSettings(patch))
        setError(null)
      } catch (err) {
        setError((err as Error).message)
        setSettings(await bridge.getSettings().catch(() => null))
      }
    },
    [bridge]
  )

  const reset = useCallback(async () => {
    setSettings(await bridge.resetSettings())
  }, [bridge])

  const value = useMemo(
    () => ({ settings, resolvedTheme, update, reset, error }),
    [settings, resolvedTheme, update, reset, error]
  )
  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>
}

export function useSettings(): SettingsState {
  const ctx = useContext(SettingsContext)
  if (!ctx) throw new Error('useSettings must be used inside <SettingsProvider>')
  return ctx
}
