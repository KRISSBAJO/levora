import { contextBridge, ipcRenderer } from 'electron'
import { IPC, type LevoraBridge } from '@shared/types'

const bridge: LevoraBridge = {
  getInfo: () => ipcRenderer.invoke(IPC.getInfo),
  getSettings: () => ipcRenderer.invoke(IPC.getSettings),
  updateSettings: (patch) => ipcRenderer.invoke(IPC.updateSettings, patch),
  resetSettings: () => ipcRenderer.invoke(IPC.resetSettings),
  reportError: (report) => ipcRenderer.invoke(IPC.reportError, report),
  openDataFolder: () => ipcRenderer.invoke(IPC.openDataFolder),
  getSystemIsDark: () => ipcRenderer.invoke(IPC.getSystemIsDark),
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
  saveLibrary: (kind, item) => ipcRenderer.invoke(IPC.saveLibrary, kind, item),
  deleteLibrary: (kind, id) => ipcRenderer.invoke(IPC.deleteLibrary, kind, id),
  listPerformances: () => ipcRenderer.invoke(IPC.listPerformances),
  addPerformance: (record) => ipcRenderer.invoke(IPC.addPerformance, record),
  clearPerformances: () => ipcRenderer.invoke(IPC.clearPerformances),
  saveTextFile: (opts) => ipcRenderer.invoke(IPC.saveTextFile, opts),
  openTextFile: (opts) => ipcRenderer.invoke(IPC.openTextFile, opts),
  setFullScreen: (on) => ipcRenderer.invoke(IPC.setFullScreen, on),
  setPerforming: (on) => ipcRenderer.invoke(IPC.setPerforming, on),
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
