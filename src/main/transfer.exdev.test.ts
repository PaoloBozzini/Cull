import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * A card and a library are on different volumes essentially always, so the
 * cross-device path is the *normal* one for a real import — but a test cannot
 * mount a second volume. Forcing link() to fail the way a cross-device or
 * FAT-formatted card makes it fail is the closest honest stand-in.
 */
vi.mock('node:fs/promises', async () => {
  const actual = await vi.importActual<typeof import('node:fs/promises')>('node:fs/promises')
  return {
    ...actual,
    link: vi.fn(async () => {
      const error: NodeJS.ErrnoException = new Error('cross-device link not permitted')
      error.code = 'EXDEV'
      throw error
    })
  }
})

const { transferFile } = await import('./transfer')

let dir: string
let src: string
let dest: string

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'cull-exdev-'))
  src = join(dir, 'src.jpg')
  dest = join(dir, 'dest.jpg')
})

afterEach(() => {
  rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
})

describe('move across a device boundary', () => {
  it('falls back to copy and unlink, as mv did', async () => {
    writeFileSync(src, 'pixels')

    await expect(transferFile(src, dest, 'move')).resolves.toBe('transferred')
    expect(readFileSync(dest, 'utf8')).toBe('pixels')
    expect(existsSync(src)).toBe(false)
  })

  it('preserves the modification time through the fallback', async () => {
    writeFileSync(src, 'pixels')
    const when = new Date('2025-10-20T14:03:11.000Z')
    utimesSync(src, when, when)

    await transferFile(src, dest, 'move')

    expect(statSync(dest).mtime.getTime()).toBe(when.getTime())
  })

  it('still refuses to overwrite, and keeps the source', async () => {
    writeFileSync(src, 'new')
    writeFileSync(dest, 'already here')

    await expect(transferFile(src, dest, 'move')).resolves.toBe('skipped')
    expect(readFileSync(dest, 'utf8')).toBe('already here')
    expect(existsSync(src)).toBe(true)
  })
})
