import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import type { ImportProgress } from '@shared/import'
import { IpcChannel, type CullApi } from '@shared/ipc'

// The renderer never sees ipcRenderer — only this hand-written surface.
const api: CullApi = {
  getAppInfo: () => ipcRenderer.invoke(IpcChannel.AppInfo),
  pickFolder: (purpose) => ipcRenderer.invoke(IpcChannel.PickFolder, purpose),
  scanSource: (sourceDir) => ipcRenderer.invoke(IpcChannel.ScanSource, sourceDir),
  runImport: (request) => ipcRenderer.invoke(IpcChannel.RunImport, request),

  onImportProgress: (listener) => {
    // The renderer gets the payload only, never the Electron event object.
    const handler = (_event: IpcRendererEvent, progress: ImportProgress): void => listener(progress)
    ipcRenderer.on(IpcChannel.ImportProgress, handler)
    return () => {
      ipcRenderer.off(IpcChannel.ImportProgress, handler)
    }
  }
}

contextBridge.exposeInMainWorld('cull', api)
