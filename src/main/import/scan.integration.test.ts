import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { exiftool } from 'exiftool-vendored'
import sharp from 'sharp'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { UNKNOWN_DAY } from '@shared/library'
import { endExifTool, scanSource } from './index'

/**
 * Exercises the real exiftool binary against real JPEGs, so a packaging or
 * tag-name regression cannot hide behind a stub.
 */

let dir: string

/**
 * sharp writes the pixels, exiftool writes the tag. sharp's `withExif` lands
 * IFD0 tags but silently drops `ExifIFD.DateTimeOriginal` (verified on 0.35.3),
 * which would make this fixture quietly dateless.
 */
async function writeJpeg(name: string, dateTimeOriginal?: string): Promise<void> {
  const path = join(dir, name)
  writeFileSync(
    path,
    await sharp({ create: { width: 32, height: 24, channels: 3, background: '#808080' } })
      .jpeg()
      .toBuffer()
  )

  if (dateTimeOriginal) {
    await exiftool.write(path, { DateTimeOriginal: dateTimeOriginal }, ['-overwrite_original'])
  }
}

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'cull-scan-int-'))

  await writeJpeg('DSC_0001.JPG', '2025:10:20 14:03:11')
  await writeJpeg('DSC_0002.jpg', '2025:10:21 09:12:00')
  await writeJpeg('DSC_0003.jpeg', '2025:10:20 18:44:02')
  await writeJpeg('NO_DATE.JPG')
  // A RAW the scanner must list even though it holds no readable date here.
  writeFileSync(join(dir, 'DSC_0001.NEF'), 'not really a raw file')
  writeFileSync(join(dir, 'notes.txt'), 'ignored')
}, 60_000)

afterAll(async () => {
  rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
  await endExifTool()
})

describe('scanSource against the real exiftool', () => {
  it('buckets JPEGs by their EXIF capture date', async () => {
    const plan = await scanSource(dir)
    const dayOf = (fileName: string): string | undefined =>
      plan.items.find((item) => item.fileName === fileName)?.day

    expect(dayOf('DSC_0001.JPG')).toBe('2025-10-20')
    expect(dayOf('DSC_0003.jpeg')).toBe('2025-10-20')
    expect(dayOf('DSC_0002.jpg')).toBe('2025-10-21')
  }, 60_000)

  it('sends a dateless file to the sconosciuta bucket', async () => {
    const plan = await scanSource(dir)
    expect(plan.items.find((item) => item.fileName === 'NO_DATE.JPG')?.day).toBe(UNKNOWN_DAY)
  }, 60_000)

  it('lists days in order with sconosciuta last, and ignores non-photos', async () => {
    const plan = await scanSource(dir)

    expect(plan.days).toEqual(['2025-10-20', '2025-10-21', UNKNOWN_DAY])
    expect(plan.items.map((item) => item.fileName)).not.toContain('notes.txt')
    expect(plan.counts).toMatchObject({ jpg: 4, raw: 1 })
  }, 60_000)
})
