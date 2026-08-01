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
