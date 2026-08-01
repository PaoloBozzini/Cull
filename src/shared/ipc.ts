import type { ImportPlan, ImportProgress, ImportRequest, ImportSummary } from './import'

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
  ImportProgress: 'import:progress'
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
}
