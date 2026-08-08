import { describe, expect, it } from 'vitest'
import { hintsFor, isRange, type HintView } from './hints'

const VIEWS: HintView[] = ['grid', 'loupe', 'compare']

function labels(view: HintView): string[] {
  return hintsFor(view).map((hint) => hint.label)
}

describe('hintsFor', () => {
  it.each(VIEWS)('%s offers navigation and the flag keys', (view) => {
    expect(labels(view)).toEqual(expect.arrayContaining(['move', 'pick', 'reject', 'rate']))
  })

  // The whole point of the issue: these are unreachable from the topbar,
  // because the loupe covers it.
  it('shows the loupe-only keys in the loupe', () => {
    expect(labels('loupe')).toEqual(expect.arrayContaining(['fit / 1:1', 'exif', 'histogram']))
  })

  it('does not offer zoom or overlays from the grid, where they do nothing', () => {
    const grid = labels('grid')
    expect(grid).not.toContain('fit / 1:1')
    expect(grid).not.toContain('histogram')
  })

  describe('compare', () => {
    // Tab exists nowhere else, so it should not be buried.
    it('leads with swap side', () => {
      expect(labels('compare')[0]).toBe('swap side')
    })

    it('is the only view offering it', () => {
      expect(labels('grid')).not.toContain('swap side')
      expect(labels('loupe')).not.toContain('swap side')
    })
  })

  it.each(VIEWS)('%s gives every hint a label and at least one key', (view) => {
    for (const hint of hintsFor(view)) {
      expect(hint.label).not.toBe('')
      expect(hint.keys.length).toBeGreaterThan(0)
    }
  })

  // Long enough to be useful, short enough not to wrap over the EXIF line. The
  // loupe legend sits at the limit: another key there has to replace one.
  it.each(VIEWS)('%s stays a readable length', (view) => {
    expect(hintsFor(view).length).toBeLessThanOrEqual(13)
  })
})

describe('isRange', () => {
  it('treats a numeric pair as a range', () => {
    expect(isRange({ keys: ['1', '5'], label: 'rate' })).toBe(true)
  })

  it('does not treat the arrows as a range', () => {
    expect(isRange({ keys: ['←', '→'], label: 'move' })).toBe(false)
  })

  it('does not treat a single key as a range', () => {
    expect(isRange({ keys: ['P'], label: 'pick' })).toBe(false)
  })
})
