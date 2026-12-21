import { DEFAULT_SETTINGS, type AppSettings, type LevoraBridge } from '@shared/types'
import { sanitizeSettings } from '@shared/settings'

declare global {
  interface Window {
    levora?: LevoraBridge
  }
}

const STORAGE_KEY = 'levora.settings'

/**
 * Stand-in used when the renderer runs without Electron (tests, or opening
 * the dev server in a plain browser). Settings persist in localStorage.
 */
export function createBrowserBridge(storage: Storage = window.localStorage): LevoraBridge {
  const read = (): AppSettings => {
    try {
      return sanitizeSettings(JSON.parse(storage.getItem(STORAGE_KEY) ?? '{}'))
    } catch {
      return { ...DEFAULT_SETTINGS }
    }
  }
  const media = typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-color-scheme: dark)') : null

  return {
    async getInfo() {
      return {
        name: 'Levora',
        version: 'browser-preview',
        platform: 'browser',
        electron: '-',
        chrome: '-',
        node: '-',
        dataPath: '(browser storage)',
        databasePath: '(browser storage)',
        schemaVersion: 0,
        recoveredFromBackup: false
      }
    },
    async getSettings() {
      return read()
    },
    async updateSettings(patch) {
      const next = sanitizeSettings(patch, read())
      storage.setItem(STORAGE_KEY, JSON.stringify(next))
      return next
    },
    async resetSettings() {
      storage.removeItem(STORAGE_KEY)
      return { ...DEFAULT_SETTINGS }
    },
    async reportError(report) {
      console.error('[levora]', report)
    },
    async openDataFolder() {},
    async getSystemIsDark() {
      return media?.matches ?? true
    },
    onSystemThemeChange(listener) {
      if (!media) return () => {}
      const handler = (e: MediaQueryListEvent): void => listener(e.matches)
      media.addEventListener('change', handler)
      return () => media.removeEventListener('change', handler)
    }
  }
}

export const bridge: LevoraBridge = window.levora ?? createBrowserBridge()
