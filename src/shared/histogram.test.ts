import { describe, expect, it } from 'vitest'
import { HISTOGRAM_BINS, binPixels, emptyHistogram, peakOf } from './histogram'

describe('emptyHistogram', () => {
  it('has a bin per level on every channel', () => {
    const histogram = emptyHistogram()
    for (const channel of [histogram.red, histogram.green, histogram.blue, histogram.luma]) {
      expect(channel).toHaveLength(HISTOGRAM_BINS)
      expect(channel.every((count) => count === 0)).toBe(true)
    }
    expect(histogram.sampled).toBe(0)
  })
})

describe('binPixels', () => {
  it('counts a solid black frame into bin 0', () => {
    const histogram = binPixels([0, 0, 0, 0, 0, 0], 3)

    expect(histogram.sampled).toBe(2)
    expect(histogram.red[0]).toBe(2)
    expect(histogram.luma[0]).toBe(2)
  })

  it('counts a solid white frame into the top bin', () => {
    const histogram = binPixels([255, 255, 255], 3)

    expect(histogram.red[255]).toBe(1)
    expect(histogram.luma[255]).toBe(1)
  })

  it('separates the channels', () => {
    const histogram = binPixels([255, 0, 0], 3)

    expect(histogram.red[255]).toBe(1)
    expect(histogram.green[0]).toBe(1)
    expect(histogram.blue[0]).toBe(1)
  })

  // Rec. 709: green carries most of the perceived brightness.
  it('weights luma the way the eye does', () => {
    expect(binPixels([255, 0, 0], 3).luma.findIndex((n) => n > 0)).toBe(54)
    expect(binPixels([0, 255, 0], 3).luma.findIndex((n) => n > 0)).toBe(182)
    expect(binPixels([0, 0, 255], 3).luma.findIndex((n) => n > 0)).toBe(18)
  })

  it('handles a four-channel buffer by ignoring alpha', () => {
    const histogram = binPixels([10, 20, 30, 255, 10, 20, 30, 0], 4)

    expect(histogram.sampled).toBe(2)
    expect(histogram.red[10]).toBe(2)
    expect(histogram.blue[30]).toBe(2)
  })

  it('treats a greyscale buffer as equal on all channels', () => {
    const histogram = binPixels([128, 128], 1)

    expect(histogram.sampled).toBe(2)
    expect(histogram.red[128]).toBe(2)
    expect(histogram.green[128]).toBe(2)
    expect(histogram.luma[128]).toBe(2)
  })

  it('ignores a trailing partial pixel rather than reading past the end', () => {
    expect(binPixels([255, 255, 255, 128, 128], 3).sampled).toBe(1)
  })

  it('returns an empty histogram for no pixels', () => {
    expect(binPixels([], 3).sampled).toBe(0)
  })

  it('returns an empty histogram for a nonsense channel count', () => {
    expect(binPixels([1, 2, 3], 0).sampled).toBe(0)
  })
})

describe('peakOf', () => {
  it('finds the tallest bin across channels', () => {
    expect(peakOf(binPixels([0, 0, 0, 0, 0, 0, 255, 255, 255], 3))).toBe(2)
  })

  // Otherwise drawing would divide by zero on an empty histogram.
  it('never returns zero', () => {
    expect(peakOf(emptyHistogram())).toBe(1)
  })
})
