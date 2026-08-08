/** Types shared by the main-process data layer and the renderer. */

/** Day bucket for photos with no readable capture date. Spelling comes from the original script. */
export const UNKNOWN_DAY = 'sconosciuta'

export type PickState = 'none' | 'pick' | 'reject'

/**
 * Lightroom's colour labels on their usual keys, so the muscle memory carries
 * over. Pressing the same key again clears the label, which avoids spending
 * another key on "no colour".
 */
export const COLOR_LABELS = ['red', 'yellow', 'green', 'blue'] as const
export type ColorLabel = (typeof COLOR_LABELS)[number]

export function isColorLabel(value: unknown): value is ColorLabel {
  return typeof value === 'string' && (COLOR_LABELS as readonly string[]).includes(value)
}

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
  /** Set when a rescan could not find the JPG on disk. Null while present. */
  missingAt: string | null
  /** Set when the photo was sent to the Trash. Hidden from every listing. */
  deletedAt: string | null
}

/**
 * What gets stored in `photos.exif_json`: the fields the UI shows, not a full
 * tag dump. Nothing here is ever written back — tagging only adds XMP, and
 * leaves the capture metadata alone — so anything else can be re-read from the
 * file on demand.
 */
export interface PhotoExif {
  camera: string | null
  lens: string | null
  iso: number | null
  aperture: number | null
  shutter: string | null
  focalLength: string | null
  dateTimeOriginal: string | null
}

export interface Flags {
  pick: PickState
  rating: number
  color: string | null
  updatedAt: string
}

export type PhotoWithFlags = Photo & { flags: Flags; tags: string[] }

/** Longer than this is a caption, not a keyword. */
export const MAX_TAG_LENGTH = 64

/**
 * A tag as it gets stored: trimmed, inner whitespace collapsed, commas dropped
 * because the entry field uses them as the separator. Returns null for anything
 * that is not a usable tag, so the caller has one thing to check.
 */
export function normalizeTag(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const tag = value.replace(/,/g, ' ').replace(/\s+/g, ' ').trim()
  if (tag === '' || tag.length > MAX_TAG_LENGTH) return null
  return tag
}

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
  | { kind: 'color'; color: ColorLabel }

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
