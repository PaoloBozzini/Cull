import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { PhotoInput } from '@shared/library'
import { thumbPathFor } from '@shared/thumbs'
import { openLibrary, type LibraryHandle } from './library'
import { trashRejects, type Trash } from './rejects'

let root: string
let lib: LibraryHandle

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'cull-test-'))
  lib = openLibrary(root)
})

afterEach(() => {
  lib.close()
  rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
})

function photo(overrides: Partial<PhotoInput> = {}): PhotoInput {
  const stem = overrides.stem ?? 'DSC_1234'
  return {
    day: '2025-10-20',
    stem,
    jpgPath: `2025-10-20/JPG/${stem}.jpg`,
    rawPath: `2025-10-20/RAW/${stem}.NEF`,
    lowresPath: `2025-10-20/JPG_lowres/${stem}_lowres.jpg`,
    width: 6000,
    height: 4000,
    exifJson: null,
    ...overrides
  }
}

function touch(relativePath: string): string {
  const absolute = join(root, relativePath)
  mkdirSync(dirname(absolute), { recursive: true })
  writeFileSync(absolute, 'x')
  return absolute
}

/** Records what was asked for instead of touching the real Trash. */
function recorder(): Trash & { taken: string[] } {
  const taken: string[] = []
  const trash = (path: string): Promise<void> => {
    taken.push(path)
    rmSync(path)
    return Promise.resolve()
  }
  return Object.assign(trash, { taken })
}

/** A rejected photo with all of its files on disk. */
function seedReject(stem: string): number {
  const input = photo({ stem })
  const id = lib.upsertPhoto(input)
  lib.setFlags(id, { pick: 'reject' })
  touch(input.jpgPath)
  if (input.rawPath) touch(input.rawPath)
  if (input.lowresPath) touch(input.lowresPath)
  touch(thumbPathFor(input.day, stem))
  return id
}

describe('trashRejects', () => {
  it('sends the JPG and the RAW to the Trash', async () => {
    seedReject('A')
    const trash = recorder()

    const summary = await trashRejects(lib, trash)

    expect(trash.taken).toEqual([
      join(root, '2025-10-20/JPG/A.jpg'),
      join(root, '2025-10-20/RAW/A.NEF')
    ])
    expect(summary).toMatchObject({ photos: 1, trashed: 2, alreadyGone: 0, failures: [] })
  })

  // The proxy and the thumbnail are derived, so a rescan makes them again.
  it('deletes the proxy and the thumbnail outright rather than trashing them', async () => {
    seedReject('A')
    const trash = recorder()

    await trashRejects(lib, trash)

    expect(existsSync(join(root, '2025-10-20/JPG_lowres/A_lowres.jpg'))).toBe(false)
    expect(existsSync(join(root, thumbPathFor('2025-10-20', 'A')))).toBe(false)
    expect(trash.taken).not.toContain(join(root, '2025-10-20/JPG_lowres/A_lowres.jpg'))
  })

  it('hides the photos it trashed', async () => {
    seedReject('A')
    lib.upsertPhoto(photo({ stem: 'KEPT' }))

    await trashRejects(lib, recorder())

    expect(lib.listPhotos('2025-10-20').map((p) => p.stem)).toEqual(['KEPT'])
  })

  it('leaves picked and unflagged photos alone', async () => {
    const picked = lib.upsertPhoto(photo({ stem: 'PICKED' }))
    lib.setFlags(picked, { pick: 'pick' })
    lib.upsertPhoto(photo({ stem: 'UNTOUCHED' }))
    touch('2025-10-20/JPG/PICKED.jpg')

    const summary = await trashRejects(lib, recorder())

    expect(summary.photos).toBe(0)
    expect(existsSync(join(root, '2025-10-20/JPG/PICKED.jpg'))).toBe(true)
  })

  it('hides a photo whose files are already gone, without trashing anything', async () => {
    const id = lib.upsertPhoto(photo({ stem: 'GONE' }))
    lib.setFlags(id, { pick: 'reject' })
    const trash = recorder()

    const summary = await trashRejects(lib, trash)

    expect(trash.taken).toEqual([])
    expect(summary).toMatchObject({ photos: 1, trashed: 0, alreadyGone: 1 })
    expect(lib.listPhotos('2025-10-20')).toEqual([])
  })

  it('trashes a photo that has no RAW', async () => {
    const input = photo({ stem: 'JPGONLY', rawPath: null })
    const id = lib.upsertPhoto(input)
    lib.setFlags(id, { pick: 'reject' })
    touch(input.jpgPath)

    const summary = await trashRejects(lib, recorder())

    expect(summary).toMatchObject({ photos: 1, trashed: 1 })
  })

  // A failure has to leave the row alone, or the photo would be hidden with
  // its files still on disk and no way back to it.
  it('keeps a photo whose files could not be trashed, and carries on', async () => {
    seedReject('A')
    seedReject('B')
    const failing: Trash = (path) =>
      path.includes('/A.') ? Promise.reject(new Error('locked')) : Promise.resolve()

    const summary = await trashRejects(lib, failing)

    expect(summary.photos).toBe(1)
    expect(summary.failures).toEqual([{ fileName: '2025-10-20/JPG/A.jpg', reason: 'locked' }])
    expect(lib.listPhotos('2025-10-20').map((p) => p.stem)).toEqual(['A'])
  })

  it('is a no-op on a library with no rejects', async () => {
    const trash = recorder()
    expect(await trashRejects(lib, trash)).toEqual({
      photos: 0,
      trashed: 0,
      alreadyGone: 0,
      failures: []
    })
    expect(trash.taken).toEqual([])
  })
})
