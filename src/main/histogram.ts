import sharp from 'sharp'
import { binPixels, emptyHistogram, type Histogram } from '@shared/histogram'

/**
 * Sampling width. A histogram is a distribution, so a few thousand pixels
 * describe it as well as several million — and this keeps a full read off the
 * critical path while arrowing through a day.
 */
const SAMPLE_WIDTH = 256

/**
 * Computes a histogram in the main process rather than the renderer.
 *
 * Two reasons. A `cull://` image drawn into a canvas would taint it, and
 * reading the pixels back would throw; and binning several thousand pixels on
 * the renderer thread would compete with the very navigation this is meant not
 * to stall.
 *
 * Reads the lowres proxy, never the original.
 */
export async function computeHistogram(proxyPath: string): Promise<Histogram> {
  try {
    const { data, info } = await sharp(proxyPath)
      .resize({ width: SAMPLE_WIDTH, withoutEnlargement: true })
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true })

    return binPixels(data, info.channels)
  } catch {
    // A missing or unreadable proxy is not worth failing the loupe over.
    return emptyHistogram()
  }
}
