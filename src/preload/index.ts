import { contextBridge, ipcRenderer } from 'electron'
import { IPC, type LevoraBridge } from '@shared/types'
import type { HardwareAction } from '@shared/hardware'
import type { PlayMessage, RemoteStatus } from '@shared/remote'
import type { UpdateStatus } from '@shared/updates'

const bridge: LevoraBridge = {
  account:data=>ipcRenderer.invoke(IPC.account,data),
  transcribe:audio=>ipcRenderer.invoke(IPC.transcribe,audio),
  assembly:(audio,key,provider)=>ipcRenderer.invoke(IPC.assembly,audio,key,provider),
  displayList:()=>ipcRenderer.invoke(IPC.displayList),
  songDisplay:(token,target)=>ipcRenderer.invoke(IPC.songDisplay,token,target),
  ace:(action,value)=>ipcRenderer.invoke(IPC.ace,action,value),
  analysisAsset: name => ipcRenderer.invoke(IPC.analysisAsset,name),
  getInfo: () => ipcRenderer.invoke(IPC.getInfo),
  getSettings: () => ipcRenderer.invoke(IPC.getSettings),
  updateSettings: (patch) => ipcRenderer.invoke(IPC.updateSettings, patch),
  resetSettings: () => ipcRenderer.invoke(IPC.resetSettings),
  reportError: (report) => ipcRenderer.invoke(IPC.reportError, report),
  openDataFolder: () => ipcRenderer.invoke(IPC.openDataFolder),
  getSystemIsDark: () => ipcRenderer.invoke(IPC.getSystemIsDark),
  getBackupStatus: () => ipcRenderer.invoke(IPC.backupStatus),
  backupNow: () => ipcRenderer.invoke(IPC.backupNow),
  backupToFolder: () => ipcRenderer.invoke(IPC.backupToFolder),
  checkBackupFile: () => ipcRenderer.invoke(IPC.backupCheckFile),
  checkFolderBackup: (name) => ipcRenderer.invoke(IPC.backupCheckFolder, name),
  restoreBackup: (token) => ipcRenderer.invoke(IPC.backupRestore, token),
  openBackupsFolder: () => ipcRenderer.invoke(IPC.backupOpenFolder),
  onDeskWanted: (gather) => {
    ipcRenderer.on(IPC.deskWanted, (_e, id: number) => {
      gather().then((data) => ipcRenderer.send(IPC.deskGiven, id, data, ''), (err) => ipcRenderer.send(IPC.deskGiven, id, null, String((err as Error)?.message ?? err)))
    })
  },
  takeRestoredDesk: () => ipcRenderer.invoke(IPC.deskTake),
  restoredDeskDone: (problem) => ipcRenderer.invoke(IPC.deskDone, problem),
  saveSupportReport: () => ipcRenderer.invoke(IPC.supportReport),
  getUpdateStatus: () => ipcRenderer.invoke(IPC.updateStatus),
  checkForUpdates: () => ipcRenderer.invoke(IPC.updateCheck),
  installUpdate: () => ipcRenderer.invoke(IPC.updateInstall),
  onUpdateStatus: (listener) => {
    const handler = (_e: unknown, status: UpdateStatus): void => listener(status)
    ipcRenderer.on(IPC.updateStatusChanged, handler)
    return () => ipcRenderer.removeListener(IPC.updateStatusChanged, handler)
  },
  listSamples: () => ipcRenderer.invoke(IPC.listSamples),
  importSample: (name, data) => ipcRenderer.invoke(IPC.importSample, name, data),
  readSample: async (id) => {
    const bytes: Uint8Array = await ipcRenderer.invoke(IPC.readSample, id)
    return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
  },
  deleteSample: (id) => ipcRenderer.invoke(IPC.deleteSample, id),
  listKits: () => ipcRenderer.invoke(IPC.listKits),
  saveKit: (kit) => ipcRenderer.invoke(IPC.saveKit, kit),
  deleteKit: (id) => ipcRenderer.invoke(IPC.deleteKit, id),
  exportKit: (id) => ipcRenderer.invoke(IPC.exportKit, id),
  importKit: () => ipcRenderer.invoke(IPC.importKit),
  listGrooves: () => ipcRenderer.invoke(IPC.listGrooves),
  saveGroove: (groove) => ipcRenderer.invoke(IPC.saveGroove, groove),
  deleteGroove: (id) => ipcRenderer.invoke(IPC.deleteGroove, id),
  listLibrary: (kind) => ipcRenderer.invoke(IPC.listLibrary, kind),
  listPacks: () => ipcRenderer.invoke(IPC.listPacks),
  savePack: (record) => ipcRenderer.invoke(IPC.savePack, record),
  deletePack: (id) => ipcRenderer.invoke(IPC.deletePack, id),
  saveLibrary: (kind, item) => ipcRenderer.invoke(IPC.saveLibrary, kind, item),
  deleteLibrary: (kind, id) => ipcRenderer.invoke(IPC.deleteLibrary, kind, id),
  listPerformances: () => ipcRenderer.invoke(IPC.listPerformances),
  addPerformance: (record) => ipcRenderer.invoke(IPC.addPerformance, record),
  clearPerformances: () => ipcRenderer.invoke(IPC.clearPerformances),
  saveTextFile: (opts) => ipcRenderer.invoke(IPC.saveTextFile, opts),
  openTextFile: (opts) => ipcRenderer.invoke(IPC.openTextFile, opts),
  setFullScreen: (on) => ipcRenderer.invoke(IPC.setFullScreen, on),
  setPerforming: (on) => ipcRenderer.invoke(IPC.setPerforming, on),
  getMoment: () => ipcRenderer.invoke(IPC.getMoment),
  saveMoment: (moment) => ipcRenderer.invoke(IPC.saveMoment, moment),
  getRemoteStatus: () => ipcRenderer.invoke(IPC.remoteStatus),
  openRemotePairing: () => ipcRenderer.invoke(IPC.remoteOpenPairing),
  closeRemotePairing: () => ipcRenderer.invoke(IPC.remoteClosePairing),
  setRemoteRole: (id, role) => ipcRenderer.invoke(IPC.remoteSetRole, id, role),
  forgetRemoteDevice: (id) => ipcRenderer.invoke(IPC.remoteForget, id),
  sendTeamMessage: (text) => ipcRenderer.invoke(IPC.remoteMessage, text),
  publishRemoteState: (state) => ipcRenderer.send(IPC.remotePublish, state),
  onRemoteStatus: (listener) => {
    const handler = (_e: Electron.IpcRendererEvent, s: RemoteStatus): void => listener(s)
    ipcRenderer.on(IPC.remoteStatusChanged, handler)
    return () => ipcRenderer.removeListener(IPC.remoteStatusChanged, handler)
  },
  publishPlay: (state) => ipcRenderer.send(IPC.remotePublishPlay, state),
  onRemotePlay: (listener) => {
    const handler = (_e: Electron.IpcRendererEvent, message: PlayMessage): void => listener(message)
    ipcRenderer.on(IPC.remotePlay, handler)
    return () => ipcRenderer.removeListener(IPC.remotePlay, handler)
  },
  onRemoteCommand: (listener) => {
    const handler = (_e: Electron.IpcRendererEvent, cmd: { action: HardwareAction; device: string }): void => listener(cmd)
    ipcRenderer.on(IPC.remoteCommand, handler)
    return () => ipcRenderer.removeListener(IPC.remoteCommand, handler)
  },
  onFullScreenChange: (listener) => {
    const handler = (_e: Electron.IpcRendererEvent, on: boolean): void => listener(on)
    ipcRenderer.on(IPC.fullScreenChanged, handler)
    return () => ipcRenderer.removeListener(IPC.fullScreenChanged, handler)
  },
  onSystemThemeChange: (listener) => {
    const handler = (_e: Electron.IpcRendererEvent, isDark: boolean): void => listener(isDark)
    ipcRenderer.on(IPC.systemTheme, handler)
    return () => ipcRenderer.removeListener(IPC.systemTheme, handler)
  }
}

contextBridge.exposeInMainWorld('levora', bridge)
