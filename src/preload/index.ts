import { contextBridge, ipcRenderer } from 'electron'
import { IpcChannel, type CullApi } from '@shared/ipc'

// The renderer never sees ipcRenderer — only this hand-written surface.
const api: CullApi = {
  getAppInfo: () => ipcRenderer.invoke(IpcChannel.AppInfo),
  pickFolder: (purpose) => ipcRenderer.invoke(IpcChannel.PickFolder, purpose),
  scanSource: (sourceDir) => ipcRenderer.invoke(IpcChannel.ScanSource, sourceDir)
}

contextBridge.exposeInMainWorld('cull', api)
