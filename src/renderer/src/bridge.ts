import { DEFAULT_SETTINGS, type AppSettings, type LevoraBridge } from '@shared/types'
import { sanitizeSettings } from '@shared/settings'
import { builtInGrooves } from '@shared/builtinGrooves'
import { isBuiltInGroove, sanitizeGroove, type Groove } from '@shared/groove'
import { builtInKit, isBuiltIn, kitSampleIds, sanitizeKit, type Kit, type SampleInfo } from '@shared/kit'
import { parseWav } from '@shared/wav'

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

  // Samples and kits live in memory here: the browser preview is for UI work.
  const sampleData = new Map<string, { info: SampleInfo; bytes: ArrayBuffer }>()
  const kits = new Map<string, Kit>()
  const grooves = new Map<string, Groove>()
  let wakeLock: { release(): Promise<void> } | null = null
  const sha256 = async (data: ArrayBuffer): Promise<string> =>
    Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', data)))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('')

  return {
    async listSamples() {
      return [...sampleData.values()].map((s) => s.info)
    },
    async importSample(name, data) {
      const wav = parseWav(new Uint8Array(data))
      const id = await sha256(data)
      const info: SampleInfo = {
        id,
        name: name.replace(/\.wav$/i, ''),
        bytes: data.byteLength,
        durationSeconds: wav.durationSeconds,
        sampleRate: wav.sampleRate,
        channels: wav.channels
      }
      sampleData.set(id, { info, bytes: data.slice(0) })
      return info
    },
    async readSample(id) {
      const s = sampleData.get(id)
      if (!s) throw new Error('Sample file is missing from the library.')
      return s.bytes.slice(0)
    },
    async deleteSample(id) {
      const users = [...kits.values()].filter((k) => kitSampleIds(k).includes(id)).map((k) => k.name)
      if (users.length) throw new Error(`Still used by: ${users.join(', ')}`)
      sampleData.delete(id)
    },
    async listGrooves() {
      return [...builtInGrooves(), ...[...grooves.values()].sort((a, b) => a.name.localeCompare(b.name))]
    },
    async saveGroove(groove) {
      const id = !groove.id || isBuiltInGroove(groove) ? crypto.randomUUID() : groove.id
      const saved = { ...sanitizeGroove({ ...groove, id }), updatedAt: new Date().toISOString() }
      grooves.set(id, saved)
      return saved
    },
    async deleteGroove(id) {
      if (isBuiltInGroove(id)) throw new Error('Built-in grooves cannot be deleted.')
      grooves.delete(id)
    },
    async listKits() {
      return [builtInKit(), ...[...kits.values()].sort((a, b) => a.name.localeCompare(b.name))]
    },
    async saveKit(kit) {
      const id = !kit.id || isBuiltIn(kit) ? crypto.randomUUID() : kit.id
      const saved = { ...sanitizeKit({ ...kit, id }), updatedAt: new Date().toISOString() }
      kits.set(id, saved)
      return saved
    },
    async deleteKit(id) {
      kits.delete(id)
    },
    async exportKit() {
      return { saved: false as const }
    },
    async importKit() {
      return null
    },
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
    async setFullScreen(on) {
      try {
        if (on && !document.fullscreenElement) await document.documentElement.requestFullscreen?.()
        if (!on && document.fullscreenElement) await document.exitFullscreen?.()
      } catch {
        /* the browser refused (no user gesture): stage mode still hides the navigation */
      }
    },
    onFullScreenChange(listener) {
      const handler = (): void => listener(!!document.fullscreenElement)
      document.addEventListener('fullscreenchange', handler)
      return () => document.removeEventListener('fullscreenchange', handler)
    },
    async setPerforming(on) {
      // Keep the screen on where the browser allows it.
      try {
        if (on && !wakeLock) {
          const nav = navigator as Navigator & { wakeLock?: { request(type: 'screen'): Promise<{ release(): Promise<void> }> } }
          wakeLock = (await nav.wakeLock?.request('screen')) ?? null
        } else if (!on && wakeLock) {
          await wakeLock.release()
          wakeLock = null
        }
      } catch {
        /* not available */
      }
    },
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
