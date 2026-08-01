import { describe, expect, it, vi } from 'vitest'
import { UNKNOWN_DAY } from '@shared/library'
import { readCaptureDays, type TagReader } from './exif'

function reader(tagsByPath: Record<string, unknown>): TagReader {
  return {
    read: vi.fn(async (path: string) => {
      if (!(path in tagsByPath)) throw new Error(`unreadable: ${path}`)
      return { DateTimeOriginal: tagsByPath[path] } as Awaited<ReturnType<TagReader['read']>>
    })
  } as unknown as TagReader
}

describe('readCaptureDays', () => {
  it('maps each path to its day bucket', async () => {
    const days = await readCaptureDays(
      ['/card/a.jpg', '/card/b.jpg'],
      reader({ '/card/a.jpg': '2025:10:20 10:00:00', '/card/b.jpg': '2025:10:21 10:00:00' })
    )

    expect(days.get('/card/a.jpg')).toBe('2025-10-20')
    expect(days.get('/card/b.jpg')).toBe('2025-10-21')
  })

  it('buckets a file with no date tag as unknown', async () => {
    const days = await readCaptureDays(['/card/a.jpg'], reader({ '/card/a.jpg': undefined }))
    expect(days.get('/card/a.jpg')).toBe(UNKNOWN_DAY)
  })

  it('buckets an unreadable file as unknown instead of failing the batch', async () => {
    const days = await readCaptureDays(
      ['/card/broken.jpg', '/card/ok.jpg'],
      reader({ '/card/ok.jpg': '2025:10:20 10:00:00' })
    )

    expect(days.get('/card/broken.jpg')).toBe(UNKNOWN_DAY)
    expect(days.get('/card/ok.jpg')).toBe('2025-10-20')
  })

  it('returns an empty map for an empty batch', async () => {
    await expect(readCaptureDays([], reader({}))).resolves.toEqual(new Map())
  })
})
