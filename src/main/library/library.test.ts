import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { PhotoInput } from '@shared/library'
import { LATEST_VERSION, openLibrary } from './index'
import { databasePath } from './paths'

let root: string

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'cull-test-'))
})

afterEach(() => {
  rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
})

function photo(overrides: Partial<PhotoInput> = {}): PhotoInput {
  return {
    day: '2025-10-20',
    stem: 'DSC_1234',
    jpgPath: '2025-10-20/JPG/DSC_1234.jpg',
    rawPath: '2025-10-20/RAW/DSC_1234.NEF',
    lowresPath: '2025-10-20/JPG_lowres/DSC_1234_lowres.jpg',
    width: 6000,
    height: 4000,
    exifJson: null,
    ...overrides
  }
}

describe('openLibrary', () => {
  it('creates .cull/cull.db at the latest schema version', () => {
    const lib = openLibrary(root)
    expect(lib.migrationsApplied).toBe(LATEST_VERSION)
    expect(existsSync(databasePath(root))).toBe(true)
    lib.close()
  })

  it('names the library after its folder', () => {
    const lib = openLibrary(root)
    expect(lib.name).toBe(basename(root))
    lib.close()
  })

  it('runs in WAL mode, so a cull write never blocks a grid read', () => {
    const lib = openLibrary(root)
    lib.upsertPhoto(photo())
    expect(readdirSync(join(root, '.cull'))).toContain('cull.db-wal')
    lib.close()
  })

  it('runs zero migrations when re-opening an existing library', () => {
    openLibrary(root).close()

    const reopened = openLibrary(root)
    expect(reopened.migrationsApplied).toBe(0)
    reopened.close()
  })

  it('keeps photos and flags across a re-open', () => {
    const first = openLibrary(root)
    const id = first.upsertPhoto(photo())
    first.setFlags(id, { pick: 'pick', rating: 4 })
    first.close()

    const second = openLibrary(root)
    expect(second.getPhoto(id)?.flags).toMatchObject({ pick: 'pick', rating: 4 })
    second.close()
  })
})

describe('upsertPhoto', () => {
  it('creates a default flags row', () => {
    const lib = openLibrary(root)
    const id = lib.upsertPhoto(photo())
    expect(lib.getPhoto(id)?.flags).toMatchObject({ pick: 'none', rating: 0, color: null })
    lib.close()
  })

  it('re-importing the same day and stem updates the row instead of duplicating it', () => {
    const lib = openLibrary(root)
    const first = lib.upsertPhoto(photo({ rawPath: null }))
    const second = lib.upsertPhoto(photo())

    expect(second).toBe(first)
    expect(lib.listPhotos('2025-10-20')).toHaveLength(1)
    expect(lib.getPhoto(first)?.rawPath).toBe('2025-10-20/RAW/DSC_1234.NEF')
    lib.close()
  })

  it('never resets an existing flag on re-import', () => {
    const lib = openLibrary(root)
    const id = lib.upsertPhoto(photo())
    lib.setFlags(id, { pick: 'pick', rating: 5 })

    lib.upsertPhoto(photo())

    expect(lib.getPhoto(id)?.flags).toMatchObject({ pick: 'pick', rating: 5 })
    lib.close()
  })

  it('treats the same stem on a different day as a different photo', () => {
    const lib = openLibrary(root)
    const a = lib.upsertPhoto(photo({ day: '2025-10-20' }))
    const b = lib.upsertPhoto(photo({ day: '2025-10-21' }))
    expect(a).not.toBe(b)
    lib.close()
  })
})

describe('setFlags', () => {
  it('leaves rating untouched when only pick is set', () => {
    const lib = openLibrary(root)
    const id = lib.upsertPhoto(photo())
    lib.setFlags(id, { rating: 3 })
    const flags = lib.setFlags(id, { pick: 'pick' })

    expect(flags).toMatchObject({ pick: 'pick', rating: 3 })
    lib.close()
  })

  it('is idempotent', () => {
    const lib = openLibrary(root)
    const id = lib.upsertPhoto(photo())
    lib.setFlags(id, { pick: 'pick' })
    expect(lib.setFlags(id, { pick: 'pick' }).pick).toBe('pick')
    lib.close()
  })

  it('clears a colour when explicitly given null', () => {
    const lib = openLibrary(root)
    const id = lib.upsertPhoto(photo())
    lib.setFlags(id, { color: 'red' })
    expect(lib.setFlags(id, { color: null }).color).toBe(null)
    lib.close()
  })

  it('rejects a rating outside 0-5', () => {
    const lib = openLibrary(root)
    const id = lib.upsertPhoto(photo())
    expect(() => lib.setFlags(id, { rating: 6 })).toThrow()
    lib.close()
  })

  it('rejects an unknown pick state', () => {
    const lib = openLibrary(root)
    const id = lib.upsertPhoto(photo())
    // @ts-expect-error deliberately outside PickState
    expect(() => lib.setFlags(id, { pick: 'maybe' })).toThrow()
    lib.close()
  })

  it('throws for a photo that does not exist', () => {
    const lib = openLibrary(root)
    expect(() => lib.setFlags(999, { pick: 'pick' })).toThrow(/No photo with id 999/)
    lib.close()
  })
})

describe('listDays', () => {
  it('derives the day tree from photos, with totals and pick counts', () => {
    const lib = openLibrary(root)
    const a = lib.upsertPhoto(photo({ day: '2025-10-20', stem: 'A' }))
    lib.upsertPhoto(photo({ day: '2025-10-20', stem: 'B' }))
    lib.upsertPhoto(photo({ day: '2025-10-21', stem: 'C' }))
    lib.setFlags(a, { pick: 'pick' })

    expect(lib.listDays()).toEqual([
      { day: '2025-10-20', total: 2, picks: 1 },
      { day: '2025-10-21', total: 1, picks: 0 }
    ])
    lib.close()
  })

  it('includes the sconosciuta bucket', () => {
    const lib = openLibrary(root)
    lib.upsertPhoto(photo({ day: 'sconosciuta', stem: 'X' }))
    expect(lib.listDays().map((d) => d.day)).toContain('sconosciuta')
    lib.close()
  })
})

describe('listPhotos filters', () => {
  function seed(): ReturnType<typeof openLibrary> {
    const lib = openLibrary(root)
    const picked = lib.upsertPhoto(photo({ stem: 'PICKED' }))
    const rejected = lib.upsertPhoto(photo({ stem: 'REJECTED' }))
    const rated = lib.upsertPhoto(photo({ stem: 'RATED3' }))
    lib.upsertPhoto(photo({ stem: 'UNTOUCHED' }))

    lib.setFlags(picked, { pick: 'pick' })
    lib.setFlags(rejected, { pick: 'reject' })
    lib.setFlags(rated, { rating: 3 })
    return lib
  }

  it('returns everything by default', () => {
    const lib = seed()
    expect(lib.listPhotos('2025-10-20')).toHaveLength(4)
    lib.close()
  })

  it('filters picks', () => {
    const lib = seed()
    expect(lib.listPhotos('2025-10-20', { kind: 'picks' }).map((p) => p.stem)).toEqual(['PICKED'])
    lib.close()
  })

  it('filters rejects', () => {
    const lib = seed()
    expect(lib.listPhotos('2025-10-20', { kind: 'rejects' }).map((p) => p.stem)).toEqual([
      'REJECTED'
    ])
    lib.close()
  })

  it('treats unflagged as no pick and no rating', () => {
    const lib = seed()
    expect(lib.listPhotos('2025-10-20', { kind: 'unflagged' }).map((p) => p.stem)).toEqual([
      'UNTOUCHED'
    ])
    lib.close()
  })

  it('rating >= 3 matches 3, 4 and 5 but not 2', () => {
    const lib = openLibrary(root)
    for (const rating of [2, 3, 4, 5]) {
      const id = lib.upsertPhoto(photo({ stem: `R${rating}` }))
      lib.setFlags(id, { rating })
    }

    expect(lib.listPhotos('2025-10-20', { kind: 'rating', min: 3 }).map((p) => p.stem)).toEqual([
      'R3',
      'R4',
      'R5'
    ])
    lib.close()
  })

  describe('colour labels', () => {
    it('filters by colour', () => {
      const lib = openLibrary(root)
      const red = lib.upsertPhoto(photo({ stem: 'RED' }))
      const blue = lib.upsertPhoto(photo({ stem: 'BLUE' }))
      lib.upsertPhoto(photo({ stem: 'PLAIN' }))
      lib.setFlags(red, { color: 'red' })
      lib.setFlags(blue, { color: 'blue' })

      expect(
        lib.listPhotos('2025-10-20', { kind: 'color', color: 'red' }).map((p) => p.stem)
      ).toEqual(['RED'])
      lib.close()
    })

    it('survives a re-open', () => {
      const first = openLibrary(root)
      const id = first.upsertPhoto(photo())
      first.setFlags(id, { color: 'green' })
      first.close()

      const second = openLibrary(root)
      expect(second.getPhoto(id)?.flags.color).toBe('green')
      second.close()
    })

    it('is independent of pick and rating', () => {
      const lib = openLibrary(root)
      const id = lib.upsertPhoto(photo())
      lib.setFlags(id, { pick: 'pick', rating: 4 })
      lib.setFlags(id, { color: 'yellow' })

      expect(lib.getPhoto(id)?.flags).toMatchObject({
        pick: 'pick',
        rating: 4,
        color: 'yellow'
      })
      lib.close()
    })

    // Unflagged means untouched, so a colour alone keeps a photo out of it.
    it('keeps a coloured photo out of the unflagged filter', () => {
      const lib = openLibrary(root)
      const id = lib.upsertPhoto(photo({ stem: 'COLOURED' }))
      lib.upsertPhoto(photo({ stem: 'UNTOUCHED' }))
      lib.setFlags(id, { color: 'red' })

      expect(lib.listPhotos('2025-10-20', { kind: 'unflagged' }).map((p) => p.stem)).toEqual([
        'UNTOUCHED'
      ])
      lib.close()
    })
  })

  it('does not leak photos from another day', () => {
    const lib = seed()
    lib.upsertPhoto(photo({ day: '2025-10-21', stem: 'OTHER' }))
    expect(lib.listPhotos('2025-10-20').map((p) => p.stem)).not.toContain('OTHER')
    lib.close()
  })
})

describe('tags', () => {
  it('adds tags and reads them back with the photo', () => {
    const lib = openLibrary(root)
    const id = lib.upsertPhoto(photo())

    expect(lib.addTags(id, ['portrait', 'studio'])).toEqual(['portrait', 'studio'])
    expect(lib.getPhoto(id)?.tags).toEqual(['portrait', 'studio'])
    lib.close()
  })

  it('carries tags on every photo in a listing', () => {
    const lib = openLibrary(root)
    const tagged = lib.upsertPhoto(photo({ stem: 'A' }))
    lib.upsertPhoto(photo({ stem: 'B' }))
    lib.addTags(tagged, ['portrait'])

    expect(lib.listPhotos('2025-10-20').map((p) => p.tags)).toEqual([['portrait'], []])
    lib.close()
  })

  // Otherwise a library ends up holding three spellings of one word.
  it('treats a tag in another case as the same tag', () => {
    const lib = openLibrary(root)
    const id = lib.upsertPhoto(photo())
    lib.addTags(id, ['Portrait'])

    expect(lib.addTags(id, ['portrait'])).toEqual(['Portrait'])
    lib.close()
  })

  it('adding the same tag twice is not an error', () => {
    const lib = openLibrary(root)
    const id = lib.upsertPhoto(photo())
    lib.addTags(id, ['portrait'])
    expect(() => lib.addTags(id, ['portrait'])).not.toThrow()
    lib.close()
  })

  it('normalises a tag on the way in', () => {
    const lib = openLibrary(root)
    const id = lib.upsertPhoto(photo())
    expect(lib.addTags(id, ['  golden   hour  '])).toEqual(['golden hour'])
    lib.close()
  })

  it('drops a tag that normalises to nothing', () => {
    const lib = openLibrary(root)
    const id = lib.upsertPhoto(photo())
    expect(lib.addTags(id, ['   ', ',', 'real'])).toEqual(['real'])
    lib.close()
  })

  it('removes a tag from one photo only', () => {
    const lib = openLibrary(root)
    const first = lib.upsertPhoto(photo({ stem: 'A' }))
    const second = lib.upsertPhoto(photo({ stem: 'B' }))
    lib.addTags(first, ['portrait'])
    lib.addTags(second, ['portrait'])

    expect(lib.removeTag(first, 'portrait')).toEqual([])
    expect(lib.getPhoto(second)?.tags).toEqual(['portrait'])
    lib.close()
  })

  it('lists every tag in the library once, for completion', () => {
    const lib = openLibrary(root)
    const first = lib.upsertPhoto(photo({ stem: 'A' }))
    const second = lib.upsertPhoto(photo({ stem: 'B' }))
    lib.addTags(first, ['portrait', 'studio'])
    lib.addTags(second, ['portrait'])

    expect(lib.listTags()).toEqual(['portrait', 'studio'])
    lib.close()
  })

  it('survives a re-open — the tag is in the library, not the session', () => {
    const first = openLibrary(root)
    const id = first.upsertPhoto(photo())
    first.addTags(id, ['portrait'])
    first.close()

    const second = openLibrary(root)
    expect(second.getPhoto(id)?.tags).toEqual(['portrait'])
    second.close()
  })

  // Re-registering happens on every rescan; it must not wipe the tags.
  it('keeps tags across a re-import of the same photo', () => {
    const lib = openLibrary(root)
    const id = lib.upsertPhoto(photo())
    lib.addTags(id, ['portrait'])

    lib.upsertPhoto(photo())

    expect(lib.getPhoto(id)?.tags).toEqual(['portrait'])
    lib.close()
  })
})

/**
 * The mark that survives a crash. Null means the database holds metadata the
 * file may not, so the photo is written again next time the library opens.
 */
describe('pending metadata', () => {
  it('has nothing pending for a photo that was just imported', () => {
    const lib = openLibrary(root)
    lib.upsertPhoto(photo())
    expect(lib.listPendingMetadata()).toEqual([])
    lib.close()
  })

  it('is pending after a tag is added', () => {
    const lib = openLibrary(root)
    const id = lib.upsertPhoto(photo())
    lib.addTags(id, ['portrait'])

    expect(lib.listPendingMetadata()).toEqual([id])
    lib.close()
  })

  it('is pending after a tag is removed', () => {
    const lib = openLibrary(root)
    const id = lib.upsertPhoto(photo())
    lib.addTags(id, ['portrait'])
    lib.markMetadataWritten(id, '2025-10-22T00:00:00.000Z')

    lib.removeTag(id, 'portrait')

    expect(lib.listPendingMetadata()).toEqual([id])
    lib.close()
  })

  it('is pending after a rating or colour change', () => {
    const lib = openLibrary(root)
    const id = lib.upsertPhoto(photo())
    lib.markMetadataWritten(id, '2025-10-22T00:00:00.000Z')

    lib.setFlags(id, { rating: 4 })

    expect(lib.listPendingMetadata()).toEqual([id])
    lib.close()
  })

  it('is settled once the write is recorded', () => {
    const lib = openLibrary(root)
    const id = lib.upsertPhoto(photo())
    lib.addTags(id, ['portrait'])

    lib.markMetadataWritten(id, '2025-10-22T00:00:00.000Z')

    expect(lib.listPendingMetadata()).toEqual([])
    lib.close()
  })

  // The point of the whole mechanism: it is in the database, not in memory.
  it('is still pending after the library is closed and re-opened', () => {
    const first = openLibrary(root)
    const id = first.upsertPhoto(photo())
    first.addTags(id, ['portrait'])
    first.close()

    const second = openLibrary(root)
    expect(second.listPendingMetadata()).toEqual([id])
    second.close()
  })

  // Re-adopting keywords a file already has changes nothing, so it must not
  // queue a rewrite of every photo in the library on every rescan.
  it('stays settled when a tag is re-added that is already there', () => {
    const lib = openLibrary(root)
    const id = lib.upsertPhoto(photo())
    lib.addTags(id, ['portrait'])
    lib.markMetadataWritten(id, '2025-10-22T00:00:00.000Z')

    lib.addTags(id, ['portrait'])

    expect(lib.listPendingMetadata()).toEqual([])
    lib.close()
  })

  it('stays settled when removing a tag the photo does not have', () => {
    const lib = openLibrary(root)
    const id = lib.upsertPhoto(photo())
    lib.markMetadataWritten(id, '2025-10-22T00:00:00.000Z')

    lib.removeTag(id, 'never-had-it')

    expect(lib.listPendingMetadata()).toEqual([])
    lib.close()
  })

  // Its files are in the Trash; there is nothing left to write into.
  it('leaves out a photo that has been trashed', () => {
    const lib = openLibrary(root)
    const id = lib.upsertPhoto(photo())
    lib.addTags(id, ['portrait'])
    lib.setDeleted(id, '2025-10-22T00:00:00.000Z')

    expect(lib.listPendingMetadata()).toEqual([])
    lib.close()
  })

  it('re-registering a photo does not claim its file is up to date', () => {
    const lib = openLibrary(root)
    const id = lib.upsertPhoto(photo())
    lib.addTags(id, ['portrait'])

    // What a rescan does.
    lib.upsertPhoto(photo())

    expect(lib.listPendingMetadata()).toEqual([id])
    lib.close()
  })
})

describe('listRejected', () => {
  it('collects the rejects of every day, and nothing else', () => {
    const lib = openLibrary(root)
    const first = lib.upsertPhoto(photo({ day: '2025-10-20', stem: 'A' }))
    const second = lib.upsertPhoto(photo({ day: '2025-10-21', stem: 'B' }))
    const picked = lib.upsertPhoto(photo({ day: '2025-10-21', stem: 'C' }))
    lib.setFlags(first, { pick: 'reject' })
    lib.setFlags(second, { pick: 'reject' })
    lib.setFlags(picked, { pick: 'pick' })

    expect(lib.listRejected().map((p) => p.stem)).toEqual(['A', 'B'])
    lib.close()
  })

  it('does not offer the same photo twice once it has been trashed', () => {
    const lib = openLibrary(root)
    const id = lib.upsertPhoto(photo())
    lib.setFlags(id, { pick: 'reject' })
    lib.setDeleted(id, '2025-10-22T00:00:00.000Z')

    expect(lib.listRejected()).toEqual([])
    lib.close()
  })
})

describe('setDeleted', () => {
  function rejectAndDelete(lib: ReturnType<typeof openLibrary>): number {
    const id = lib.upsertPhoto(photo())
    lib.setFlags(id, { pick: 'reject', rating: 2 })
    lib.setDeleted(id, '2025-10-22T00:00:00.000Z')
    return id
  }

  it('hides the photo from the day it was in', () => {
    const lib = openLibrary(root)
    rejectAndDelete(lib)
    expect(lib.listPhotos('2025-10-20')).toEqual([])
    lib.close()
  })

  it('takes the photo out of the day counts', () => {
    const lib = openLibrary(root)
    lib.upsertPhoto(photo({ stem: 'KEPT' }))
    rejectAndDelete(lib)

    expect(lib.listDays()).toEqual([{ day: '2025-10-20', total: 1, picks: 0 }])
    lib.close()
  })

  // A rescan reconciles listAllPhotos against the disk; a trashed photo is
  // meant to be gone, so it must not come back marked missing.
  it('keeps the photo out of listAllPhotos', () => {
    const lib = openLibrary(root)
    rejectAndDelete(lib)
    expect(lib.listAllPhotos()).toEqual([])
    lib.close()
  })

  it('leaves the flags alone, so restoring the file restores the cull', () => {
    const lib = openLibrary(root)
    const id = rejectAndDelete(lib)
    expect(lib.getPhoto(id)?.flags).toMatchObject({ pick: 'reject', rating: 2 })
    lib.close()
  })

  it('is undone by re-registering the photo, which is what a rescan does', () => {
    const lib = openLibrary(root)
    const id = rejectAndDelete(lib)

    lib.upsertPhoto(photo())

    expect(lib.getPhoto(id)?.deletedAt).toBe(null)
    expect(lib.listPhotos('2025-10-20').map((p) => p.stem)).toEqual(['DSC_1234'])
    lib.close()
  })
})
