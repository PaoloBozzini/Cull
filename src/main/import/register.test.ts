import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import sharp from 'sharp'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PhotoExif } from '@shared/library'
import { openLibrary, type LibraryHandle } from '../library'
import type { TagReader } from './exif'
import { registerDay, registerDays } from './register'

const DAY = '2025-10-20'

let root: string
let library: LibraryHandle

/** Returns fixed tags for any file — the exiftool path itself is covered elsewhere. */
function stubReader(tags: Record<string, unknown> = {}): TagReader {
  return {
    read: vi.fn(async () => tags as Awaited<ReturnType<TagReader['read']>>)
  } as unknown as TagReader
}

async function putJpg(name: string, width = 2400, height = 1600): Promise<void> {
  writeFileSync(
    join(root, DAY, 'JPG', name),
    await sharp({ create: { width, height, channels: 3, background: '#4488cc' } })
      .jpeg()
      .toBuffer()
  )
}

function putRaw(name: string): void {
  writeFileSync(join(root, DAY, 'RAW', name), 'raw bytes')
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'cull-register-'))
  for (const sub of ['JPG', 'RAW', 'JPG_lowres']) {
    mkdirSync(join(root, DAY, sub), { recursive: true })
  }
  library = openLibrary(root)
})

afterEach(() => {
  library.close()
  rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
})

describe('registerDay', () => {
  it('records a photo with its RAW and proxy', async () => {
    await putJpg('DSC_0001.JPG')
    putRaw('DSC_0001.NEF')

    const result = await registerDay(library, DAY, stubReader())

    expect(result).toMatchObject({ registered: 1, lowresCreated: 1, unpaired: [], failures: [] })
    expect(library.listPhotos(DAY)[0]).toMatchObject({
      stem: 'DSC_0001',
      jpgPath: `${DAY}/JPG/DSC_0001.JPG`,
      rawPath: `${DAY}/RAW/DSC_0001.NEF`,
      lowresPath: `${DAY}/JPG_lowres/DSC_0001_lowres.jpg`,
      width: 2400,
      height: 1600
    })
  })

  it('writes the proxy where the script wrote it', async () => {
    await putJpg('DSC_0001.JPG')
    await registerDay(library, DAY, stubReader())

    expect(existsSync(join(root, DAY, 'JPG_lowres', 'DSC_0001_lowres.jpg'))).toBe(true)
  })

  it('records an unpaired JPG with a null raw_path and reports it', async () => {
    await putJpg('DSC_0001.JPG')

    const result = await registerDay(library, DAY, stubReader())

    expect(result.unpaired).toEqual(['DSC_0001.JPG'])
    expect(library.listPhotos(DAY)[0]?.rawPath).toBe(null)
  })

  it('pairs across filename case', async () => {
    await putJpg('DSC_0001.JPG')
    putRaw('dsc_0001.nef')

    const result = await registerDay(library, DAY, stubReader())

    expect(result.unpaired).toEqual([])
    expect(library.listPhotos(DAY)[0]?.rawPath).toBe(`${DAY}/RAW/dsc_0001.nef`)
  })

  it('ignores a RAW with no JPG — culling happens on the JPG', async () => {
    putRaw('ORPHAN.NEF')

    const result = await registerDay(library, DAY, stubReader())

    expect(result.registered).toBe(0)
    expect(library.listPhotos(DAY)).toEqual([])
  })

  it('gives every photo a default flags row', async () => {
    await putJpg('DSC_0001.JPG')
    await registerDay(library, DAY, stubReader())

    expect(library.listPhotos(DAY)[0]?.flags).toMatchObject({ pick: 'none', rating: 0 })
  })

  it('stores the EXIF fields the UI shows', async () => {
    await putJpg('DSC_0001.JPG')
    await registerDay(
      library,
      DAY,
      stubReader({
        Make: 'NIKON CORPORATION',
        Model: 'NIKON Z 6',
        LensModel: 'NIKKOR Z 24-70mm f/4 S',
        ISO: 400,
        FNumber: 4,
        DateTimeOriginal: '2025:10:20 14:03:11'
      })
    )

    const stored = library.listPhotos(DAY)[0]?.exifJson
    expect(stored).toBeTruthy()
    expect(JSON.parse(stored as string) as PhotoExif).toMatchObject({
      camera: 'NIKON CORPORATION NIKON Z 6',
      lens: 'NIKKOR Z 24-70mm f/4 S',
      iso: 400,
      aperture: 4
    })
  })

  it('skips non-JPGs and dotfiles in the JPG directory', async () => {
    await putJpg('DSC_0001.JPG')
    writeFileSync(join(root, DAY, 'JPG', 'notes.txt'), 'x')
    writeFileSync(join(root, DAY, 'JPG', '._DSC_0001.JPG'), 'x')

    expect((await registerDay(library, DAY, stubReader())).registered).toBe(1)
  })

  it('returns an empty result for a day with no JPGs', async () => {
    expect(await registerDay(library, DAY, stubReader())).toEqual({
      registered: 0,
      lowresCreated: 0,
      thumbsCreated: 0,
      unpaired: [],
      failures: []
    })
  })

  it('records a failure for an unreadable JPG and keeps going', async () => {
    writeFileSync(join(root, DAY, 'JPG', 'broken.jpg'), 'not an image')
    await putJpg('good.jpg')

    const result = await registerDay(library, DAY, stubReader())

    expect(result.registered).toBe(1)
    expect(result.failures.map((f) => f.fileName)).toEqual(['broken.jpg'])
  })

  describe('run twice', () => {
    it('does not duplicate photos or regenerate an existing proxy', async () => {
      await putJpg('DSC_0001.JPG')
      putRaw('DSC_0001.NEF')

      const first = await registerDay(library, DAY, stubReader())
      const second = await registerDay(library, DAY, stubReader())

      expect(first.lowresCreated).toBe(1)
      expect(second.lowresCreated).toBe(0)
      expect(second.registered).toBe(1)
      expect(library.listPhotos(DAY)).toHaveLength(1)
    })

    it('preserves flags set between the two runs', async () => {
      await putJpg('DSC_0001.JPG')
      await registerDay(library, DAY, stubReader())

      const photo = library.listPhotos(DAY)[0]
      library.setFlags(photo?.id as number, { pick: 'pick', rating: 5 })

      await registerDay(library, DAY, stubReader())

      expect(library.listPhotos(DAY)[0]?.flags).toMatchObject({ pick: 'pick', rating: 5 })
    })

    it('picks up a RAW added after the first run', async () => {
      await putJpg('DSC_0001.JPG')
      await registerDay(library, DAY, stubReader())
      expect(library.listPhotos(DAY)[0]?.rawPath).toBe(null)

      putRaw('DSC_0001.NEF')
      const second = await registerDay(library, DAY, stubReader())

      expect(second.unpaired).toEqual([])
      expect(library.listPhotos(DAY)[0]?.rawPath).toBe(`${DAY}/RAW/DSC_0001.NEF`)
    })
  })
})

describe('registerDays', () => {
  it('accumulates across days and skips days that do not exist', async () => {
    await putJpg('DSC_0001.JPG')
    putRaw('DSC_0001.NEF')
    await putJpg('DSC_0002.JPG')

    const result = await registerDays(library, [DAY, '2025-10-21'], stubReader())

    expect(result).toMatchObject({ registered: 2, lowresCreated: 2 })
    expect(result.unpaired).toEqual(['DSC_0002.JPG'])
  })
})
