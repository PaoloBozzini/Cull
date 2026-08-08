import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ImportFailure } from '@shared/import'
import type { PhotoInput } from '@shared/library'
import { openLibrary, type LibraryHandle } from './library'
import { createMetadataQueue } from './metadata'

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

function photo(stem = 'DSC_1234'): PhotoInput {
  return {
    day: '2025-10-20',
    stem,
    jpgPath: `2025-10-20/JPG/${stem}.jpg`,
    rawPath: null,
    lowresPath: null,
    width: null,
    height: null,
    exifJson: null
  }
}

function queueWith(write = vi.fn().mockResolvedValue({})) {
  const failures: ImportFailure[] = []
  const queue = createMetadataQueue({
    library: () => lib,
    tool: { write },
    onError: (failure) => failures.push(failure),
    delayMs: 5
  })
  return { queue, write, failures }
}

describe('createMetadataQueue', () => {
  it('writes a marked photo', async () => {
    const id = lib.upsertPhoto(photo())
    lib.addTags(id, ['portrait'])
    const { queue, write } = queueWith()

    queue.mark(id)
    await queue.flush()

    expect(write).toHaveBeenCalledTimes(1)
    expect(write.mock.calls[0]?.[1]).toMatchObject({ 'XMP-dc:Subject': ['portrait'] })
  })

  // The whole reason the queue exists: tagging fast must not mean writing the
  // same file three times.
  it('coalesces repeated marks on one photo into a single write', async () => {
    const id = lib.upsertPhoto(photo())
    const { queue, write } = queueWith()

    queue.mark(id)
    queue.mark(id)
    queue.mark(id)
    await queue.flush()

    expect(write).toHaveBeenCalledTimes(1)
  })

  it('writes each marked photo once', async () => {
    const first = lib.upsertPhoto(photo('A'))
    const second = lib.upsertPhoto(photo('B'))
    const { queue, write } = queueWith()

    queue.mark(first)
    queue.mark(second)
    await queue.flush()

    expect(write).toHaveBeenCalledTimes(2)
  })

  it('reaches the file on its own, without a flush', async () => {
    const id = lib.upsertPhoto(photo())
    const { queue, write } = queueWith()

    queue.mark(id)
    await vi.waitFor(() => expect(write).toHaveBeenCalledTimes(1))
  })

  it('reports a failure instead of throwing, and carries on', async () => {
    const first = lib.upsertPhoto(photo('A'))
    const second = lib.upsertPhoto(photo('B'))
    const write = vi.fn().mockRejectedValueOnce(new Error('read-only volume')).mockResolvedValue({})
    const { queue, failures } = queueWith(write)

    queue.mark(first)
    queue.mark(second)
    await queue.flush()

    expect(failures).toEqual([{ fileName: '2025-10-20/JPG/A.jpg', reason: 'read-only volume' }])
    expect(write).toHaveBeenCalledTimes(2)
  })

  it('skips a photo trashed before the write landed', async () => {
    const id = lib.upsertPhoto(photo())
    const { queue, write } = queueWith()

    queue.mark(id)
    lib.setDeleted(id, '2025-10-22T00:00:00.000Z')
    await queue.flush()

    expect(write).not.toHaveBeenCalled()
  })

  it('does nothing when there is nothing pending', async () => {
    const { queue, write } = queueWith()
    await queue.flush()
    expect(write).not.toHaveBeenCalled()
  })

  it('writes nothing once the library is closed under it', async () => {
    const id = lib.upsertPhoto(photo())
    const write = vi.fn().mockResolvedValue({})
    const queue = createMetadataQueue({
      library: () => null,
      tool: { write },
      onError: () => undefined,
      delayMs: 5
    })

    queue.mark(id)
    await queue.flush()

    expect(write).not.toHaveBeenCalled()
  })

  it('records the write, so the photo is not written again next session', async () => {
    const id = lib.upsertPhoto(photo())
    lib.addTags(id, ['portrait'])
    const { queue } = queueWith()

    expect(lib.listPendingMetadata()).toEqual([id])
    queue.mark(id)
    await queue.flush()

    expect(lib.listPendingMetadata()).toEqual([])
  })

  // A photo left pending is what makes the write survive a crash: it is
  // picked up again the next time the library opens.
  it('leaves the photo pending when the write failed', async () => {
    const id = lib.upsertPhoto(photo())
    lib.addTags(id, ['portrait'])
    const { queue } = queueWith(vi.fn().mockRejectedValue(new Error('read-only volume')))

    queue.mark(id)
    await queue.flush()

    expect(lib.listPendingMetadata()).toEqual([id])
  })

  /**
   * A drain can find its library closed under it — an abandoned queue whose
   * timer fires after a library switch. better-sqlite3 throws on a closed
   * connection, and that throw escaping the drain used to leave the promise
   * chain rejected, which skipped every drain after it: the queue went quietly
   * dead and nothing was written for the rest of the session.
   */
  it('survives its library being closed under it, and keeps working after', async () => {
    const id = lib.upsertPhoto(photo())
    const write = vi.fn().mockResolvedValue({})
    const failures: ImportFailure[] = []
    let handle: LibraryHandle | null = lib
    const queue = createMetadataQueue({
      library: () => handle,
      tool: { write },
      onError: (failure) => failures.push(failure),
      delayMs: 5
    })

    const closed = openLibrary(join(root, 'other'))
    closed.close()
    handle = closed

    queue.mark(id)
    await queue.flush()

    expect(failures).toHaveLength(1)
    expect(write).not.toHaveBeenCalled()

    // The queue has to still be alive.
    handle = lib
    queue.mark(id)
    await queue.flush()

    expect(write).toHaveBeenCalledTimes(1)
  })

  it('writes a second round of changes made after the first flush', async () => {
    const id = lib.upsertPhoto(photo())
    const { queue, write } = queueWith()

    queue.mark(id)
    await queue.flush()
    queue.mark(id)
    await queue.flush()

    expect(write).toHaveBeenCalledTimes(2)
  })
})
