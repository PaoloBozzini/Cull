import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import type { ImportProgress } from '@shared/import'
import { IpcChannel, type CullApi } from '@shared/ipc'

// The renderer never sees ipcRenderer — only this hand-written surface.
const api: CullApi = {
  getAppInfo: () => ipcRenderer.invoke(IpcChannel.AppInfo),
  pickFolder: (purpose) => ipcRenderer.invoke(IpcChannel.PickFolder, purpose),
  scanSource: (sourceDir) => ipcRenderer.invoke(IpcChannel.ScanSource, sourceDir),
  runImport: (request) => ipcRenderer.invoke(IpcChannel.RunImport, request),

  openLibrary: (root) => ipcRenderer.invoke(IpcChannel.OpenLibrary, root),
  closeLibrary: () => ipcRenderer.invoke(IpcChannel.CloseLibrary),
  listDays: () => ipcRenderer.invoke(IpcChannel.ListDays),
  listPhotos: (day, filter) => ipcRenderer.invoke(IpcChannel.ListPhotos, day, filter),
  setFlags: (photoId, patch) => ipcRenderer.invoke(IpcChannel.SetFlags, photoId, patch),

  rescanLibrary: () => ipcRenderer.invoke(IpcChannel.RescanLibrary),
  histogram: (photoId) => ipcRenderer.invoke(IpcChannel.Histogram, photoId),
  fullExif: (photoId) => ipcRenderer.invoke(IpcChannel.FullExif, photoId),

  planExport: () => ipcRenderer.invoke(IpcChannel.PlanExport),
  runExport: (mode) => ipcRenderer.invoke(IpcChannel.RunExport, mode),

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
