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
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { transferFile } from './transfer'

let dir: string
let src: string
let dest: string

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'cull-transfer-'))
  src = join(dir, 'src.jpg')
  dest = join(dir, 'dest.jpg')
})

afterEach(() => {
  rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
})

describe('transferFile in copy mode', () => {
  it('copies the file and leaves the source alone', async () => {
    writeFileSync(src, 'pixels')

    await expect(transferFile(src, dest, 'copy')).resolves.toBe('transferred')
    expect(readFileSync(dest, 'utf8')).toBe('pixels')
    expect(existsSync(src)).toBe(true)
  })

  // `mv` preserved timestamps; copyFile does not, so we restore them.
  it('preserves the modification time', async () => {
    writeFileSync(src, 'pixels')
    const when = new Date('2025-10-20T14:03:11.000Z')
    utimesSync(src, when, when)

    await transferFile(src, dest, 'copy')

    expect(statSync(dest).mtime.getTime()).toBe(when.getTime())
  })

  it('skips rather than overwriting an existing destination', async () => {
    writeFileSync(src, 'new')
    writeFileSync(dest, 'already here')

    await expect(transferFile(src, dest, 'copy')).resolves.toBe('skipped')
    expect(readFileSync(dest, 'utf8')).toBe('already here')
    expect(existsSync(src)).toBe(true)
  })
})

describe('transferFile in move mode', () => {
  it('moves the file and removes the source', async () => {
    writeFileSync(src, 'pixels')

    await expect(transferFile(src, dest, 'move')).resolves.toBe('transferred')
    expect(readFileSync(dest, 'utf8')).toBe('pixels')
    expect(existsSync(src)).toBe(false)
  })

  // rename() replaces its destination silently, so move is built on link().
  it('skips an existing destination and leaves the source in place', async () => {
    writeFileSync(src, 'new')
    writeFileSync(dest, 'already here')

    await expect(transferFile(src, dest, 'move')).resolves.toBe('skipped')
    expect(readFileSync(dest, 'utf8')).toBe('already here')
    expect(existsSync(src)).toBe(true)
  })
})

describe('transferFile failures', () => {
  it('propagates a missing source rather than reporting a skip', async () => {
    await expect(transferFile(join(dir, 'nope.jpg'), dest, 'copy')).rejects.toThrow()
  })

  it('propagates a missing destination directory', async () => {
    writeFileSync(src, 'pixels')
    await expect(transferFile(src, join(dir, 'missing', 'dest.jpg'), 'copy')).rejects.toThrow()
  })
})
