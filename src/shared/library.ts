/** Types shared by the main-process data layer and the renderer. */

/** Day bucket for photos with no readable capture date. Spelling comes from the original script. */
export const UNKNOWN_DAY = 'sconosciuta'

export type PickState = 'none' | 'pick' | 'reject'

export interface Photo {
  id: number
  /** `YYYY-MM-DD`, or `sconosciuta`. */
  day: string
  /** Filename without extension. Shared by the JPG and its RAW. */
  stem: string
  /** All paths are relative to the library root, so the library stays portable. */
  jpgPath: string
  rawPath: string | null
  lowresPath: string | null
  width: number | null
  height: number | null
  exifJson: string | null
  importedAt: string
}

export interface Flags {
  pick: PickState
  rating: number
  color: string | null
  updatedAt: string
}

export type PhotoWithFlags = Photo & { flags: Flags }

/** One row of the days tree. */
export interface DaySummary {
  day: string
  total: number
  picks: number
}

export type PhotoFilter =
  | { kind: 'all' }
  | { kind: 'picks' }
  | { kind: 'rejects' }
  | { kind: 'unflagged' }
  | { kind: 'rating'; min: number }

/** Fields written by import. Flags are never touched here. */
export interface PhotoInput {
  day: string
  stem: string
  jpgPath: string
  rawPath: string | null
  lowresPath: string | null
  width: number | null
  height: number | null
  exifJson: string | null
}

/** Every field optional — the cull view sets pick and rating independently. */
export interface FlagPatch {
  pick?: PickState
  rating?: number
  color?: string | null
}
