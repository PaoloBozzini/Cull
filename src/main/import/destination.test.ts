import { describe, expect, it } from 'vitest'
import { UNKNOWN_DAY } from '@shared/library'
import { DAY_SUBDIRS, destinationFor, lowresDestinationFor } from './destination'

/**
 * Encodes reference/organize_photos.sh:
 *   26-30   RAW_DIR / JPG_DIR / LOWRES_DIR under DEST_DIR/$date_taken
 *   37-50   mv "$file" "$JPG_DIR/$base_name", basename carried across verbatim
 *   43      lowres_file="$LOWRES_DIR/${base_name%.*}_lowres.jpg"
 */

describe('destinationFor', () => {
  it('sends a JPG to the day JPG directory', () => {
    expect(destinationFor({ day: '2025-10-20', fileName: 'DSC_1234.jpg', kind: 'jpg' })).toBe(
      '2025-10-20/JPG/DSC_1234.jpg'
    )
  })

  it('sends a RAW to the day RAW directory', () => {
    expect(destinationFor({ day: '2025-10-20', fileName: 'DSC_1234.NEF', kind: 'raw' })).toBe(
      '2025-10-20/RAW/DSC_1234.NEF'
    )
  })

  // The script moved "$file" to "$JPG_DIR/$base_name" verbatim.
  it('carries the filename across untouched, including extension case', () => {
    expect(destinationFor({ day: '2025-10-20', fileName: 'DSC_1234.JPEG', kind: 'jpg' })).toBe(
      '2025-10-20/JPG/DSC_1234.JPEG'
    )
  })

  it('treats the unknown bucket like any other day', () => {
    expect(destinationFor({ day: UNKNOWN_DAY, fileName: 'a.jpg', kind: 'jpg' })).toBe(
      'sconosciuta/JPG/a.jpg'
    )
  })
})

describe('lowresDestinationFor', () => {
  it('matches the script: <stem>_lowres.jpg in JPG_lowres', () => {
    expect(lowresDestinationFor({ day: '2025-10-20', stem: 'DSC_1234' })).toBe(
      '2025-10-20/JPG_lowres/DSC_1234_lowres.jpg'
    )
  })

  it('always ends in lowercase .jpg even when the source was .JPEG', () => {
    expect(lowresDestinationFor({ day: '2025-10-20', stem: 'DSC_1234' })).toMatch(/\.jpg$/)
  })
})

describe('DAY_SUBDIRS', () => {
  it('is the three directories the script created', () => {
    expect([...DAY_SUBDIRS]).toEqual(['RAW', 'JPG', 'JPG_lowres'])
  })
})
