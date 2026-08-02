import { describe, expect, it } from 'vitest'
import { findRawFor } from './pairing'

/**
 * Encodes reference/sync_selected.sh:74-80 — the RAW lookup, which ran under
 * `shopt -s nullglob nocaseglob` (line 39) and tried RAW_EXTS in order (line 30).
 */

describe('findRawFor', () => {
  it('matches a RAW with the same stem', () => {
    expect(findRawFor('DSC_1234', ['DSC_1234.NEF', 'DSC_9999.NEF'])).toBe('DSC_1234.NEF')
  })

  // The script's globs ran under nocaseglob, so both halves match either case.
  it('matches a differently cased stem', () => {
    expect(findRawFor('DSC_1234', ['dsc_1234.nef'])).toBe('dsc_1234.nef')
  })

  it('matches a differently cased extension', () => {
    expect(findRawFor('DSC_1234', ['DSC_1234.nef'])).toBe('DSC_1234.nef')
  })

  it.each(['DSC_1234.NEF', 'DSC_1234.CR2', 'DSC_1234.ARW', 'DSC_1234.RAF'])(
    'accepts %s',
    (fileName) => {
      expect(findRawFor('DSC_1234', [fileName])).toBe(fileName)
    }
  )

  it('ignores extensions outside the script list', () => {
    expect(findRawFor('DSC_1234', ['DSC_1234.dng', 'DSC_1234.orf'])).toBe(null)
  })

  it('does not match a stem that merely starts the same', () => {
    expect(findRawFor('DSC_1234', ['DSC_12345.NEF'])).toBe(null)
  })

  it('ignores an extensionless entry in the RAW directory', () => {
    expect(findRawFor('DSC_1234', ['DSC_1234', 'README'])).toBe(null)
  })

  it('returns null when there is no RAW at all', () => {
    expect(findRawFor('DSC_1234', [])).toBe(null)
  })

  // The script looped RAW_EXTS in order and took the first hit, so a stem with
  // two RAWs must resolve the same way it did.
  it('prefers the earlier extension in the script order', () => {
    expect(findRawFor('DSC_1234', ['DSC_1234.RAF', 'DSC_1234.NEF'])).toBe('DSC_1234.NEF')
    expect(findRawFor('DSC_1234', ['DSC_1234.ARW', 'DSC_1234.CR2'])).toBe('DSC_1234.CR2')
  })
})
