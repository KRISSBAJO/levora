import type { Moment } from './moment'
import { DEFAULT_UPDATES, type UpdateSettings, type UpdateStatus } from './updates'
import { DEFAULT_BACKUP, type BackupEntry, type BackupStatus, type BackupSettings, type BackupSummary } from './backup'
import { DEFAULT_AI, type AiSettings } from './ai/settings'
import { DEFAULT_BAND, type BandSettings } from './band/settings'
import { DEFAULT_REMOTE, type PlayMessage, type PlayState, type RemoteRole, type RemoteSettings, type RemoteState, type RemoteStatus } from './remote'
import type { HardwareAction } from './hardware'
import { DEFAULT_ROUTING, defaultMixer, type MixerPreset, type MixerSettings, type RoutingSettings } from './mixer'
import { DEFAULT_HARDWARE, type HardwareSettings } from './hardware'
/**
 * Types shared by the main process, the preload bridge and the renderer.
 * Nothing in this file may import Electron or Node APIs.
 */

export type ThemePreference = 'dark' | 'light' | 'system'

export interface AppSettings {
  theme: ThemePreference
  /** Show the full-width navigation labels (false = icon rail). */
  sidebarExpanded: boolean
  /** Ask before quitting while a performance is running (used from Phase 5). */
  confirmQuitDuringPerformance: boolean
  /** Default tempo for new sessions, in BPM. */
  defaultTempo: number
  /** Default time signature for new sessions. */
  defaultTimeSignature: TimeSignature
  /** Audio output device id; '' means the system default. */
  outputDeviceId: string
  /** Trade latency for stability: 'interactive' is lowest latency. */
  latencyMode: LatencyMode
  /** 0–1. */
  masterVolume: number
  /** 0–1. Count-in and metronome. */
  clickVolume: number
  /** Play the metronome click during the performance, not just the count-in. */
  metronome: boolean
  /** The drum kit the band plays; '' means the built-in kit. */
  activeKitId: string
  /** The groove the stage plays for each time signature and feel; '' means the built-in one. */
  grooveSlots: GrooveSlots
  /** Start songs with the groove's intro (if it has one). */
  playIntro: boolean
  /** The service loaded on the Live Stage and the slot it is on; '' = none (free play). Survives a restart. */
  stageSetlistId: string
  stageSetlistIndex: number
  /** Channel strips, effects and master limiter. The master fader is masterVolume; the click fader is clickVolume. */
  mixer: MixerSettings
  /** Which outputs the house and the musicians' click go to. */
  routing: RoutingSettings
  /** Mixes saved by the user (built-in presets are not stored). */
  mixerPresets: MixerPreset[]
  /** MIDI pads, keyboards, foot pedals and key mappings. */
  hardware: HardwareSettings
  /** Phones on the local network as remote controls. */
  remote: RemoteSettings
  /** The AI drummer (Phase 10). */
  ai: AiSettings
  /** Automatic library backups (Phase 12A). */
  backup: BackupSettings
  /** Automatic app updates (Phase 12B). */
  updates: UpdateSettings
  /** The virtual band (Phase 11). */
  band: BandSettings
}

export type GrooveSlots = Record<TimeSignature, { worship: string; praise: string }>

export type TimeSignature = '4/4' | '3/4' | '6/8' | '12/8' | '2/4'
export type LatencyMode = 'interactive' | 'balanced' | 'playback'

export const TIME_SIGNATURES: readonly TimeSignature[] = ['4/4', '3/4', '6/8', '12/8', '2/4']
export const LATENCY_MODES: readonly LatencyMode[] = ['interactive', 'balanced', 'playback']

export const MIN_TEMPO = 30
export const MAX_TEMPO = 260

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'dark',
  sidebarExpanded: true,
  confirmQuitDuringPerformance: true,
  defaultTempo: 72,
  defaultTimeSignature: '4/4',
  outputDeviceId: '',
  latencyMode: 'interactive',
  masterVolume: 0.8,
  clickVolume: 0.7,
  metronome: false,
  activeKitId: '',
  grooveSlots: {
    '4/4': { worship: '', praise: '' },
    '3/4': { worship: '', praise: '' },
    '6/8': { worship: '', praise: '' },
    '12/8': { worship: '', praise: '' },
    '2/4': { worship: '', praise: '' }
  },
  playIntro: true,
  stageSetlistId: '',
  stageSetlistIndex: 0,
  mixer: defaultMixer(),
  routing: DEFAULT_ROUTING,
  mixerPresets: [],
  hardware: DEFAULT_HARDWARE,
  remote: DEFAULT_REMOTE,
  ai: DEFAULT_AI,
  band: DEFAULT_BAND,
  backup: DEFAULT_BACKUP,
  updates: DEFAULT_UPDATES
}

export interface AppInfo {
  name: string
  version: string
  platform: NodeJS.Platform | string
  electron: string
  chrome: string
  node: string
  dataPath: string
  databasePath: string
  schemaVersion: number
  /** True when the database was recovered from a backup at startup. */
  recoveredFromBackup: boolean
}

export interface ErrorReport {
  message: string
  stack?: string
  source: 'renderer' | 'main'
  context?: string
}

import type { Kit, SampleInfo } from './kit'
import type { Groove } from './groove'
import type { PackRecord } from './packs/pack'
import type { LibraryItem, LibraryKind, PerformanceRecord } from './setlist'

export type ExportResult = { saved: true; path: string } | { saved: false }

/** The API exposed on window.levora by the preload script. */
export interface LevoraBridge {
  account?(data:Record<string,string>):Promise<Record<string,string>>
  ace?(action:string,value?:unknown):Promise<string|Uint8Array>
  analysisAsset?(name: string): Promise<Uint8Array>
  listSamples(): Promise<SampleInfo[]>
  /** Stores a WAV file in the library. Rejects with a readable message for bad files. */
  importSample(name: string, data: ArrayBuffer): Promise<SampleInfo>
  readSample(id: string): Promise<ArrayBuffer>
  /** Refuses while a kit still uses the sample. */
  deleteSample(id: string): Promise<void>
  listKits(): Promise<Kit[]>
  saveKit(kit: Kit): Promise<Kit>
  deleteKit(id: string): Promise<void>
  /** Opens a save dialog and writes a .levorakit file. */
  exportKit(id: string): Promise<ExportResult>
  /** Opens a file dialog and imports a .levorakit file; null if cancelled. */
  importKit(): Promise<Kit | null>
  /** Built-in grooves first, then saved ones. */
  listGrooves(): Promise<Groove[]>
  /** Saves a groove; one without an id, or a built-in one, is saved as a new groove. */
  saveGroove(groove: Groove): Promise<Groove>
  deleteGroove(id: string): Promise<void>
  /** Packs added to or made on this computer, newest first. */
  listPacks(): Promise<PackRecord[]>
  savePack(record: PackRecord): Promise<PackRecord>
  deletePack(id: string): Promise<void>
  /** Songs, setlists and templates (built-in templates first). */
  listLibrary<K extends LibraryKind>(kind: K): Promise<LibraryItem<K>[]>
  /** Saves one; a template with a built-in id is saved as a new one. */
  saveLibrary<K extends LibraryKind>(kind: K, item: LibraryItem<K>): Promise<LibraryItem<K>>
  deleteLibrary(kind: LibraryKind, id: string): Promise<void>
  /** Performances on the Live Stage, newest first. */
  listPerformances(): Promise<PerformanceRecord[]>
  addPerformance(record: PerformanceRecord): Promise<void>
  clearPerformances(): Promise<void>
  /** Opens a save dialog and writes a text file. */
  saveTextFile(opts: { defaultName: string; extension: string; filterName: string; content: string }): Promise<ExportResult>
  /** Opens a file dialog and reads a text file; null if cancelled. */
  openTextFile(opts: { extension: string; filterName: string }): Promise<{ name: string; text: string } | null>
  /** Full screen for stage mode. */
  transcribe?(audio:Float32Array):Promise<{seconds:number;text:string}[]>
  assembly?(audio:Uint8Array,key:string,provider:'AssemblyAI'|'Deepgram'):Promise<{seconds:number;text:string}[]>
  displayList?():Promise<{id:number;name:string;operator:boolean}[]>
  songDisplay?(token:string,target?:number):Promise<boolean>
  setFullScreen(on: boolean): Promise<void>
  /** Called when full screen changes, including from the OS (F11, window controls). */
  onFullScreenChange(listener: (on: boolean) => void): () => void
  /**
   * Tells the app a performance is running: the display is kept awake and,
   * if the setting is on, quitting asks first.
   */
  setPerforming(on: boolean): Promise<void>
  /** The band's place when Levora last died mid-song, if it did. */
  getMoment(): Promise<Moment | null>
  /** Keeps the band's place on disk; null once the music has stopped. */
  saveMoment(moment: Moment | null): Promise<void>
  /* Phone remote (desktop app only; the browser preview reports supported: false). */
  getRemoteStatus(): Promise<RemoteStatus>
  openRemotePairing(): Promise<RemoteStatus>
  closeRemotePairing(): Promise<void>
  setRemoteRole(id: string, role: RemoteRole): Promise<void>
  forgetRemoteDevice(id: string): Promise<void>
  /** The stage as phones should see it. Sent often; cheap. */
  /** Puts a few words on every screen; '' takes them away. */
  sendTeamMessage(text: string): Promise<void>
  publishRemoteState(state: RemoteState): void
  onRemoteStatus(listener: (status: RemoteStatus) => void): () => void
  /** What phones that play should show. */
  publishPlay(state: PlayState): void
  /** Touches from a phone playing the drums or keys. */
  onRemotePlay(listener: (message: PlayMessage) => void): () => void
  onRemoteCommand(listener: (cmd: { action: HardwareAction; device: string }) => void): () => void
  getInfo(): Promise<AppInfo>
  getSettings(): Promise<AppSettings>
  updateSettings(patch: Partial<AppSettings>): Promise<AppSettings>
  resetSettings(): Promise<AppSettings>
  reportError(report: ErrorReport): Promise<void>
  openDataFolder(): Promise<void>
  onSystemThemeChange(listener: (isDark: boolean) => void): () => void
  getSystemIsDark(): Promise<boolean>
  /* Backup and recovery (Phase 12A). */
  getBackupStatus(): Promise<BackupStatus>
  /** Saves a backup of the whole library where the operator chooses. */
  backupNow(): Promise<ExportResult>
  /** Makes an automatic-style backup in the backups folder now. */
  backupToFolder(): Promise<BackupEntry>
  /** Opens a backup file and checks it completely; null if cancelled. Nothing is changed. */
  checkBackupFile(): Promise<{ token: string; summary: BackupSummary } | null>
  /** Checks one of the backups in the backups folder. */
  checkFolderBackup(name: string): Promise<{ token: string; summary: BackupSummary }>
  /** Replaces the library with a checked backup (after a safety backup) and restarts Levora. */
  restoreBackup(token: string): Promise<void>
  openBackupsFolder(): Promise<void>
  /** A backup is being made: answers with what the window keeps for itself (see shared/desk). Desktop only. */
  onDeskWanted?(gather: () => Promise<string>): void
  /** After a restore, what the window has to put back; null when there is nothing waiting. */
  takeRestoredDesk?(): Promise<string | null>
  /** It is back, or could not be put back because of a problem. */
  restoredDeskDone?(problem: string): Promise<void>
  /** Saves a plain-text report for support: setup and recent errors, not the library. */
  saveSupportReport(): Promise<ExportResult>
  /* Updates (Phase 12B). */
  getUpdateStatus(): Promise<UpdateStatus>
  /** Looks for a new version now (and downloads it if nothing is playing). */
  checkForUpdates(): Promise<UpdateStatus>
  /** Restarts into a downloaded update; refused during a performance. */
  installUpdate(): Promise<void>
  onUpdateStatus(listener: (status: UpdateStatus) => void): () => void
}

/** IPC channel names, kept in one place so main and preload cannot drift. */
export const IPC = {
  account:'levora:account',
  ace:'levora:ace',
  analysisAsset: 'levora:analysis-asset',
  getInfo: 'levora:get-info',
  getSettings: 'levora:get-settings',
  updateSettings: 'levora:update-settings',
  resetSettings: 'levora:reset-settings',
  reportError: 'levora:report-error',
  openDataFolder: 'levora:open-data-folder',
  systemTheme: 'levora:system-theme',
  getSystemIsDark: 'levora:get-system-is-dark',
  listSamples: 'levora:samples:list',
  importSample: 'levora:samples:import',
  readSample: 'levora:samples:read',
  deleteSample: 'levora:samples:delete',
  listKits: 'levora:kits:list',
  saveKit: 'levora:kits:save',
  deleteKit: 'levora:kits:delete',
  exportKit: 'levora:kits:export',
  importKit: 'levora:kits:import',
  listGrooves: 'levora:grooves:list',
  saveGroove: 'levora:grooves:save',
  deleteGroove: 'levora:grooves:delete',
  listPacks: 'levora:packs:list',
  savePack: 'levora:packs:save',
  deletePack: 'levora:packs:delete',
  listLibrary: 'levora:library:list',
  saveLibrary: 'levora:library:save',
  deleteLibrary: 'levora:library:delete',
  listPerformances: 'levora:history:list',
  addPerformance: 'levora:history:add',
  clearPerformances: 'levora:history:clear',
  saveTextFile: 'levora:file:save-text',
  openTextFile: 'levora:file:open-text',
  transcribe:'levora:transcribe',
  assembly:'levora:assembly',
  displayList:'levora:display-list',
  songDisplay: 'levora:song-display',
  setFullScreen: 'levora:window:set-full-screen',
  fullScreenChanged: 'levora:window:full-screen-changed',
  setPerforming: 'levora:performance:set-performing',
  getMoment: 'levora:performance:get-moment',
  saveMoment: 'levora:performance:save-moment',
  remoteStatus: 'levora:remote:status',
  remoteOpenPairing: 'levora:remote:open-pairing',
  remoteClosePairing: 'levora:remote:close-pairing',
  remoteSetRole: 'levora:remote:set-role',
  remoteForget: 'levora:remote:forget',
  remoteMessage: 'levora:remote:message',
  remotePublish: 'levora:remote:publish',
  remoteStatusChanged: 'levora:remote:status-changed',
  remoteCommand: 'levora:remote:command',
  remotePlay: 'levora:remote:play',
  remotePublishPlay: 'levora:remote:publish-play',
  backupStatus: 'levora:backup:status',
  backupNow: 'levora:backup:now',
  backupToFolder: 'levora:backup:to-folder',
  backupCheckFile: 'levora:backup:check-file',
  backupCheckFolder: 'levora:backup:check-folder',
  backupRestore: 'levora:backup:restore',
  backupOpenFolder: 'levora:backup:open-folder',
  deskWanted: 'levora:backup:desk-wanted',
  deskGiven: 'levora:backup:desk-given',
  deskTake: 'levora:backup:desk-take',
  deskDone: 'levora:backup:desk-done',
  supportReport: 'levora:support:report',
  updateStatus: 'levora:update:status',
  updateCheck: 'levora:update:check',
  updateInstall: 'levora:update:install',
  updateStatusChanged: 'levora:update:status-changed'
} as const
