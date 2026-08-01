import { ExifDateTime } from 'exiftool-vendored'
import { UNKNOWN_DAY } from '@shared/library'

/**
 * Turns a DateTimeOriginal tag into a `YYYY-MM-DD` day bucket, or
 * `sconosciuta` when there is no usable date.
 *
 * The original script ran `exiftool -DateTimeOriginal -d "%Y-%m-%d"`, which
 * prints the EXIF wall-clock date with no timezone conversion. So this reads
 * the raw year/month/day fields and never goes through a JS Date: a frame shot
 * at 23:45 in Tokyo must stay on its Tokyo day even when culled in Rome.
 */
export function toDayBucket(value: unknown): string {
  const parsed = value instanceof ExifDateTime ? value : parseExifString(value)
  if (!parsed) return UNKNOWN_DAY

  const { year, month, day } = parsed
  if (!isSaneDate(year, month, day)) return UNKNOWN_DAY

  return `${pad(year, 4)}-${pad(month, 2)}-${pad(day, 2)}`
}

/**
 * exiftool-vendored hands back the raw string when it cannot parse the tag
 * itself, so try once more before giving up.
 */
function parseExifString(value: unknown): ExifDateTime | undefined {
  return typeof value === 'string' ? ExifDateTime.fromExifStrict(value) : undefined
}

function isSaneDate(year: number, month: number, day: number): boolean {
  return (
    Number.isInteger(year) &&
    Number.isInteger(month) &&
    Number.isInteger(day) &&
    year > 0 &&
    month >= 1 &&
    month <= 12 &&
    day >= 1 &&
    day <= 31
  )
}

function pad(value: number, width: number): string {
  return String(value).padStart(width, '0')
}
