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
  onSystemThemeChange: (listener) => {
    const handler = (_e: Electron.IpcRendererEvent, isDark: boolean): void => listener(isDark)
    ipcRenderer.on(IPC.systemTheme, handler)
    return () => ipcRenderer.removeListener(IPC.systemTheme, handler)
  }
}

contextBridge.exposeInMainWorld('levora', bridge)
