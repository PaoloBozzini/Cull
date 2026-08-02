import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import sharp from 'sharp'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { generateLowres, LOWRES_MAX_WIDTH } from './lowres'

let dir: string

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'cull-lowres-'))
})

afterEach(() => {
  rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
})

async function sourceJpeg(name: string, width: number, height: number): Promise<string> {
  const path = join(dir, name)
  writeFileSync(
    path,
    await sharp({ create: { width, height, channels: 3, background: '#4488cc' } })
      .jpeg()
      .toBuffer()
  )
  return path
}

describe('generateLowres', () => {
  // The script's scale='min(1920,iw)':-1 downscaled and never upscaled.
  it('downscales a wide original to the max width', async () => {
    const src = await sourceJpeg('big.jpg', 6000, 4000)
    const dest = join(dir, 'big_lowres.jpg')

    const result = await generateLowres(src, dest)

    expect(result.created).toBe(true)
    expect((await sharp(dest).metadata()).width).toBe(LOWRES_MAX_WIDTH)
  })

  it('leaves a small original at its own size', async () => {
    const src = await sourceJpeg('small.jpg', 800, 600)
    const dest = join(dir, 'small_lowres.jpg')

    await generateLowres(src, dest)

    expect((await sharp(dest).metadata()).width).toBe(800)
  })

  it('preserves aspect ratio', async () => {
    const src = await sourceJpeg('big.jpg', 6000, 4000)
    const dest = join(dir, 'big_lowres.jpg')

    await generateLowres(src, dest)

    const meta = await sharp(dest).metadata()
    expect(meta.height).toBe(Math.round((LOWRES_MAX_WIDTH * 4000) / 6000))
  })

  it('reports the original dimensions, not the proxy dimensions', async () => {
    const src = await sourceJpeg('big.jpg', 6000, 4000)

    const result = await generateLowres(src, join(dir, 'out.jpg'))

    expect(result).toMatchObject({ width: 6000, height: 4000 })
  })

  it('writes a real JPEG', async () => {
    const src = await sourceJpeg('a.jpg', 2400, 1600)
    const dest = join(dir, 'a_lowres.jpg')

    await generateLowres(src, dest)

    expect((await sharp(dest).metadata()).format).toBe('jpeg')
  })

  describe('when the proxy already exists', () => {
    it('leaves it alone and still reports the original dimensions', async () => {
      const src = await sourceJpeg('a.jpg', 6000, 4000)
      const dest = join(dir, 'a_lowres.jpg')
      writeFileSync(dest, 'not really a jpeg')

      const result = await generateLowres(src, dest)

      expect(result.created).toBe(false)
      expect(result).toMatchObject({ width: 6000, height: 4000 })
      expect(readFileSync(dest, 'utf8')).toBe('not really a jpeg')
    })
  })

  describe('EXIF orientation', () => {
    /**
     * sharp strips metadata on write, so the orientation tag that told a viewer
     * to turn the frame is gone from the proxy. Unless the rotation is baked in,
     * every portrait frame reaches the grid lying on its side.
     */
    async function rotatedSource(orientation: number): Promise<string> {
      const path = join(dir, `rot${orientation}.jpg`)
      writeFileSync(
        path,
        await sharp({ create: { width: 4000, height: 6000, channels: 3, background: '#4488cc' } })
          .withMetadata({ orientation })
          .jpeg()
          .toBuffer()
      )
      return path
    }

    it('bakes a quarter turn into the proxy', async () => {
      const src = await rotatedSource(6)
      const dest = join(dir, 'rot_lowres.jpg')

      await generateLowres(src, dest)

      // Stored 4000x6000, turned a quarter → displayed 6000x4000 → capped at 1920 wide.
      const meta = await sharp(dest).metadata()
      expect(meta.width).toBe(LOWRES_MAX_WIDTH)
      expect(meta.height).toBe(Math.round((LOWRES_MAX_WIDTH * 4000) / 6000))
    })

    it('reports displayed dimensions for a quarter-turned frame', async () => {
      const result = await generateLowres(await rotatedSource(6), join(dir, 'out.jpg'))
      expect(result).toMatchObject({ width: 6000, height: 4000 })
    })

    it('leaves an upright frame alone', async () => {
      const result = await generateLowres(await rotatedSource(1), join(dir, 'out2.jpg'))
      expect(result).toMatchObject({ width: 4000, height: 6000 })
    })
  })
})
