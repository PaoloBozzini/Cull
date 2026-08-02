import { mkdirSync, mkdtempSync, rmSync, unlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import sharp from 'sharp'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { openLibrary, type LibraryHandle } from '../library'
import type { TagReader } from './exif'
import { listDayDirectories, rescanLibrary } from './rescan'

const DAY = '2025-10-20'

let root: string
let library: LibraryHandle

function stubReader(): TagReader {
  return {
    read: vi.fn(async () => ({}) as Awaited<ReturnType<TagReader['read']>>)
  } as unknown as TagReader
}

function makeDay(day: string): void {
  for (const sub of ['JPG', 'RAW', 'JPG_lowres']) {
    mkdirSync(join(root, day, sub), { recursive: true })
  }
}

async function putJpg(day: string, name: string): Promise<void> {
  writeFileSync(
    join(root, day, 'JPG', name),
    await sharp({ create: { width: 800, height: 600, channels: 3, background: '#4488cc' } })
      .jpeg()
      .toBuffer()
  )
}

function putRaw(day: string, name: string): void {
  writeFileSync(join(root, day, 'RAW', name), 'raw bytes')
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'cull-rescan-'))
  makeDay(DAY)
  library = openLibrary(root)
})

afterEach(() => {
  library.close()
  rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
})

describe('listDayDirectories', () => {
  it('lists day folders in order', async () => {
    makeDay('2025-10-21')
    makeDay('sconosciuta')

    expect(await listDayDirectories(root)).toEqual(['2025-10-20', '2025-10-21', 'sconosciuta'])
  })

  // Selected/ is output. Treating it as a day would re-import the exports.
  it('excludes Selected', async () => {
    mkdirSync(join(root, 'Selected', 'JPG'), { recursive: true })
    expect(await listDayDirectories(root)).not.toContain('Selected')
  })

  it('excludes the .cull database directory and other dotfolders', async () => {
    mkdirSync(join(root, '.cull'), { recursive: true })
    mkdirSync(join(root, '.Trashes'), { recursive: true })

    const days = await listDayDirectories(root)
    expect(days).not.toContain('.cull')
    expect(days).not.toContain('.Trashes')
  })

  it('ignores loose files at the library root', async () => {
    writeFileSync(join(root, 'notes.txt'), 'x')
    expect(await listDayDirectories(root)).toEqual([DAY])
  })
})

describe('rescanLibrary', () => {
  it('is a no-op on an unchanged library', async () => {
    await putJpg(DAY, 'A.JPG')
    putRaw(DAY, 'A.NEF')
    await rescanLibrary(library, stubReader())

    const second = await rescanLibrary(library, stubReader())

    expect(second).toMatchObject({ lowresCreated: 0, nowMissing: 0, restored: 0, failures: [] })
    expect(library.listPhotos(DAY)).toHaveLength(1)
  })

  it('adopts a JPG dropped in by hand, with its proxy and its RAW', async () => {
    await putJpg(DAY, 'A.JPG')
    await rescanLibrary(library, stubReader())

    await putJpg(DAY, 'B.JPG')
    putRaw(DAY, 'B.NEF')
    const result = await rescanLibrary(library, stubReader())

    expect(result.registered).toBe(2)
    expect(result.lowresCreated).toBe(1)

    const adopted = library.listPhotos(DAY).find((photo) => photo.stem === 'B')
    expect(adopted?.rawPath).toBe(`${DAY}/RAW/B.NEF`)
    expect(adopted?.lowresPath).toBe(`${DAY}/JPG_lowres/B_lowres.jpg`)
  })

  it('adopts a whole day folder added by hand', async () => {
    await putJpg(DAY, 'A.JPG')
    await rescanLibrary(library, stubReader())

    makeDay('2025-10-21')
    await putJpg('2025-10-21', 'C.JPG')
    const result = await rescanLibrary(library, stubReader())

    expect(result.daysScanned).toBe(2)
    expect(library.listDays().map((day) => day.day)).toEqual(['2025-10-20', '2025-10-21'])
  })

  it('regenerates a proxy that was deleted, without re-importing the original', async () => {
    await putJpg(DAY, 'A.JPG')
    await rescanLibrary(library, stubReader())
    unlinkSync(join(root, DAY, 'JPG_lowres', 'A_lowres.jpg'))

    const result = await rescanLibrary(library, stubReader())

    expect(result.lowresCreated).toBe(1)
    expect(result.registered).toBe(1)
  })

  describe('a file that has disappeared', () => {
    it('is marked rather than deleted', async () => {
      await putJpg(DAY, 'A.JPG')
      await rescanLibrary(library, stubReader())
      unlinkSync(join(root, DAY, 'JPG', 'A.JPG'))

      const result = await rescanLibrary(library, stubReader())

      expect(result.nowMissing).toBe(1)
      const photo = library.listPhotos(DAY)[0]
      expect(photo).toBeDefined()
      expect(photo?.missingAt).not.toBe(null)
    })

    // The flags are the user's work. Losing them to an unplugged drive would
    // throw away a cull.
    it('keeps its flags', async () => {
      await putJpg(DAY, 'A.JPG')
      await rescanLibrary(library, stubReader())
      const id = library.listPhotos(DAY)[0]?.id as number
      library.setFlags(id, { pick: 'pick', rating: 5 })

      unlinkSync(join(root, DAY, 'JPG', 'A.JPG'))
      await rescanLibrary(library, stubReader())

      expect(library.getPhoto(id)?.flags).toMatchObject({ pick: 'pick', rating: 5 })
    })

    it('is not counted as missing twice', async () => {
      await putJpg(DAY, 'A.JPG')
      await rescanLibrary(library, stubReader())
      unlinkSync(join(root, DAY, 'JPG', 'A.JPG'))

      await rescanLibrary(library, stubReader())
      const third = await rescanLibrary(library, stubReader())

      expect(third.nowMissing).toBe(0)
    })

    it('is cleared when the file comes back, flags intact', async () => {
      await putJpg(DAY, 'A.JPG')
      await rescanLibrary(library, stubReader())
      const id = library.listPhotos(DAY)[0]?.id as number
      library.setFlags(id, { pick: 'pick' })

      unlinkSync(join(root, DAY, 'JPG', 'A.JPG'))
      await rescanLibrary(library, stubReader())

      await putJpg(DAY, 'A.JPG')
      const back = await rescanLibrary(library, stubReader())

      expect(library.getPhoto(id)?.missingAt).toBe(null)
      expect(library.getPhoto(id)?.flags.pick).toBe('pick')
      expect(back.restored).toBe(1)
      expect(back.nowMissing).toBe(0)
    })

    it('marks a photo whose whole day folder was removed', async () => {
      await putJpg(DAY, 'A.JPG')
      await rescanLibrary(library, stubReader())

      rmSync(join(root, DAY), { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
      const result = await rescanLibrary(library, stubReader())

      expect(result.daysScanned).toBe(0)
      expect(result.nowMissing).toBe(1)
      expect(library.listAllPhotos()).toHaveLength(1)
    })
  })

  it('never loses flags across a rescan', async () => {
    await putJpg(DAY, 'A.JPG')
    await putJpg(DAY, 'B.JPG')
    await rescanLibrary(library, stubReader())

    const photos = library.listPhotos(DAY)
    library.setFlags(photos[0]?.id as number, { pick: 'pick', rating: 4 })
    library.setFlags(photos[1]?.id as number, { pick: 'reject' })

    await rescanLibrary(library, stubReader())

    const after = library.listPhotos(DAY)
    expect(after[0]?.flags).toMatchObject({ pick: 'pick', rating: 4 })
    expect(after[1]?.flags).toMatchObject({ pick: 'reject' })
  })
})
