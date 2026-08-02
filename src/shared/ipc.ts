import type { ExportMode, ExportPlan, ExportSummary } from './export'
import type { Histogram } from './histogram'
import type { RescanSummary } from './rescan'
import type { ImportPlan, ImportProgress, ImportRequest, ImportSummary } from './import'
import type { DaySummary, FlagPatch, Flags, PhotoFilter, PhotoWithFlags } from './library'

/**
 * The whole IPC surface lives here so main, preload and renderer share one
 * contract. Adding a channel means adding it to both maps below.
 */

export const IpcChannel = {
  AppInfo: 'app:info',
  PickFolder: 'dialog:pickFolder',
  ScanSource: 'import:scan',
  RunImport: 'import:run',
  /** Main -> renderer, one message per file. */
  ImportProgress: 'import:progress',
  OpenLibrary: 'library:open',
  CloseLibrary: 'library:close',
  ListDays: 'library:days',
  ListPhotos: 'library:photos',
  SetFlags: 'library:setFlags',
  RescanLibrary: 'library:rescan',
  Histogram: 'library:histogram',
  FullExif: 'library:fullExif',
  PlanExport: 'export:plan',
  RunExport: 'export:run'
} as const

export interface AppInfo {
  app: string
  electron: string
  chrome: string
  node: string
  /** SQLite version reported by the native better-sqlite3 binding. */
  sqlite: string
  /** libvips version reported by sharp. */
  vips: string
}

/** Which folder the user is choosing. Only affects the dialog wording. */
export type FolderPurpose = 'source' | 'library'

export interface LibraryInfo {
  root: string
  name: string
  days: DaySummary[]
}

/** Shape exposed on `window.cull` by the preload script. */
export interface CullApi {
  getAppInfo: () => Promise<AppInfo>
  /** Returns the chosen absolute path, or null if the user cancelled. */
  pickFolder: (purpose: FolderPurpose) => Promise<string | null>
  scanSource: (sourceDir: string) => Promise<ImportPlan>
  /** Resolves to null when a move was not confirmed. */
  runImport: (request: ImportRequest) => Promise<ImportSummary | null>
  /** Returns an unsubscribe function. */
  onImportProgress: (listener: (progress: ImportProgress) => void) => () => void

  openLibrary: (root: string) => Promise<LibraryInfo>
  closeLibrary: () => Promise<void>
  listDays: () => Promise<DaySummary[]>
  listPhotos: (day: string, filter?: PhotoFilter) => Promise<PhotoWithFlags[]>
  setFlags: (photoId: number, patch: FlagPatch) => Promise<Flags>

  rescanLibrary: () => Promise<RescanSummary>
  /** Computed in the main process from the lowres proxy. */
  histogram: (photoId: number) => Promise<Histogram>
  /** Re-read from the file on demand; the DB only keeps the fields the UI shows. */
  fullExif: (photoId: number) => Promise<Record<string, string>>

  planExport: () => Promise<ExportPlan>
  /** Resolves to null when a move was not confirmed. */
  runExport: (mode: ExportMode) => Promise<ExportSummary | null>
}
