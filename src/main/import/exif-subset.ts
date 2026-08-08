import type { Tags } from 'exiftool-vendored'
import type { PhotoExif } from '@shared/library'

function text(value: unknown): string | null {
  if (typeof value === 'string') return value.trim() || null
  if (typeof value === 'number') return String(value)
  if (value && typeof value === 'object' && 'toString' in value) return String(value).trim() || null
  return null
}

function num(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

/**
 * The handful of fields the UI actually shows.
 *
 * A full exiftool dump is tens of kilobytes per frame, which would put hundreds
 * of megabytes of mostly-unread metadata into a library holding a few thousand
 * photos. None of these fields is ever written back — tagging adds XMP and
 * nothing else — so anything beyond this can be re-read from the file on
 * demand.
 */
export function extractExif(tags: Partial<Tags>): PhotoExif {
  const make = text(tags.Make)
  const model = text(tags.Model)

  return {
    camera: [make, model].filter(Boolean).join(' ') || null,
    lens: text(tags.LensModel ?? tags.LensID ?? tags.Lens),
    iso: num(tags.ISO),
    aperture: num(tags.FNumber),
    shutter: text(tags.ExposureTime ?? tags.ShutterSpeed),
    focalLength: text(tags.FocalLength),
    dateTimeOriginal: text(tags.DateTimeOriginal)
  }
}
