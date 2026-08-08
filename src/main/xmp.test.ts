import { describe, expect, it, vi } from 'vitest'
import type { PhotoWithFlags } from '@shared/library'
import { keywordsFrom, sidecarFor, tagsToWrite, writePhotoMetadata } from './xmp'

function photo(overrides: Partial<PhotoWithFlags> = {}): PhotoWithFlags {
  return {
    id: 1,
    day: '2025-10-20',
    stem: 'DSC_1234',
    jpgPath: '2025-10-20/JPG/DSC_1234.jpg',
    rawPath: '2025-10-20/RAW/DSC_1234.NEF',
    lowresPath: null,
    width: null,
    height: null,
    exifJson: null,
    importedAt: 'then',
    missingAt: null,
    deletedAt: null,
    tags: ['portrait', 'golden hour'],
    flags: { pick: 'pick', rating: 4, color: 'red', updatedAt: 'then' },
    ...overrides
  }
}

describe('tagsToWrite', () => {
  it('writes tags to both the XMP and the legacy IPTC field', () => {
    expect(tagsToWrite(photo(), true)).toMatchObject({
      'XMP-dc:Subject': ['portrait', 'golden hour'],
      'IPTC:Keywords': ['portrait', 'golden hour']
    })
  })

  /**
   * Every field is group-qualified for a reason: writing plain `Subject` and
   * plain `Keywords` together makes exiftool append to one list twice, and the
   * photo comes back tagged "portrait, portrait". Verified against the real
   * exiftool; this is the guard against someone simplifying it back.
   */
  it('names the group on every field it writes', () => {
    for (const field of Object.keys(tagsToWrite(photo(), true))) {
      expect(field).toMatch(/^(XMP|IPTC)/)
    }
  })

  // An XMP sidecar cannot hold IPTC, so the RAW's copy is XMP only.
  it('leaves IPTC out when it is not writing a JPG', () => {
    expect(tagsToWrite(photo(), false)).not.toHaveProperty('IPTC:Keywords')
    expect(tagsToWrite(photo(), false)).toHaveProperty('XMP-dc:Subject')
  })

  // Lightroom capitalises its labels; matching it is what makes a cull open
  // there already labelled.
  it('capitalises the colour label', () => {
    expect(tagsToWrite(photo(), true)['XMP:Label']).toBe('Red')
  })

  it('writes an empty label when there is no colour', () => {
    const flags = { pick: 'none' as const, rating: 0, color: null, updatedAt: 'then' }
    expect(tagsToWrite(photo({ flags }), true)['XMP:Label']).toBe('')
  })

  it('carries the rating across', () => {
    expect(tagsToWrite(photo(), true)['XMP:Rating']).toBe(4)
  })

  // Removing the last tag has to reach the file, or the file keeps a keyword
  // the library no longer has.
  it('writes an empty list when the last tag is removed', () => {
    expect(tagsToWrite(photo({ tags: [] }), true)).toMatchObject({
      'XMP-dc:Subject': [],
      'IPTC:Keywords': []
    })
  })
})

describe('sidecarFor', () => {
  it('replaces the extension rather than appending to it', () => {
    expect(sidecarFor('/lib/2025-10-20/RAW/DSC_1234.NEF')).toBe('/lib/2025-10-20/RAW/DSC_1234.xmp')
  })

  it('appends when the file has no extension', () => {
    expect(sidecarFor('/lib/RAW/DSC_1234')).toBe('/lib/RAW/DSC_1234.xmp')
  })

  // A dot in a directory name is not an extension.
  it('is not fooled by a dot earlier in the path', () => {
    expect(sidecarFor('/lib/my.photos/RAW/DSC_1234')).toBe('/lib/my.photos/RAW/DSC_1234.xmp')
  })
})

describe('writePhotoMetadata', () => {
  it('writes the JPG in place and the RAW to a sidecar', async () => {
    const write = vi.fn().mockResolvedValue({ created: 0, updated: 1, unchanged: 0 })

    const written = await writePhotoMetadata(
      photo(),
      { jpg: '/lib/JPG/DSC_1234.jpg', raw: '/lib/RAW/DSC_1234.NEF' },
      { write }
    )

    expect(written).toEqual(['/lib/JPG/DSC_1234.jpg', '/lib/RAW/DSC_1234.xmp'])
    expect(write.mock.calls[1]?.[0]).toBe('/lib/RAW/DSC_1234.xmp')
    expect(write.mock.calls[1]?.[1]).not.toHaveProperty('IPTC:Keywords')
  })

  // Without it, exiftool leaves a _original copy of every JPG in the library.
  it('overwrites in place rather than leaving a backup copy', async () => {
    const write = vi.fn().mockResolvedValue({ created: 0, updated: 1, unchanged: 0 })

    await writePhotoMetadata(photo(), { jpg: '/lib/a.jpg', raw: null }, { write })

    expect(write).toHaveBeenCalledWith('/lib/a.jpg', expect.anything(), {
      writeArgs: ['-overwrite_original']
    })
  })

  it('writes only the JPG when there is no RAW', async () => {
    const write = vi.fn().mockResolvedValue({ created: 0, updated: 1, unchanged: 0 })

    expect(await writePhotoMetadata(photo(), { jpg: '/lib/a.jpg', raw: null }, { write })).toEqual([
      '/lib/a.jpg'
    ])
    expect(write).toHaveBeenCalledTimes(1)
  })
})

describe('keywordsFrom', () => {
  it('reads the XMP field', () => {
    expect(keywordsFrom({ Subject: ['portrait', 'studio'] })).toEqual(['portrait', 'studio'])
  })

  // exiftool hands back a bare string when a file has exactly one keyword.
  it('accepts a single keyword that is not in a list', () => {
    expect(keywordsFrom({ Subject: 'portrait' })).toEqual(['portrait'])
  })

  it('falls back to the legacy IPTC field', () => {
    expect(keywordsFrom({ Keywords: ['vintage'] })).toEqual(['vintage'])
  })

  it('merges the two fields without repeating a tag', () => {
    expect(keywordsFrom({ Subject: ['portrait'], Keywords: ['Portrait', 'studio'] })).toEqual([
      'portrait',
      'studio'
    ])
  })

  it('is empty for a file with no keywords', () => {
    expect(keywordsFrom({})).toEqual([])
  })
})
