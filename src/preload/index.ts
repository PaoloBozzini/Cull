import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import type { ImportFailure, ImportProgress } from '@shared/import'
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
  addTag: (photoId, tag) => ipcRenderer.invoke(IpcChannel.AddTag, photoId, tag),
  removeTag: (photoId, tag) => ipcRenderer.invoke(IpcChannel.RemoveTag, photoId, tag),
  listTags: () => ipcRenderer.invoke(IpcChannel.ListTags),

  rescanLibrary: () => ipcRenderer.invoke(IpcChannel.RescanLibrary),
  deleteRejects: () => ipcRenderer.invoke(IpcChannel.DeleteRejects),
  histogram: (photoId) => ipcRenderer.invoke(IpcChannel.Histogram, photoId),
  fullExif: (photoId) => ipcRenderer.invoke(IpcChannel.FullExif, photoId),

  planExport: () => ipcRenderer.invoke(IpcChannel.PlanExport),
  runExport: (mode) => ipcRenderer.invoke(IpcChannel.RunExport, mode),

  listEditors: () => ipcRenderer.invoke(IpcChannel.ListEditors),
  addEditor: () => ipcRenderer.invoke(IpcChannel.AddEditor),
  openWith: (photoId, editorPath) => ipcRenderer.invoke(IpcChannel.OpenWith, photoId, editorPath),

  onMetadataError: (listener) => {
    const handler = (_event: IpcRendererEvent, failure: ImportFailure): void => listener(failure)
    ipcRenderer.on(IpcChannel.MetadataError, handler)
    return () => {
      ipcRenderer.off(IpcChannel.MetadataError, handler)
    }
  },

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
