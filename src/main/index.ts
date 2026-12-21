import { app, BrowserWindow, dialog, ipcMain, nativeTheme, shell } from 'electron'
import { join } from 'node:path'
import { IPC, type AppInfo, type AppSettings, type ErrorReport } from '@shared/types'
import { sanitizeSettings } from '@shared/settings'
import { LevoraDatabase } from './db/database'
import { ErrorLogRepository, SettingsRepository } from './db/repositories'

let mainWindow: BrowserWindow | null = null
let database: LevoraDatabase | null = null
let settingsRepo: SettingsRepository | null = null
let errorRepo: ErrorLogRepository | null = null
let recoveredFromBackup = false

const databasePath = (): string => join(app.getPath('userData'), 'levora.db')

// Levora is an instrument: audio must start on the first command, keyboard
// shortcuts and MIDI pedals included, not only after a mouse click.
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required')

function logError(report: ErrorReport): void {
  console.error(`[levora:${report.source}]`, report.message, report.stack ?? '')
  try {
    errorRepo?.add(report)
  } catch {
    /* never let error logging itself crash the app */
  }
}

// Main-process failures are logged, not fatal: a performance must not stop
// because of an unrelated background error.
process.on('uncaughtException', (err) => logError({ source: 'main', message: err.message, stack: err.stack }))
process.on('unhandledRejection', (reason) => {
  const err = reason instanceof Error ? reason : new Error(String(reason))
  logError({ source: 'main', message: err.message, stack: err.stack, context: 'unhandledRejection' })
})

function createWindow(settings: AppSettings): void {
  const dark = settings.theme === 'dark' || (settings.theme === 'system' && nativeTheme.shouldUseDarkColors)
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 900,
    minHeight: 620,
    show: false,
    title: 'Levora',
    backgroundColor: dark ? '#0b0d12' : '#f6f5f2',
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      // Audio must keep its timing when the window is behind other apps.
      backgroundThrottling: false
    }
  })

  mainWindow.once('ready-to-show', () => mainWindow?.show())

  // Open external links in the user's browser, never inside Levora.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) void shell.openExternal(url)
    return { action: 'deny' }
  })
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (url !== mainWindow?.webContents.getURL()) event.preventDefault()
  })

  // Recover from a crashed renderer by reloading instead of leaving a blank window.
  mainWindow.webContents.on('render-process-gone', (_e, details) => {
    logError({ source: 'main', message: `Renderer gone: ${details.reason}`, context: `exitCode=${details.exitCode}` })
    if (details.reason !== 'clean-exit' && mainWindow && !mainWindow.isDestroyed()) {
      setTimeout(() => mainWindow?.webContents.reload(), 500)
    }
  })
  mainWindow.on('unresponsive', () => logError({ source: 'main', message: 'Window became unresponsive' }))

  if (!app.isPackaged && process.env['ELECTRON_RENDERER_URL']) {
    void mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    void mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

function registerIpc(): void {
  ipcMain.handle(IPC.getInfo, (): AppInfo => ({
    name: app.getName(),
    version: app.getVersion(),
    platform: process.platform,
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    node: process.versions.node,
    dataPath: app.getPath('userData'),
    databasePath: databasePath(),
    schemaVersion: database?.schemaVersion ?? 0,
    recoveredFromBackup
  }))
  ipcMain.handle(IPC.getSettings, () => settingsRepo!.get())
  ipcMain.handle(IPC.updateSettings, (_e, patch: unknown) =>
    settingsRepo!.update(sanitizeSettings(patch, settingsRepo!.get()))
  )
  ipcMain.handle(IPC.resetSettings, () => settingsRepo!.reset())
  ipcMain.handle(IPC.reportError, (_e, report: ErrorReport) => logError({ ...report, source: 'renderer' }))
  ipcMain.handle(IPC.openDataFolder, () => shell.openPath(app.getPath('userData')))
  ipcMain.handle(IPC.getSystemIsDark, () => nativeTheme.shouldUseDarkColors)

  nativeTheme.on('updated', () => {
    mainWindow?.webContents.send(IPC.systemTheme, nativeTheme.shouldUseDarkColors)
  })
}

// One Levora per machine: a second launch focuses the existing window, so two
// instances can never fight over the audio device or the database.
if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (!mainWindow) return
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.focus()
  })

  app.whenReady().then(async () => {
    app.setAppUserModelId('app.levora.desktop')
    try {
      const opened = await LevoraDatabase.open(databasePath())
      database = opened.db
      recoveredFromBackup = opened.recoveredFromBackup
    } catch (err) {
      dialog.showErrorBox(
        'Levora could not open its library',
        `${(err as Error).message}\n\nLevora will start with a temporary library. Your saved data has not been deleted.`
      )
      database = (await LevoraDatabase.open(null)).db
    }
    settingsRepo = new SettingsRepository(database)
    errorRepo = new ErrorLogRepository(database)
    if (recoveredFromBackup) {
      logError({ source: 'main', message: 'Database restored from backup after a failed load' })
    }

    registerIpc()
    createWindow(settingsRepo.get())

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0 && settingsRepo) createWindow(settingsRepo.get())
    })
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })

  app.on('before-quit', () => {
    try {
      database?.close()
    } catch (err) {
      console.error('Failed to save database on quit', err)
    }
    database = null
  })
}
