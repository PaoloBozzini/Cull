/** Types for exporting picks into `Selected/`. */

import type { ImportFailure, ImportMode } from './import'

/** Directory names the script produced, verbatim. */
export const SELECTED_DIR = 'Selected'
export const SELECTED_SUBDIRS = ['JPG', 'RAW', 'Edited'] as const

export type ExportMode = ImportMode

/** One picked photo, resolved to where its files will land. */
export interface ExportPlanItem {
  photoId: number
  day: string
  /** Library-relative source paths. */
  jpgSource: string
  rawSource: string | null
  /** Library-relative destinations under `Selected/`. */
  jpgDest: string
  rawDest: string | null
  /** Plain stem, or a disambiguated one when the plain stem was taken. */
  destStem: string
}

export interface ExportPlan {
  items: ExportPlanItem[]
  /** Filenames of picked JPGs with no matching RAW. */
  missingRaw: string[]
  counts: {
    jpg: number
    raw: number
    missingRaw: number
    /** Items whose stem had to be disambiguated. */
    renamed: number
  }
}

export interface ExportSummary {
  mode: ExportMode
  /** Mirrors the script's tail: JPG selezionati / RAW copiati / RAW mancanti. */
  jpgExported: number
  rawCopied: number
  rawMissing: number
  skipped: number
  failures: ImportFailure[]
  /** Absolute path of the Selected directory. */
  selectedPath: string
}
