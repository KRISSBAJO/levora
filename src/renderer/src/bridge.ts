import {libraryStore} from './drum/libraryStore'
import type { RemoteStatus } from '@shared/remote'
import { DEFAULT_SETTINGS, type AppSettings, type LevoraBridge } from '@shared/types'
import { sanitizeSettings } from '@shared/settings'
import { buildSupportReport, supportSettings } from '@shared/backup'
import { initialUpdateStatus } from '@shared/updates'
import { builtInGrooves } from '@shared/builtinGrooves'
import { isBuiltInGroove, sanitizeGroove, type Groove } from '@shared/groove'
import { builtInKit, isBuiltIn, kitSampleIds, sanitizeKit, type Kit, type SampleInfo } from '@shared/kit'
import { parseWav } from '@shared/wav'
import { sanitizeRecord, type PackRecord } from '@shared/packs/pack'
import { sanitizeMoment } from '@shared/moment'
import {
  SANITIZE,
  builtInTemplates,
  isBuiltInTemplate,
  itemName,
  sanitizePerformance,
  type LibraryKind,
  type PerformanceRecord
} from '@shared/setlist'

declare global {
  interface Window {
    levora?: LevoraBridge
  }
}

const STORAGE_KEY = 'levora.settings'
const LIBRARY_KEY = 'levora.library'
const HISTORY_KEY = 'levora.history'
const MOMENT_KEY = 'levora.moment'

/**
 * Stand-in used when the renderer runs without Electron (tests, or opening
 * the dev server in a plain browser). Settings persist in localStorage.
 */
const DESKTOP_ONLY = 'Backups are made by the Levora desktop app.'

const UNSUPPORTED_REMOTE: RemoteStatus = { supported: false, running: false, port: 0, urls: [], pairing: null, devices: [], error: null, message: null }

export function createBrowserBridge(storage: Storage = window.localStorage): LevoraBridge {
  const read = (): AppSettings => {
    try {
      return sanitizeSettings(JSON.parse(storage.getItem(STORAGE_KEY) ?? '{}'))
    } catch {
      return { ...DEFAULT_SETTINGS }
    }
  }
  const media = typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-color-scheme: dark)') : null

  const samples=libraryStore<SampleInfo>('samples')
  const sampleData=libraryStore<ArrayBuffer>('audio')
  const kits=libraryStore<Kit>('kits')
  const packs=libraryStore<PackRecord>('packs')
  const grooveKey = 'levora.customGrooves'
  const readGrooves = (): Map<string,Groove> => {
    const stored: Groove[] = JSON.parse(storage.getItem(grooveKey) || '[]')
    return new Map(stored.map(g=>[g.id,sanitizeGroove(g)]))
  }
  const writeGrooves = (items: Map<string,Groove>) => storage.setItem(grooveKey, JSON.stringify([...items.values()]))
  let wakeLock: { release(): Promise<void> } | null = null
  // Songs, setlists and history persist in browser storage, so a reload keeps the service.
  type Store = Record<LibraryKind, Record<string, unknown>>
  const readLib = (): Store => {
    try {
      const v = JSON.parse(storage.getItem(LIBRARY_KEY) ?? '{}') as Partial<Store>
      return { song: v.song ?? {}, setlist: v.setlist ?? {}, template: v.template ?? {} }
    } catch {
      return { song: {}, setlist: {}, template: {} }
    }
  }
  const readHistory = (): PerformanceRecord[] => {
    try {
      return (JSON.parse(storage.getItem(HISTORY_KEY) ?? '[]') as unknown[]).map(sanitizePerformance)
    } catch {
      return []
    }
  }
  const sha256 = async (data: ArrayBuffer): Promise<string> =>
    Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', data)))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('')

  return {
    async listSamples() {
      return samples.all()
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
      await sampleData.set(id, data.slice(0))
      await samples.set(id,info)
      return info
    },
    async readSample(id) {
      const s = await sampleData.get(id)
      if (!s) throw new Error('Sample file is missing from the library.')
      return s.slice(0)
    },
    async deleteSample(id) {
      const users = (await kits.all()).filter((k) => kitSampleIds(k).includes(id)).map((k) => k.name)
      if (users.length) throw new Error(`Still used by: ${users.join(', ')}`)
      await samples.delete(id)
      await sampleData.delete(id)
    },
    async listGrooves() {
      return [...builtInGrooves(), ...[...readGrooves().values()].sort((a, b) => a.name.localeCompare(b.name))]
    },
    async saveGroove(groove) {
      const id = !groove.id || isBuiltInGroove(groove) ? crypto.randomUUID() : groove.id
      const saved = { ...sanitizeGroove({ ...groove, id }), updatedAt: new Date().toISOString() }
      const grooves=readGrooves()
      grooves.set(id, saved)
      writeGrooves(grooves)
      return saved
    },
    async deleteGroove(id) {
      if (isBuiltInGroove(id)) throw new Error('Built-in grooves cannot be deleted.')
      const grooves=readGrooves()
      grooves.delete(id)
      writeGrooves(grooves)
    },
    async listPacks() {
      return (await packs.all()).sort((a, b) => b.at.localeCompare(a.at))
    },
    async savePack(record) {
      const saved = sanitizeRecord(record)
      await packs.set(saved.id, saved)
      return saved
    },
    async deletePack(id) {
      await packs.delete(id)
    },
    async listLibrary(kind) {
      const lib = readLib()
      const saved = Object.values(lib[kind])
        .map((v) => {
          try {
            return SANITIZE[kind](v)
          } catch {
            return null
          }
        })
        .filter((v) => v !== null)
        .sort((a, b) => itemName(kind, a).localeCompare(itemName(kind, b)))
      return (kind === 'template' ? [...builtInTemplates(), ...saved] : saved) as never
    },
    async saveLibrary(kind, item) {
      const raw = item as unknown as Record<string, unknown>
      const needsId = typeof raw.id !== 'string' || !raw.id || (kind === 'template' && isBuiltInTemplate(raw.id))
      const saved = { ...SANITIZE[kind]({ ...raw, id: needsId ? crypto.randomUUID() : raw.id }), updatedAt: new Date().toISOString() }
      const lib = readLib()
      const shelf: Record<string, unknown> = lib[kind as LibraryKind]
      shelf[saved.id] = saved
      storage.setItem(LIBRARY_KEY, JSON.stringify(lib))
      return saved as never
    },
    async deleteLibrary(kind, id) {
      if (kind === 'template' && isBuiltInTemplate(id)) throw new Error('Built-in templates cannot be deleted.')
      const lib = readLib()
      delete lib[kind][id]
      storage.setItem(LIBRARY_KEY, JSON.stringify(lib))
    },
    async listPerformances() {
      return readHistory().sort((a, b) => b.startedAt.localeCompare(a.startedAt))
    },
    async addPerformance(record) {
      storage.setItem(HISTORY_KEY, JSON.stringify([sanitizePerformance(record), ...readHistory()].slice(0, 500)))
    },
    async clearPerformances() {
      storage.removeItem(HISTORY_KEY)
    },
    async saveTextFile({ defaultName, extension, content }) {
      // The browser preview downloads the file.
      const url = URL.createObjectURL(new Blob([content], { type: 'application/json' }))
      const a = document.createElement('a')
      a.href = url
      a.download = `${defaultName.replace(/[\\/:*?"<>|]/g, '-')}.${extension}`
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
      return { saved: true as const, path: a.download }
    },
    async openTextFile({ extension }) {
      return new Promise((resolve) => {
        const input = document.createElement('input')
        input.type = 'file'
        input.accept = `.${extension},application/json`
        input.onchange = () => {
          const file = input.files?.[0]
          if (!file) return resolve(null)
          void file.text().then((text) => resolve({ name: file.name, text }))
        }
        input.click()
      })
    },
    async listKits() {
      return [builtInKit(), ...(await kits.all()).sort((a, b) => a.name.localeCompare(b.name))]
    },
    async saveKit(kit) {
      const id = !kit.id || isBuiltIn(kit) ? crypto.randomUUID() : kit.id
      const saved = { ...sanitizeKit({ ...kit, id }), updatedAt: new Date().toISOString() }
      await kits.set(id, saved)
      return saved
    },
    async deleteKit(id) {
      await kits.delete(id)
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
    // Only the desktop app can serve phones (a browser cannot open a network port).
    async getRemoteStatus() {
      return UNSUPPORTED_REMOTE
    },
    async openRemotePairing() {
      throw new Error('The phone remote works in the Levora desktop app.')
    },
    async closeRemotePairing() {},
    async setRemoteRole() {},
    async forgetRemoteDevice() {},
    async sendTeamMessage() {},
    publishRemoteState() {},
    onRemoteStatus() {
      return () => {}
    },
    publishPlay() {},
    onRemotePlay() {
      return () => {}
    },
    onRemoteCommand() {
      return () => {}
    },
    onFullScreenChange(listener) {
      const handler = (): void => listener(!!document.fullscreenElement)
      document.addEventListener('fullscreenchange', handler)
      return () => document.removeEventListener('fullscreenchange', handler)
    },
    async getMoment() {
      try {
        return sanitizeMoment(JSON.parse(storage.getItem(MOMENT_KEY) ?? 'null'))
      } catch {
        return null
      }
    },
    async saveMoment(moment) {
      if (moment) storage.setItem(MOMENT_KEY, JSON.stringify(moment))
      else storage.removeItem(MOMENT_KEY)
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
    // The browser preview keeps no library on disk, so there is nothing to back up.
    async getBackupStatus() {
      return { supported: false, folder: '', entries: [], lastError: null }
    },
    async backupNow() {
      throw new Error(DESKTOP_ONLY)
    },
    async backupToFolder() {
      throw new Error(DESKTOP_ONLY)
    },
    async checkBackupFile() {
      throw new Error(DESKTOP_ONLY)
    },
    async checkFolderBackup() {
      throw new Error(DESKTOP_ONLY)
    },
    async restoreBackup() {
      throw new Error(DESKTOP_ONLY)
    },
    async openBackupsFolder() {},
    // Only the installed desktop app updates itself.
    async getUpdateStatus() {
      return initialUpdateStatus('browser-preview', false)
    },
    async checkForUpdates() {
      return initialUpdateStatus('browser-preview', false)
    },
    async installUpdate() {
      throw new Error('Only the installed Levora app updates itself.')
    },
    onUpdateStatus() {
      return () => {}
    },
    async saveSupportReport() {
      const s = read()
      const info = await this.getInfo()
      const text = buildSupportReport({
        generatedAt: new Date(),
        app: { ...info, schemaVersion: 0 },
        counts: null,
        settings: supportSettings(s),
        backups: { auto: s.backup.auto, keep: s.backup.keep, newest: null, count: 0, lastError: null },
        recoveredFromBackup: false,
        errors: [],
        homeDir: ''
      })
      return this.saveTextFile({ defaultName: 'levora-support-report', extension: 'txt', filterName: 'Text', content: text })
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
