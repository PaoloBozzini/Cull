import { describe, expect, it } from 'vitest'
import { OVERSCAN_ROWS, gridWindow, scrollToIndex } from './virtual'

const metrics = {
  viewportWidth: 1000,
  viewportHeight: 800,
  scrollTop: 0,
  minCellWidth: 200,
  cellHeight: 190,
  gap: 16
}

describe('gridWindow columns', () => {
  // Mirrors repeat(auto-fill, minmax(200px, 1fr)) at these widths.
  // n columns need n*200 + (n-1)*16 px, so the second column starts at 416.
  it.each([
    [1000, 4],
    [216, 1],
    [415, 1],
    [416, 2],
    [431, 2],
    [199, 1]
  ])('width %d gives %d columns', (viewportWidth, columns) => {
    expect(gridWindow(100, { ...metrics, viewportWidth }).columns).toBe(columns)
  })

  it('never drops below one column', () => {
    expect(gridWindow(10, { ...metrics, viewportWidth: 0 }).columns).toBe(1)
  })
})

describe('gridWindow height', () => {
  it('reserves the full day, so the scrollbar reflects it', () => {
    // 100 items / 4 columns = 25 rows of 190 + 16 gap, less the trailing gap
    expect(gridWindow(100, metrics).totalHeight).toBe(25 * 206 - 16)
  })

  it('is zero for an empty day', () => {
    expect(gridWindow(0, metrics)).toMatchObject({ rows: 0, totalHeight: 0, endIndex: 0 })
  })

  it('counts a partial final row', () => {
    expect(gridWindow(101, metrics).rows).toBe(26)
  })
})

describe('gridWindow slice', () => {
  it('starts at the top with only trailing overscan', () => {
    const window = gridWindow(5000, metrics)
    expect(window.startIndex).toBe(0)
    expect(window.offsetY).toBe(0)
  })

  it('renders a bounded slice regardless of day size', () => {
    const small = gridWindow(200, metrics)
    const huge = gridWindow(5000, metrics)

    expect(huge.endIndex - huge.startIndex).toBe(small.endIndex - small.startIndex)
  })

  it('keeps the rendered count flat while scrolling', () => {
    const counts = [2000, 20000, 60000].map((scrollTop) => {
      const window = gridWindow(5000, { ...metrics, scrollTop })
      return window.endIndex - window.startIndex
    })

    expect(new Set(counts).size).toBe(1)
  })

  // At the very top there is nothing above to overscan into, so that window is
  // legitimately smaller rather than a different size class.
  it('renders no more at the top than mid-scroll', () => {
    const top = gridWindow(5000, metrics)
    const mid = gridWindow(5000, { ...metrics, scrollTop: 20000 })

    expect(top.endIndex - top.startIndex).toBeLessThanOrEqual(mid.endIndex - mid.startIndex)
  })

  it('overscans above once scrolled past the top', () => {
    const window = gridWindow(5000, { ...metrics, scrollTop: 206 * 10 })
    expect(window.startIndex).toBe((10 - OVERSCAN_ROWS) * window.columns)
  })

  it('offsets the rendered block to where its first row belongs', () => {
    const window = gridWindow(5000, { ...metrics, scrollTop: 206 * 10 })
    expect(window.offsetY).toBe((10 - OVERSCAN_ROWS) * 206)
  })

  it('does not run past the end of the day', () => {
    const window = gridWindow(10, { ...metrics, scrollTop: 999999 })
    expect(window.endIndex).toBe(10)
  })

  it('clamps a negative scroll offset', () => {
    expect(gridWindow(100, { ...metrics, scrollTop: -50 }).startIndex).toBe(0)
  })
})

describe('scrollToIndex', () => {
  it('returns null when the item is already visible', () => {
    expect(scrollToIndex(0, metrics, 4)).toBe(null)
  })

  it('scrolls up to reach an item above the viewport', () => {
    expect(scrollToIndex(0, { ...metrics, scrollTop: 1000 }, 4)).toBe(0)
  })

  it('scrolls down just far enough to reveal an item below', () => {
    // row 10 spans 2060..2250; viewport is 800 tall
    expect(scrollToIndex(40, metrics, 4)).toBe(10 * 206 + 190 - 800)
  })

  it('treats a zero column count as one, rather than dividing by zero', () => {
    expect(Number.isFinite(scrollToIndex(5, metrics, 0) ?? 0)).toBe(true)
  })
})
