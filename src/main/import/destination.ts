import type { ImportPlanItem } from '@shared/import'

/** Per-day subdirectories, exactly as organize_photos.sh created them. */
export const DAY_SUBDIRS = ['RAW', 'JPG', 'JPG_lowres'] as const

/**
 * Library-relative destination for a scanned file, with POSIX separators.
 *
 * The filename is carried across untouched, including extension case: the
 * script moved `"$file"` to `"$JPG_DIR/$base_name"` without normalising it.
 */
export function destinationFor(item: Pick<ImportPlanItem, 'day' | 'fileName' | 'kind'>): string {
  const subdir = item.kind === 'jpg' ? 'JPG' : 'RAW'
  return `${item.day}/${subdir}/${item.fileName}`
}

/** Library-relative path of the lowres proxy for a JPG. Generated in #5. */
export function lowresDestinationFor(item: Pick<ImportPlanItem, 'day' | 'stem'>): string {
  return `${item.day}/JPG_lowres/${item.stem}_lowres.jpg`
}
