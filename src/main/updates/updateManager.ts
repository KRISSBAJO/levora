import {
  isOfflineError,
  initialUpdateStatus,
  plainNotes,
  type UpdateSettings,
  type UpdateStatus
} from '@shared/updates'

/** The part of electron-updater's autoUpdater that Levora uses (a fake in tests). */
export interface Updater {
  autoDownload: boolean
  autoInstallOnAppQuit: boolean
  allowPrerelease: boolean
  allowDowngrade: boolean
  checkForUpdates(): Promise<unknown>
  downloadUpdate(): Promise<unknown>
  quitAndInstall(isSilent?: boolean, isForceRunAfter?: boolean): void
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- electron-updater types each event differently
  on(event: string, listener: (...args: any[]) => void): unknown
}

export interface UpdateManagerOptions {
  updater: Updater
  current: string
  /** False for development builds, which cannot update themselves. */
  supported: boolean
  settings: () => UpdateSettings
  performing: () => boolean
  onStatus: (status: UpdateStatus) => void
  onError?: (message: string) => void
  now?: () => Date
}

/**
 * Drives electron-updater with Levora's rules: download only when nothing is
 * playing, install only when Levora closes or the operator restarts it, and
 * treat being offline as normal.
 */
export class UpdateManager {
  private state: UpdateStatus
  private readonly now: () => Date
  private downloadWanted = false
  private reportedOffline = false

  constructor(private readonly o: UpdateManagerOptions) {
    this.now = o.now ?? (() => new Date())
    this.state = initialUpdateStatus(o.current, o.supported)
    const u = o.updater
    u.autoDownload = false
    u.autoInstallOnAppQuit = true
    u.allowDowngrade = false
    u.on('checking-for-update', () => this.set({ phase: 'checking', error: null }))
    u.on('update-not-available', () => this.set({ phase: 'up-to-date', checkedAt: this.now().toISOString() }))
    u.on('update-available', (info: { version?: string; releaseNotes?: unknown }) => {
      this.set({
        phase: 'available',
        version: String(info?.version ?? ''),
        notes: plainNotes(info?.releaseNotes),
        checkedAt: this.now().toISOString()
      })
      this.downloadWanted = true
      void this.downloadIfQuiet()
    })
    u.on('download-progress', (p: { percent?: number }) =>
      this.set({ phase: 'downloading', percent: Math.max(0, Math.min(100, Math.round(p?.percent ?? 0))) })
    )
    u.on('update-downloaded', (info: { version?: string; releaseNotes?: unknown }) =>
      this.set({
        phase: 'ready',
        percent: 100,
        version: String(info?.version ?? this.state.version ?? ''),
        notes: plainNotes(info?.releaseNotes) ?? this.state.notes,
        waitingForPerformance: false
      })
    )
    u.on('error', (err: Error) => this.failed(err))
  }

  get status(): UpdateStatus {
    return this.state
  }

  private set(patch: Partial<UpdateStatus>): void {
    this.state = { ...this.state, ...patch }
    this.o.onStatus(this.state)
  }

  private failed(err: unknown): void {
    const message = err instanceof Error ? err.message : String(err)
    const offline = isOfflineError(message)
    // A download that was cut off is tried again at the next check.
    const back = this.state.phase === 'downloading' ? 'available' : 'error'
    this.set({
      phase: back === 'available' && this.state.version ? 'available' : 'error',
      percent: null,
      error: offline ? 'Could not reach the update server. Levora works offline; it will try again later.' : message
    })
    if (!offline || !this.reportedOffline) this.o.onError?.(`Update: ${message}`)
    if (offline) this.reportedOffline = true
  }

  /**
   * Looks for a new version. Background checks run only with automatic
   * updates on; a check the operator asks for always runs.
   */
  async check(byOperator = false): Promise<UpdateStatus> {
    if (!this.o.supported) return this.state
    if (!byOperator && !this.o.settings().auto) return this.state
    if (this.state.phase === 'checking' || this.state.phase === 'downloading' || this.state.phase === 'ready') return this.state
    this.o.updater.allowPrerelease = this.o.settings().channel === 'beta'
    try {
      await this.o.updater.checkForUpdates()
    } catch (err) {
      this.failed(err)
    }
    return this.state
  }

  /** Called when a performance starts or stops: a waiting download goes ahead once it stops. */
  performanceChanged(on: boolean): void {
    if (!on) void this.downloadIfQuiet()
  }

  private async downloadIfQuiet(): Promise<void> {
    if (!this.downloadWanted || this.state.phase !== 'available') return
    if (this.o.performing()) {
      if (!this.state.waitingForPerformance) this.set({ waitingForPerformance: true })
      return
    }
    this.downloadWanted = false
    this.set({ phase: 'downloading', percent: 0, waitingForPerformance: false, error: null })
    try {
      await this.o.updater.downloadUpdate()
    } catch (err) {
      this.downloadWanted = true
      this.failed(err)
    }
  }

  /** Restarts into the downloaded version. Refused while a performance is running. */
  install(): void {
    if (this.state.phase !== 'ready') throw new Error('No update is ready to install.')
    if (this.o.performing()) throw new Error('Stop the performance before restarting to update.')
    this.o.updater.quitAndInstall(false, true)
  }
}
