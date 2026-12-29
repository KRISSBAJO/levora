import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { App } from '../../src/renderer/src/App'
import { bridge, createBrowserBridge } from '../../src/renderer/src/bridge'
import { SettingsProvider } from '../../src/renderer/src/settings/SettingsContext'
import { PerformanceProvider } from '../../src/renderer/src/audio/PerformanceContext'
import type { BackupSummary } from '@shared/backup'

beforeEach(() => {
  window.localStorage.clear()
  window.sessionStorage.clear()
  window.location.hash = '#/settings'
})
afterEach(() => vi.restoreAllMocks())

const open = async (name: RegExp) => userEvent.click(await screen.findByRole('tab', { name }))

function renderApp() {
  render(
    <SettingsProvider bridge={createBrowserBridge(window.localStorage)}>
      <PerformanceProvider>
        <App />
      </PerformanceProvider>
    </SettingsProvider>
  )
}

const summary: BackupSummary = {
  createdAt: '2026-12-20T09:00:00.000Z',
  appVersion: '0.1.0',
  schemaVersion: 5,
  reason: 'automatic',
  bytes: 3 * 1024 * 1024,
  counts: { kits: 1, samples: 12, grooves: 3, songs: 8, setlists: 2, performances: 1 },
  desk: { parts: 3, sounds: 2, scenes: 5 }
}

describe('Backup and recovery', () => {
  it('says backups belong to the desktop app in the browser preview', async () => {
    renderApp()
    await open(/^Backup/)
    expect(await screen.findByText(/Backups are made by the Levora desktop app/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Save a backup…' })).toBeNull()
    await open(/^Updates/)
    expect(screen.getByRole('button', { name: 'Save a support report…' })).toBeEnabled()
  })

  it('checks a backup, shows what it holds and restores only when confirmed', async () => {
    vi.spyOn(bridge, 'getBackupStatus').mockResolvedValue({
      supported: true,
      folder: 'backups',
      lastError: null,
      entries: [{ name: 'levora-2026-12-20-090000-automatic.levorabackup', createdAt: summary.createdAt, bytes: summary.bytes, reason: 'automatic' }]
    })
    const check = vi.spyOn(bridge, 'checkFolderBackup').mockResolvedValue({ token: 't1', summary })
    const restore = vi.spyOn(bridge, 'restoreBackup').mockResolvedValue()
    renderApp()

    const user = userEvent.setup()
    await open(/^Backup/)
    const list = await screen.findByRole('list', { name: 'Backups in the folder' })
    expect(list).toHaveTextContent('Automatic · 3.0 MB')
    await user.click(within(list).getByRole('button', { name: /^Restore the backup from/ }))
    expect(check).toHaveBeenCalledWith('levora-2026-12-20-090000-automatic.levorabackup')

    const dialog = await screen.findByRole('alertdialog', { name: 'Restore this backup?' })
    expect(within(within(dialog).getByRole('list', { name: 'Backup contents' })).getAllByRole('listitem').map((l) => l.textContent)).toEqual(
      ['8 songs', '2 services', '1 kit', '12 drum sounds', '3 grooves', '5 saved keys sounds', '3 recorded parts', '2 recorded sounds'])
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(restore).not.toHaveBeenCalled()

    await user.click(within(list).getByRole('button', { name: /^Restore the backup from/ }))
    await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Restore and restart' }))
    expect(restore).toHaveBeenCalledWith('t1')
  })

  it('turns automatic backups off and reports a failed one', async () => {
    vi.spyOn(bridge, 'getBackupStatus').mockResolvedValue({ supported: true, folder: 'backups', lastError: 'Disk full', entries: [] })
    vi.spyOn(bridge, 'checkBackupFile').mockRejectedValue(new Error('The library in this backup is damaged.'))
    renderApp()
    const user = userEvent.setup()
    expect(await screen.findByRole('tab', { name: /^Backup Needs a look/ })).toBeInTheDocument()
    await open(/^Backup/)
    expect(await screen.findByText(/The last automatic backup failed: Disk full/)).toBeInTheDocument()
    await user.click(screen.getByRole('switch', { name: 'Automatic backups' }))
    await user.click(screen.getByRole('radio', { name: '20' }))
    await waitFor(() => expect(JSON.parse(window.localStorage.getItem('levora.settings')!).backup).toEqual({ auto: false, keep: 20 }))
    await user.click(screen.getByRole('button', { name: 'Restore from a file…' }))
    expect(await screen.findByText('The library in this backup is damaged.')).toBeInTheDocument()
  })

  it('says what stays when an older backup has no parts or sounds in it', async () => {
    vi.spyOn(bridge, 'getBackupStatus').mockResolvedValue({ supported: true, folder: 'backups', lastError: null, entries: [] })
    vi.spyOn(bridge, 'checkBackupFile').mockResolvedValue({ token: 't2', summary: { ...summary, desk: null } })
    renderApp()
    await open(/^Backup/)
    await userEvent.click(await screen.findByRole('button', { name: 'Restore from a file…' }))
    const dialog = await screen.findByRole('alertdialog')
    expect(dialog).toHaveTextContent('so the ones here stay')
    expect(within(dialog).queryByText(/recorded part$/)).toBeNull()
  })
})

describe('Updates', () => {
  it('shows a ready update, its notes, and restarts on request', async () => {
    const ready = { phase: 'ready' as const, current: '1.0.0', version: '1.1.0', notes: 'Better fills', percent: 100, error: null, waitingForPerformance: false, checkedAt: null }
    vi.spyOn(bridge, 'getUpdateStatus').mockResolvedValue(ready)
    const install = vi.spyOn(bridge, 'installUpdate').mockResolvedValue()
    renderApp()
    const user = userEvent.setup()
    await open(/^Updates & help Ready to install/)
    expect(await screen.findByText(/Version 1.1.0 is ready/)).toBeInTheDocument()
    expect(screen.getByText('Better fills')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Restart and update' }))
    expect(install).toHaveBeenCalled()
  })

  it('says a development build does not update itself, and keeps the settings', async () => {
    renderApp()
    const user = userEvent.setup()
    await open(/^Updates/)
    expect(await screen.findByText(/This build does not update itself/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Check now' })).toBeDisabled()
    await user.click(screen.getByRole('radio', { name: 'Beta' }))
    await user.click(screen.getByRole('switch', { name: 'Update automatically' }))
    await waitFor(() => expect(JSON.parse(window.localStorage.getItem('levora.settings')!).updates).toEqual({ auto: false, channel: 'beta' }))
  })
})
