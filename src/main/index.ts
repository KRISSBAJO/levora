import {transcribe,stopWhisper} from './transcribe'
import {parseEnv} from 'node:util'
import {assembly} from './assembly'
import {aceClient} from '../shared/aceClient'
import { app, BrowserWindow, screen, dialog, ipcMain, nativeTheme, powerSaveBlocker, shell } from 'electron'
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { constants, homedir, setPriority } from 'node:os'
import { basename, join } from 'node:path'
import { BackupService, textHash } from './backup/backupService'
import { autoUpdater } from 'electron-updater'
import { UpdateManager } from './updates/updateManager'
import { CHECK_INTERVAL_MS, FIRST_CHECK_DELAY_MS } from '@shared/updates'
import { AUTO_INTERVAL_MS, autoBackupDue, BACKUP_EXTENSION, buildSupportReport, supportSettings } from '@shared/backup'
import type { Kit } from '@shared/kit'
import { SampleStore } from './kits/sampleStore'
import { KitRepository } from './kits/kitRepository'
import { GrooveRepository } from './grooves/grooveRepository'
import { PackRepository } from './packs/packRepository'
import { LibraryRepository } from './library/libraryRepository'
import { buildKitPackage, MAX_PACKAGE_BYTES, parseKitPackage } from './kits/kitPackage'
import { IPC, type AppInfo, type AppSettings, type ErrorReport } from '@shared/types'
import type { LibraryKind } from '@shared/setlist'
import { sanitizeMoment } from '@shared/moment'
import { MomentStore } from './library/momentStore'
import { sanitizeSettings } from '@shared/settings'
import { LevoraDatabase } from './db/database'
import { ErrorLogRepository, SettingsRepository } from './db/repositories'
import { RemoteServer } from './remote/remoteServer'
import { DeviceRepository } from './remote/deviceRepository'
import type { PlayState, RemoteRole, RemoteState } from '@shared/remote'

let displayWindow: BrowserWindow | null = null
let mainWindow: BrowserWindow | null = null
let database: LevoraDatabase | null = null
let settingsRepo: SettingsRepository | null = null
let errorRepo: ErrorLogRepository | null = null
let samples: SampleStore | null = null
let kits: KitRepository | null = null
let grooves: GrooveRepository | null = null
let packs: PackRepository | null = null
let library: LibraryRepository | null = null
let moments: MomentStore | null = null
let remote: RemoteServer | null = null
let recoveredFromBackup = false
let backups: BackupService | null = null
let backupTimer: NodeJS.Timeout | null = null
let updates: UpdateManager | null = null
let updateTimer: NodeJS.Timeout | null = null
/** A performance is running (reported by the renderer). */
let performing = false
let powerBlockId: number | null = null
let quitConfirmed = false

const databasePath = (): string => join(app.getPath('userData'), 'levora.db')

// Levora is an instrument: audio must start on the first command, keyboard
// shortcuts and MIDI pedals included, not only after a mouse click.
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required')

/** The renderer says whether the band is playing: updates wait and the screen stays awake. */
function setPerforming(on: boolean): void {
  performing = on
  updates?.performanceChanged(performing)
  // A screen that sleeps or dims mid-song leaves the operator blind.
  if (performing && powerBlockId === null) powerBlockId = powerSaveBlocker.start('prevent-display-sleep')
  // Behind a busy computer the band comes first. Best effort: some systems do not allow it.
  for (const find of [() => process.pid, () => mainWindow?.webContents.getOSProcessId()]) {
    try {
      const pid = find()
      if (pid) setPriority(pid, on ? constants.priority.PRIORITY_ABOVE_NORMAL : constants.priority.PRIORITY_NORMAL)
    } catch {
      /* as it was, then */
    }
  }
  if (!performing && powerBlockId !== null) {
    powerSaveBlocker.stop(powerBlockId)
    powerBlockId = null
  }
}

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
    // The Live Stage is designed for tablets in landscape (1024 × 768) and up.
    minWidth: 1024,
    minHeight: 720,
    show: false,
    title: 'Levora',
    backgroundColor: dark ? '#0c0c0e' : '#f7f5f1',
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

  mainWindow.once('closed',()=>displayWindow?.destroy())
  mainWindow.once('ready-to-show', () => mainWindow?.show())

  // Stage mode can be left with F11 or the OS controls: keep the renderer in step.
  mainWindow.on('enter-full-screen', () => mainWindow?.webContents.send(IPC.fullScreenChanged, true))
  mainWindow.on('leave-full-screen', () => mainWindow?.webContents.send(IPC.fullScreenChanged, false))

  // Closing during a performance asks first (a stray click must not end a service).
  mainWindow.on('close', (event) => {
    if (!performing || quitConfirmed || !settingsRepo?.get().confirmQuitDuringPerformance) return
    const choice = dialog.showMessageBoxSync(mainWindow!, {
      type: 'warning',
      buttons: ['Keep playing', 'Stop and quit'],
      defaultId: 0,
      cancelId: 0,
      title: 'Levora is playing',
      message: 'A performance is playing.',
      detail: 'Quitting now stops the music for everyone. Keep playing, or stop and quit?'
    })
    if (choice === 0) event.preventDefault()
    else quitConfirmed = true
  })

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
    // Nothing is playing any more, until the window is back and someone presses Resume.
    setPerforming(false)
    if (details.reason !== 'clean-exit' && mainWindow && !mainWindow.isDestroyed()) {
      setTimeout(() => mainWindow?.webContents.reload(), 500)
    }
  })
  mainWindow.on('unresponsive', () => logError({ source: 'main', message: 'Window became unresponsive' }))

  if (!app.isPackaged && process.env['ELECTRON_RENDERER_URL']) {
    void mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    void mainWindow.loadFile(join(__dirname, '../renderer/index.html'), { hash: '/studio' })
  }
}

/**
 * Makes an automatic backup when one is due. Never while a performance is
 * running: the next check (hourly) catches up.
 */
async function maybeAutoBackup(): Promise<void> {
  const settings = settingsRepo?.get()
  if (!backups || !settings?.backup.auto || performing) return
  const newest = backups.list().find((b) => b.reason === 'automatic')
  const last = newest ? new Date(newest.createdAt) : null
  if (last && Date.now() - last.getTime() < AUTO_INTERVAL_MS) return
  try {
    const desk = await askDesk()
    if (!database || performing || !autoBackupDue(last, new Date(), backups.libraryChangedAt(), textHash(desk) !== lastDesk())) return
    backups.writeToFolder('automatic', settings.backup.keep, desk)
    backedUp(desk)
    backups.lastError = null
  } catch (err) {
    backups.lastError = (err as Error).message
    logError({ source: 'main', message: `Automatic backup failed: ${(err as Error).message}` })
  }
}

/* What the window keeps for itself goes into every backup: it is asked for it each time. */
let deskNo = 0
function askDesk(): Promise<string> {
  const window = mainWindow
  if (!window || window.isDestroyed()) return Promise.reject(new Error('Levora’s window is not open.'))
  const id = ++deskNo
  return new Promise((resolve, reject) => {
    const done = (work: () => void): void => {
      clearTimeout(timer)
      ipcMain.removeListener(IPC.deskGiven, given)
      work()
    }
    const given = (e: Electron.IpcMainEvent, forId: unknown, data: unknown, problem: unknown): void => {
      if (forId !== id || e.sender !== window.webContents) return
      done(() => (typeof data === 'string' ? resolve(data) : reject(new Error(`Your parts and sounds could not be read: ${String(problem)}`))))
    }
    const timer = setTimeout(() => done(() => reject(new Error('Your parts and sounds could not be read in time. Try again.'))), 60_000)
    ipcMain.on(IPC.deskGiven, given)
    window.webContents.send(IPC.deskWanted, id)
  })
}
/** Marks what the newest automatic backup holds, so an unchanged desk is not backed up again. */
const deskMark = (): string => join(app.getPath('userData'), 'desk.last')
const lastDesk = (): string => (existsSync(deskMark()) ? readFileSync(deskMark(), 'utf8') : '')
const backedUp = (desk: string): void => writeFileSync(deskMark(), textHash(desk))

function registerBackupIpc(): void {
  const status = () => ({ supported: true, folder: backups!.folder, entries: backups!.list(), lastError: backups!.lastError })
  ipcMain.handle(IPC.backupStatus, status)
  ipcMain.handle(IPC.backupNow, async () => {
    const stamp = new Date().toISOString().slice(0, 10)
    const result = await dialog.showSaveDialog(mainWindow!, {
      title: 'Back up the Levora library',
      defaultPath: `Levora backup ${stamp}.${BACKUP_EXTENSION}`,
      filters: [{ name: 'Levora backup', extensions: [BACKUP_EXTENSION] }]
    })
    if (result.canceled || !result.filePath) return { saved: false }
    backups!.writeTo(result.filePath, 'manual', await askDesk())
    return { saved: true, path: result.filePath }
  })
  ipcMain.handle(IPC.backupToFolder, async () => {
    const desk = await askDesk()
    const entry = backups!.writeToFolder('automatic', settingsRepo!.get().backup.keep, desk)
    backedUp(desk)
    return entry
  })
  ipcMain.handle(IPC.deskTake, (e) => (e.sender === mainWindow?.webContents ? backups!.waitingDesk() : null))
  ipcMain.handle(IPC.deskDone, (e, problem: unknown) => {
    if (e.sender !== mainWindow?.webContents) return
    backups!.clearWaitingDesk()
    if (!problem) return
    logError({ source: 'main', message: `Parts and sounds were not restored: ${String(problem)}` })
    dialog.showErrorBox('Your parts and sounds were not restored', `The rest of the backup is back: songs, setlists, kits and grooves.\n\n${String(problem)}`)
  })
  ipcMain.handle(IPC.backupCheckFile, async () => {
    const result = await dialog.showOpenDialog(mainWindow!, {
      title: 'Restore a Levora backup',
      properties: ['openFile'],
      filters: [{ name: 'Levora backup', extensions: [BACKUP_EXTENSION] }]
    })
    const path = result.filePaths[0]
    if (result.canceled || !path) return null
    return backups!.check(readFileSync(path, 'utf8'), database?.schemaVersion ?? 0)
  })
  ipcMain.handle(IPC.backupCheckFolder, (_e, name: unknown) =>
    backups!.check(backups!.readEntry(String(name)), database?.schemaVersion ?? 0)
  )
  ipcMain.handle(IPC.backupRestore, async (_e, token: unknown) => {
    if (performing) throw new Error('Stop the performance before restoring a backup.')
    const desk = await askDesk()
    const checked = backups!.take(String(token))
    // The library being replaced is kept, so a restore can always be undone.
    backups!.writeToFolder('before-restore', settingsRepo!.get().backup.keep, desk)
    if (backupTimer) clearInterval(backupTimer)
    await remote?.stop()
    database?.close()
    database = null
    backups!.install(checked)
    quitConfirmed = true
    app.relaunch()
    app.exit(0)
  })
  ipcMain.handle(IPC.backupOpenFolder, async () => {
    mkdirSync(backups!.folder, { recursive: true })
    await shell.openPath(backups!.folder)
  })
  ipcMain.handle(IPC.supportReport, async () => {
    const settings = settingsRepo!.get()
    const list = backups!.list()
    const one = (sql: string): number => Number(database?.scalar<number>(sql) ?? 0)
    const text = buildSupportReport({
      generatedAt: new Date(),
      app: {
        version: app.getVersion(),
        platform: `${process.platform} ${process.arch}`,
        electron: process.versions.electron,
        chrome: process.versions.chrome,
        node: process.versions.node,
        schemaVersion: database?.schemaVersion ?? 0
      },
      counts: {
        kits: one('SELECT count(*) FROM kits'),
        samples: one('SELECT count(*) FROM samples'),
        grooves: one('SELECT count(*) FROM grooves'),
        songs: one("SELECT count(*) FROM library WHERE kind = 'song'"),
        setlists: one("SELECT count(*) FROM library WHERE kind = 'setlist'"),
        performances: one('SELECT count(*) FROM performances')
      },
      settings: supportSettings(settings),
      backups: { auto: settings.backup.auto, keep: settings.backup.keep, newest: list[0]?.createdAt ?? null, count: list.length, lastError: backups!.lastError },
      recoveredFromBackup,
      errors: errorRepo?.recent(50) ?? [],
      homeDir: homedir()
    })
    const result = await dialog.showSaveDialog(mainWindow!, {
      title: 'Save a support report',
      defaultPath: `Levora support report ${new Date().toISOString().slice(0, 10)}.txt`,
      filters: [{ name: 'Text', extensions: ['txt'] }]
    })
    if (result.canceled || !result.filePath) return { saved: false }
    writeFileSync(result.filePath, text)
    return { saved: true, path: result.filePath }
  })
}

/** Starts, moves or stops the phone remote to match the settings. */
async function applyRemote(settings: AppSettings): Promise<void> {
  if (!remote) return
  if (settings.remote.enabled) await remote.start(settings.remote.port)
  else await remote.stop()
}

function registerIpc(): void {
  ipcMain.handle(IPC.ace,(_e,action,value)=>aceClient(action,value))
  ipcMain.handle(IPC.analysisAsset, async (_,name:string) => {
    if(!['htdemucs.onnx','ort-wasm-simd-threaded.wasm','listen-ear.onnx','listen-fit.onnx','listen-tokens.json'].includes(name)) throw Error('Unknown asset')
    return (await import('node:fs/promises')).readFile(join(__dirname,'../renderer/models',name))
  })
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
  ipcMain.handle(IPC.updateSettings, (_e, patch: unknown) => {
    const next = settingsRepo!.update(sanitizeSettings(patch, settingsRepo!.get()))
    void applyRemote(next)
    return next
  })
  ipcMain.handle(IPC.resetSettings, () => {
    const next = settingsRepo!.reset()
    void applyRemote(next)
    return next
  })
  ipcMain.handle(IPC.remoteStatus, () => remote!.status())
  ipcMain.handle(IPC.remoteOpenPairing, () => remote!.openPairing())
  ipcMain.handle(IPC.remoteClosePairing, () => remote!.closePairing())
  ipcMain.handle(IPC.remoteSetRole, (_e, id: unknown, role: unknown) => remote!.setRole(String(id), role as RemoteRole))
  ipcMain.handle(IPC.remoteForget, (_e, id: unknown) => remote!.forget(String(id)))
  ipcMain.handle(IPC.remoteMessage, (_e, text: unknown) => remote!.say(text))
  ipcMain.on(IPC.remotePublish, (e, state: RemoteState) => {
    // Only the app's own window may speak for the stage.
    if (e.sender === mainWindow?.webContents && state && typeof state === 'object') remote!.setState(state)
  })
  ipcMain.on(IPC.remotePublishPlay, (e, state: PlayState) => {
    if (e.sender === mainWindow?.webContents && state && typeof state === 'object') remote!.setPlay(state)
  })
  ipcMain.handle(IPC.reportError, (_e, report: ErrorReport) => logError({ ...report, source: 'renderer' }))
  ipcMain.handle(IPC.openDataFolder, () => shell.openPath(app.getPath('userData')))
  ipcMain.handle(IPC.account,async(event,data)=>{
    if(!mainWindow||event.sender!==mainWindow.webContents)throw Error('Invalid account request')
    let origin=process.env.LEVORA_AUTH_ORIGIN
    if(!origin){
      try{origin=parseEnv(readFileSync(join(homedir(),'levora','.env'),'utf8')).LEVORA_AUTH_ORIGIN}catch{}
    }
    if(!origin||new URL(origin).protocol!=='https:')return {error:'Cloud accounts are not connected. Use a local profile or continue offline.'}
    const res=await fetch(new URL('/account',origin),{method:'POST',redirect:'error',signal:AbortSignal.timeout(20000),
      headers:{'Content-Type':'application/json'},body:JSON.stringify(data)})
    return await res.json()
  })
  ipcMain.handle(IPC.assembly,(event,audio,key,provider)=>{
    if(!mainWindow||event.sender!==mainWindow.webContents||typeof key!=='string')throw Error('Invalid transcription request')
    if(provider!=='AssemblyAI'&&provider!=='Deepgram')throw Error('Invalid provider')
    return assembly(audio,key,provider)
  })
  ipcMain.handle(IPC.transcribe,(event,audio)=>{
    if(!mainWindow||event.sender!==mainWindow.webContents)throw Error('Invalid transcription request')
    return transcribe(audio)
  })
  ipcMain.handle(IPC.displayList,event=>{
    if(!mainWindow||event.sender!==mainWindow.webContents)return []
    const desk=screen.getDisplayMatching(mainWindow.getBounds()).id
    return screen.getAllDisplays().map((d,i)=>({id:d.id,operator:d.id===desk,
      name:(d.label||'Display '+(i+1))+' ('+d.size.width+' x '+d.size.height+')'+(d.id===desk?' - operator':'')}))
  })
  ipcMain.handle(IPC.songDisplay, async (event,token:unknown,target?:number)=>{
    if(mainWindow&&event.sender===mainWindow.webContents&&token==='close'){displayWindow?.destroy();return false}
    if(!mainWindow||event.sender!==mainWindow.webContents||typeof token!=='string'||!/^[a-f0-9-]{36}$/.test(token))throw Error('Invalid display request')
    const current=screen.getDisplayMatching(mainWindow.getBounds())
    const other=screen.getAllDisplays().find(d=>d.id!==current.id&&(target===undefined||target===d.id))
    if(target!==undefined&&!other&&target!==current.id)throw Error('Display disconnected. Select another monitor.')
    if(displayWindow&&!displayWindow.isDestroyed())displayWindow.destroy()
    const win=new BrowserWindow({
      ...(other?other.bounds:{width:960,height:540}),show:false,backgroundColor:'#000000',
      title:'Levora - Projection',autoHideMenuBar:true,
      webPreferences:{sandbox:true,nodeIntegration:false,contextIsolation:true,backgroundThrottling:false}
    })
    displayWindow=win
    win.on('closed',()=>{if(displayWindow===win)displayWindow=null})
    win.webContents.setWindowOpenHandler(()=>({action:'deny'}))
    win.webContents.on('will-navigate',event=>event.preventDefault())
    const hash='/display/'+token
    try{
      if(!app.isPackaged&&process.env['ELECTRON_RENDERER_URL'])await win.loadURL(process.env['ELECTRON_RENDERER_URL']+'#'+hash)
      else await win.loadFile(join(__dirname,'../renderer/index.html'),{hash})
      if(other){
          win.setBounds(other.bounds)
          win.setFullScreen(true)
          const removed=(_:Electron.Event,d:Electron.Display)=>{if(d.id===other.id&&!win.isDestroyed())win.destroy()}
          screen.on('display-removed',removed)
          win.once('closed',()=>screen.removeListener('display-removed',removed))
        }
      win.showInactive()
      return Boolean(other)
    }catch(error){if(!win.isDestroyed())win.destroy();throw error}
  })
  ipcMain.handle(IPC.setFullScreen, (_e, on: unknown) => {
    mainWindow?.setFullScreen(on === true)
  })
  moments = new MomentStore(join(app.getPath('userData'), 'stage-place.json'))
  ipcMain.handle(IPC.getMoment, () => moments!.read())
  ipcMain.handle(IPC.saveMoment, (_e, moment: unknown) => moments!.save(sanitizeMoment(moment)))
  ipcMain.handle(IPC.setPerforming, (_e, on: unknown) => {
    setPerforming(on === true)
  })
  ipcMain.handle(IPC.getSystemIsDark, () => nativeTheme.shouldUseDarkColors)
  registerBackupIpc()
  ipcMain.handle(IPC.updateStatus, () => updates!.status)
  ipcMain.handle(IPC.updateCheck, () => updates!.check(true))
  ipcMain.handle(IPC.updateInstall, () => {
    quitConfirmed = true
    updates!.install()
  })

  ipcMain.handle(IPC.listSamples, () => samples!.list())
  ipcMain.handle(IPC.importSample, (_e, name: unknown, data: unknown) => {
    if (typeof name !== 'string' || !(data instanceof ArrayBuffer || ArrayBuffer.isView(data))) {
      throw new Error('Invalid sample upload.')
    }
    const bytes = data instanceof ArrayBuffer ? new Uint8Array(data) : new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
    return samples!.import(name, bytes)
  })
  ipcMain.handle(IPC.readSample, (_e, id: string) => samples!.read(id))
  ipcMain.handle(IPC.deleteSample, (_e, id: string) => {
    const users = kits!.kitsUsingSample(id)
    if (users.length) throw new Error(`Still used by: ${users.join(', ')}`)
    samples!.delete(id)
  })
  ipcMain.handle(IPC.listGrooves, () => grooves!.list())
  ipcMain.handle(IPC.saveGroove, (_e, groove: unknown) => grooves!.save(groove))
  ipcMain.handle(IPC.deleteGroove, (_e, id: string) => grooves!.delete(id))
  ipcMain.handle(IPC.listPacks, () => packs!.list())
  ipcMain.handle(IPC.savePack, (_e, record: unknown) => packs!.save(record))
  ipcMain.handle(IPC.deletePack, (_e, id: string) => packs!.delete(id))
  ipcMain.handle(IPC.listLibrary, (_e, kind: LibraryKind) => library!.list(kind))
  ipcMain.handle(IPC.saveLibrary, (_e, kind: LibraryKind, item: unknown) => library!.save(kind, item))
  ipcMain.handle(IPC.deleteLibrary, (_e, kind: LibraryKind, id: string) => library!.delete(kind, id))
  ipcMain.handle(IPC.listPerformances, () => library!.listPerformances())
  ipcMain.handle(IPC.addPerformance, (_e, rec: unknown) => library!.addPerformance(rec))
  ipcMain.handle(IPC.clearPerformances, () => library!.clearPerformances())
  ipcMain.handle(IPC.saveTextFile, async (_e, opts: { defaultName: string; extension: string; filterName: string; content: string }) => {
    const ext = String(opts.extension).replace(/[^a-z0-9]/gi, '').slice(0, 12)
    const result = await dialog.showSaveDialog(mainWindow!, {
      title: `Export ${opts.filterName}`,
      defaultPath: `${String(opts.defaultName).replace(/[\\/:*?"<>|]/g, '-').slice(0, 100)}.${ext}`,
      filters: [{ name: String(opts.filterName), extensions: [ext] }]
    })
    if (result.canceled || !result.filePath) return { saved: false }
    writeFileSync(result.filePath, String(opts.content))
    return { saved: true, path: result.filePath }
  })
  ipcMain.handle(IPC.openTextFile, async (_e, opts: { extension: string; filterName: string }) => {
    const ext = String(opts.extension).replace(/[^a-z0-9]/gi, '').slice(0, 12)
    const result = await dialog.showOpenDialog(mainWindow!, {
      title: `Import ${opts.filterName}`,
      properties: ['openFile'],
      filters: [{ name: String(opts.filterName), extensions: [ext] }]
    })
    const path = result.filePaths[0]
    if (result.canceled || !path) return null
    if (statSync(path).size > MAX_PACKAGE_BYTES) throw new Error('The file is too large.')
    return { name: basename(path), text: readFileSync(path, 'utf8') }
  })
  ipcMain.handle(IPC.listKits, () => kits!.list())
  ipcMain.handle(IPC.saveKit, (_e, kit: unknown) => kits!.save(kit))
  ipcMain.handle(IPC.deleteKit, (_e, id: string) => kits!.delete(id))
  ipcMain.handle(IPC.exportKit, async (_e, id: string) => {
    const kit = kits!.get(id)
    if (!kit) throw new Error('Kit not found.')
    const result = await dialog.showSaveDialog(mainWindow!, {
      title: 'Export drum kit',
      defaultPath: `${kit.name.replace(/[\\/:*?"<>|]/g, '-')}.levorakit`,
      filters: [{ name: 'Levora kit', extensions: ['levorakit'] }]
    })
    if (result.canceled || !result.filePath) return { saved: false }
    const text = buildKitPackage(kit, (sid) => ({ name: samples!.get(sid)?.name ?? 'Sample', bytes: samples!.read(sid) }))
    writeFileSync(result.filePath, text)
    return { saved: true, path: result.filePath }
  })
  ipcMain.handle(IPC.importKit, async (): Promise<Kit | null> => {
    const result = await dialog.showOpenDialog(mainWindow!, {
      title: 'Import drum kit',
      properties: ['openFile'],
      filters: [{ name: 'Levora kit', extensions: ['levorakit'] }]
    })
    const path = result.filePaths[0]
    if (result.canceled || !path) return null
    if (statSync(path).size > MAX_PACKAGE_BYTES) throw new Error('The kit file is too large.')
    const pkg = parseKitPackage(readFileSync(path, 'utf8'))
    for (const s of pkg.samples) samples!.import(s.name, s.bytes)
    // Always a new kit, so importing never overwrites one already here.
    return kits!.save({ ...pkg.kit, id: '' })
  })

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
    samples = new SampleStore(database, join(app.getPath('userData'), 'samples'))
    kits = new KitRepository(database)
    grooves = new GrooveRepository(database)
    packs = new PackRepository(database)
    library = new LibraryRepository(database)
    backups = new BackupService({
      database: () => database,
      databasePath: databasePath(),
      samplesDir: join(app.getPath('userData'), 'samples'),
      deskPath: join(app.getPath('userData'), 'desk.restore'),
      folder: join(app.getPath('userData'), 'backups'),
      appVersion: app.getVersion()
    })
    remote = new RemoteServer({
      store: new DeviceRepository(database),
      newDeviceRole: () => settingsRepo!.get().remote.newDeviceRole,
      onCommand: (action, device) => mainWindow?.webContents.send(IPC.remoteCommand, { action, device: device.name }),
      onPlay: (message) => {
        if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send(IPC.remotePlay, message)
      },
      onStatus: (status) => {
        if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send(IPC.remoteStatusChanged, status)
      }
    })
    if (recoveredFromBackup) {
      logError({ source: 'main', message: 'Database restored from backup after a failed load' })
    }

    registerIpc()
    createWindow(settingsRepo.get())
    void applyRemote(settingsRepo.get())
    // First check a little after start (not during it), then hourly.
    setTimeout(() => void maybeAutoBackup(), 90_000)
    backupTimer = setInterval(() => void maybeAutoBackup(), 60 * 60 * 1000)

    updates = new UpdateManager({
      updater: autoUpdater,
      current: app.getVersion(),
      // A development run has no installer to update.
      supported: app.isPackaged,
      settings: () => settingsRepo!.get().updates,
      performing: () => performing,
      onStatus: (status) => {
        if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send(IPC.updateStatusChanged, status)
      },
      onError: (message) => logError({ source: 'main', message })
    })
    setTimeout(() => void updates?.check(), FIRST_CHECK_DELAY_MS)
    updateTimer = setInterval(() => void updates?.check(), CHECK_INTERVAL_MS)

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0 && settingsRepo) createWindow(settingsRepo.get())
    })
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })

  app.on('before-quit', () => {
    moments?.close()
    stopWhisper()
    if (backupTimer) clearInterval(backupTimer)
    if (updateTimer) clearInterval(updateTimer)
    void remote?.stop()
    try {
      database?.close()
    } catch (err) {
      console.error('Failed to save database on quit', err)
    }
    database = null
  })
}
