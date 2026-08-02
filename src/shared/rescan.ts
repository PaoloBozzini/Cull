import type { ImportFailure } from './import'

/** What a rescan found. Mirrors RescanResult without the main-process types. */
export interface RescanSummary {
  daysScanned: number
  /** Photos recorded, including ones already known. */
  registered: number
  /** Proxies generated for files that had none. */
  lowresCreated: number
  /** JPGs with no matching RAW. */
  unpaired: string[]
  /** Photos whose JPG has disappeared since the last scan. */
  nowMissing: number
  /** Photos marked missing that have come back. */
  restored: number
  failures: ImportFailure[]
}
