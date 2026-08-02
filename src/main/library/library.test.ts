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
