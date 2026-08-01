/**
 * The whole IPC surface lives here so main, preload and renderer share one
 * contract. Adding a channel means adding it to both maps below.
 */

export const IpcChannel = {
  AppInfo: 'app:info'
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

/** Shape exposed on `window.cull` by the preload script. */
export interface CullApi {
  getAppInfo: () => Promise<AppInfo>
}
