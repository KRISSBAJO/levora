import { EventEmitter } from 'node:events'
import { describe, expect, it } from 'vitest'
import { UpdateManager, type Updater } from '../../src/main/updates/updateManager'
import { DEFAULT_UPDATES, isOfflineError, plainNotes, sanitizeUpdates, type UpdateSettings, type UpdateStatus } from '@shared/updates'
import { sanitizeSettings } from '@shared/settings'

/** A pretend update server: says what is available and "downloads" it. */
class FakeUpdater extends EventEmitter implements Updater {
  autoDownload = true
  autoInstallOnAppQuit = false
  allowPrerelease = false
  allowDowngrade = true
  latest: string | null = '1.1.0'
  offline = false
  downloads = 0
  installed = false
  async checkForUpdates() {
    this.emit('checking-for-update')
    if (this.offline) throw new Error('net::ERR_INTERNET_DISCONNECTED')
    if (this.latest) this.emit('update-available', { version: this.latest, releaseNotes: '<p>Better <b>fills</b> &amp; pads</p>' })
    else this.emit('update-not-available', {})
  }
  async downloadUpdate() {
    this.downloads++
    this.emit('download-progress', { percent: 42.4 })
    this.emit('update-downloaded', { version: this.latest })
  }
  quitAndInstall() {
    this.installed = true
  }
}

function setup(opts: { settings?: Partial<UpdateSettings>; supported?: boolean } = {}) {
  const updater = new FakeUpdater()
  const seen: UpdateStatus[] = []
  const errors: string[] = []
  let playing = false
  const settings = { ...DEFAULT_UPDATES, ...opts.settings }
  const manager = new UpdateManager({
    updater,
    current: '1.0.0',
    supported: opts.supported ?? true,
    settings: () => settings,
    performing: () => playing,
    onStatus: (s) => seen.push(s),
    onError: (m) => errors.push(m)
  })
  return { updater, manager, seen, errors, settings, setPlaying: (on: boolean) => ((playing = on), manager.performanceChanged(on)) }
}

describe('Updates', () => {
  it('controls downloading itself and installs when Levora closes', () => {
    const { updater } = setup()
    expect(updater.autoDownload).toBe(false)
    expect(updater.autoInstallOnAppQuit).toBe(true)
    expect(updater.allowDowngrade).toBe(false)
  })

  it('finds, downloads and readies a new version when nothing is playing', async () => {
    const { manager, updater, seen } = setup()
    await manager.check()
    expect(updater.downloads).toBe(1)
    expect(seen.map((s) => s.phase)).toEqual(['checking', 'available', 'downloading', 'downloading', 'ready'])
    expect(seen.find((s) => s.phase === 'downloading' && s.percent === 42)).toBeTruthy()
    expect(manager.status).toMatchObject({ phase: 'ready', version: '1.1.0', notes: 'Better fills & pads' })
    manager.install()
    expect(updater.installed).toBe(true)
  })

  it('waits for the performance to end before downloading, and never restarts during one', async () => {
    const { manager, updater, setPlaying } = setup()
    setPlaying(true)
    await manager.check()
    expect(updater.downloads).toBe(0)
    expect(manager.status).toMatchObject({ phase: 'available', waitingForPerformance: true })
    setPlaying(false)
    await Promise.resolve()
    expect(updater.downloads).toBe(1)
    expect(manager.status.phase).toBe('ready')
    setPlaying(true)
    expect(() => manager.install()).toThrow('Stop the performance')
    expect(updater.installed).toBe(false)
  })

  it('treats being offline as normal and reports it once', async () => {
    const { manager, updater, errors } = setup()
    updater.offline = true
    await manager.check()
    await manager.check()
    expect(manager.status.phase).toBe('error')
    expect(manager.status.error).toMatch(/works offline/)
    expect(errors).toHaveLength(1)
    updater.offline = false
    updater.latest = null
    await manager.check()
    expect(manager.status).toMatchObject({ phase: 'up-to-date', error: null })
  })

  it('checks in the background only when automatic updates are on', async () => {
    const off = setup({ settings: { auto: false } })
    await off.manager.check()
    expect(off.seen).toHaveLength(0)
    await off.manager.check(true)
    expect(off.manager.status.phase).toBe('ready')
  })

  it('uses the beta channel when chosen, and does nothing in a development build', async () => {
    const beta = setup({ settings: { channel: 'beta' } })
    await beta.manager.check()
    expect(beta.updater.allowPrerelease).toBe(true)
    const dev = setup({ supported: false })
    await dev.manager.check(true)
    expect(dev.manager.status.phase).toBe('unsupported')
    expect(dev.updater.downloads).toBe(0)
  })

  it('keeps update settings and notes safe', () => {
    expect(sanitizeSettings({}).updates).toEqual({ auto: true, channel: 'stable' })
    expect(sanitizeUpdates({ auto: false, channel: 'nightly' })).toEqual({ auto: false, channel: 'stable' })
    expect(isOfflineError('getaddrinfo ENOTFOUND github.com')).toBe(true)
    expect(isOfflineError('sha512 checksum mismatch')).toBe(false)
    expect(plainNotes([{ version: '1.1.0', note: '<ul><li>One</li><li>Two</li></ul>' }])).toBe('One\nTwo')
    expect(plainNotes(null)).toBeNull()
  })
})
