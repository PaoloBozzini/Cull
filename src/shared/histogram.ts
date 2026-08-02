/** 256 bins per channel, the usual shape for a photo histogram. */
export const HISTOGRAM_BINS = 256

export interface Histogram {
  red: number[]
  green: number[]
  blue: number[]
  /** Rec. 709 luma, which is what the eye actually weights. */
  luma: number[]
  /** Pixels sampled, so bins can be normalised. */
  sampled: number
}

export function emptyHistogram(): Histogram {
  return {
    red: new Array<number>(HISTOGRAM_BINS).fill(0),
    green: new Array<number>(HISTOGRAM_BINS).fill(0),
    blue: new Array<number>(HISTOGRAM_BINS).fill(0),
    luma: new Array<number>(HISTOGRAM_BINS).fill(0),
    sampled: 0
  }
}

/**
 * Bins raw interleaved pixel data.
 *
 * Pure and channel-count agnostic, so it can be tested without decoding an
 * image. Alpha is ignored: a JPEG has none, and a stray alpha channel says
 * nothing about exposure.
 */
export function binPixels(pixels: Uint8Array | number[], channels: number): Histogram {
  const histogram = emptyHistogram()
  if (channels < 1) return histogram

  for (let offset = 0; offset + channels <= pixels.length; offset += channels) {
    // A single-channel (greyscale) image is the same value on all three.
    const red = pixels[offset] ?? 0
    const green = channels >= 3 ? (pixels[offset + 1] ?? 0) : red
    const blue = channels >= 3 ? (pixels[offset + 2] ?? 0) : red

    histogram.red[red] = (histogram.red[red] ?? 0) + 1
    histogram.green[green] = (histogram.green[green] ?? 0) + 1
    histogram.blue[blue] = (histogram.blue[blue] ?? 0) + 1

    const luma = Math.round(0.2126 * red + 0.7152 * green + 0.0722 * blue)
    histogram.luma[luma] = (histogram.luma[luma] ?? 0) + 1
    histogram.sampled += 1
  }

  return histogram
}

/** Tallest bin across the channels drawn, so they share a vertical scale. */
export function peakOf(histogram: Histogram): number {
  return Math.max(1, ...histogram.red, ...histogram.green, ...histogram.blue, ...histogram.luma)
}
