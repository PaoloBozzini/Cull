import { constants } from 'node:fs'
import { access } from 'node:fs/promises'
import sharp from 'sharp'

import { THUMB_MAX_WIDTH } from '@shared/thumbs'

/** Matches the script's `scale='min(1920,iw)':-1` — downscale only, never up. */
export const LOWRES_MAX_WIDTH = 1920

/**
 * The script declared LOWRES_QUALITY=75 and then never used it; ffmpeg ran
 * `-qscale:v 5`. We honour the declared value.
 */
export const LOWRES_QUALITY = 75

export interface LowresResult {
  /** False when the proxy already existed and was left alone. */
  created: boolean
  /** Dimensions of the original as displayed, i.e. after EXIF orientation. */
  width: number | null
  height: number | null
}

async function exists(path: string): Promise<boolean> {
  try {
    await access(path, constants.F_OK)
    return true
  } catch {
    return false
  }
}

/**
 * Writes a downscaled proxy for one JPG, and reports the original's displayed
 * dimensions.
 *
 * `rotate()` with no argument bakes in EXIF orientation. sharp strips metadata
 * on write, so without it a portrait frame would come back to the grid lying on
 * its side — the orientation tag that told the viewer to turn it would be gone.
 */
export async function generateLowres(srcPath: string, destPath: string): Promise<LowresResult> {
  const metadata = await sharp(srcPath).metadata()

  // Orientation 5-8 means the frame is stored rotated a quarter turn, so the
  // stored width is the displayed height.
  const quarterTurned = (metadata.orientation ?? 1) >= 5
  const width = (quarterTurned ? metadata.height : metadata.width) ?? null
  const height = (quarterTurned ? metadata.width : metadata.height) ?? null

  if (await exists(destPath)) {
    return { created: false, width, height }
  }

  await sharp(srcPath)
    .rotate()
    .resize({ width: LOWRES_MAX_WIDTH, withoutEnlargement: true })
    .jpeg({ quality: LOWRES_QUALITY })
    .toFile(destPath)

  return { created: true, width, height }
}

/**
 * Writes a grid-sized thumbnail from the lowres proxy rather than the original.
 * The proxy is already oriented and 1920px wide, so this is a cheap resize
 * instead of a second full-size decode.
 *
 * Returns false when the thumbnail was already there.
 */
export async function generateThumb(lowresPath: string, destPath: string): Promise<boolean> {
  if (await exists(destPath)) return false

  await sharp(lowresPath)
    .resize({ width: THUMB_MAX_WIDTH, withoutEnlargement: true })
    .jpeg({ quality: 72 })
    .toFile(destPath)

  return true
}
