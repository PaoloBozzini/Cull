/** Types for the import scan. Shared between the main process and the renderer. */

export type PhotoKind = 'jpg' | 'raw'

/** Lowercase, no leading dot. Matches the `find -iname` list in organize_photos.sh. */
export const JPG_EXTENSIONS = ['jpg', 'jpeg'] as const
export const RAW_EXTENSIONS = ['nef', 'cr2', 'arw', 'raf'] as const

export interface ImportCandidate {
  /** Absolute path in the source folder. */
  srcPath: string
  fileName: string
  /** Filename without extension. Pairs a JPG with its RAW. */
  stem: string
  /** Lowercased extension, no dot. The original case is kept in `fileName`. */
  ext: string
  kind: PhotoKind
}

export type ImportPlanItem = ImportCandidate & { day: string }

export interface ImportPlan {
  items: ImportPlanItem[]
  /** Ascending, with the unknown-date bucket last. */
  days: string[]
  counts: {
    jpg: number
    raw: number
    /** Files whose capture date could not be read. */
    unknownDate: number
  }
}

/** Copy is the default. Move is destructive and always confirmed first. */
export type ImportMode = 'copy' | 'move'

export interface ImportRequest {
  sourceDir: string
  libraryRoot: string
  mode: ImportMode
}

export interface ImportProgress {
  done: number
  total: number
  /** File currently being transferred. */
  fileName: string
  day: string
}

export interface ImportFailure {
  fileName: string
  reason: string
}

/** What moving bytes onto disk produced. Knows nothing about proxies or pairing. */
export interface TransferSummary {
  mode: ImportMode
  /** Files written into the library. */
  imported: number
  /** Files left alone because the destination already existed. */
  skipped: number
  failures: ImportFailure[]
  /** Day buckets that received at least one file. */
  days: string[]
}

/** A transfer plus the registration pass that followed it. */
export interface ImportSummary extends TransferSummary {
  /** Photos recorded in the database. */
  registered: number
  /** Lowres proxies generated. An existing proxy is left alone. */
  lowresCreated: number
  /** JPGs that reached the library with no matching RAW. */
  unpaired: string[]
}
