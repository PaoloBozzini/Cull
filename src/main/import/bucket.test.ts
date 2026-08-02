import { ExifDateTime } from 'exiftool-vendored'
import { describe, expect, it } from 'vitest'
import { UNKNOWN_DAY } from '@shared/library'
import { toDayBucket } from './bucket'

/**
 * Encodes reference/organize_photos.sh:12-23 —
 *   exiftool -DateTimeOriginal -d "%Y-%m-%d", and the empty -> "sconosciuta"
 *   fallback.
 */

describe('toDayBucket', () => {
  it('formats a parsed EXIF datetime as YYYY-MM-DD', () => {
    expect(toDayBucket(ExifDateTime.fromExifStrict('2025:10:20 14:03:11'))).toBe('2025-10-20')
  })

  it('zero-pads single-digit months and days', () => {
    expect(toDayBucket(ExifDateTime.fromExifStrict('2025:01:02 00:00:01'))).toBe('2025-01-02')
  })

  it('parses a raw EXIF string, which is what exiftool returns when it cannot', () => {
    expect(toDayBucket('2025:10:20 14:03:11')).toBe('2025-10-20')
  })

  // The script ran `exiftool -d "%Y-%m-%d"`, printing EXIF wall-clock with no
  // conversion. Going through a JS Date would move a late-evening frame shot in
  // a far-east zone onto the previous day when culled in Europe.
  it('keeps the EXIF wall-clock day regardless of the offset on the tag', () => {
    expect(toDayBucket(ExifDateTime.fromExifStrict('2025:10:20 23:45:00+09:00'))).toBe('2025-10-20')
  })

  it('keeps a just-past-midnight frame on its own day', () => {
    expect(toDayBucket(ExifDateTime.fromExifStrict('2025:10:21 00:15:00-08:00'))).toBe('2025-10-21')
  })

  describe('falls back to the unknown bucket', () => {
    it.each([
      ['undefined', undefined],
      ['null', null],
      ['empty string', ''],
      ['all zeroes', '0000:00:00 00:00:00'],
      ['garbage', 'not a date'],
      ['a number', 20251020]
    ])('for %s', (_label, value) => {
      expect(toDayBucket(value)).toBe(UNKNOWN_DAY)
    })
  })

  /**
   * exiftool can hand back a parsed value whose fields are still nonsense, and
   * a month of 13 would otherwise format straight into a day bucket.
   */
  describe('a parsed datetime holding an impossible date', () => {
    it.each([
      ['month 13', new ExifDateTime(2025, 13, 20, 12, 0, 0)],
      ['month 0', new ExifDateTime(2025, 0, 20, 12, 0, 0)],
      ['day 32', new ExifDateTime(2025, 10, 32, 12, 0, 0)],
      ['day 0', new ExifDateTime(2025, 10, 0, 12, 0, 0)],
      ['year 0', new ExifDateTime(0, 10, 20, 12, 0, 0)]
    ])('rejects %s', (_label, value) => {
      expect(toDayBucket(value)).toBe(UNKNOWN_DAY)
    })
  })

  it('uses the exact spelling the original script used', () => {
    expect(toDayBucket(undefined)).toBe('sconosciuta')
  })
})
