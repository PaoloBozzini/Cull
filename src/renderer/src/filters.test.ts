import { describe, expect, it } from 'vitest'
import { RATING_THRESHOLDS, SIMPLE_FILTERS, countLabel, sameFilter } from './filters'

describe('SIMPLE_FILTERS', () => {
  it('offers exactly the filters the issue asked for', () => {
    expect(SIMPLE_FILTERS.map((choice) => choice.filter.kind)).toEqual([
      'all',
      'picks',
      'rejects',
      'unflagged'
    ])
  })

  it('offers a threshold for every rating', () => {
    expect([...RATING_THRESHOLDS]).toEqual([1, 2, 3, 4, 5])
  })
})

describe('sameFilter', () => {
  it('matches identical simple filters', () => {
    expect(sameFilter({ kind: 'picks' }, { kind: 'picks' })).toBe(true)
  })

  it('separates different kinds', () => {
    expect(sameFilter({ kind: 'picks' }, { kind: 'rejects' })).toBe(false)
  })

  // Otherwise every rating chip would light up at once.
  it('separates rating thresholds from each other', () => {
    expect(sameFilter({ kind: 'rating', min: 3 }, { kind: 'rating', min: 4 })).toBe(false)
    expect(sameFilter({ kind: 'rating', min: 3 }, { kind: 'rating', min: 3 })).toBe(true)
  })

  it('does not confuse a rating with a simple filter', () => {
    expect(sameFilter({ kind: 'rating', min: 1 }, { kind: 'all' })).toBe(false)
  })
})

describe('countLabel', () => {
  it('shows just the day total when nothing is filtered out', () => {
    expect(countLabel({ kind: 'all' }, 812, 812)).toBe('812')
  })

  it('shows both counts while narrowed', () => {
    expect(countLabel({ kind: 'picks' }, 124, 812)).toBe('124 of 812')
  })

  it('is honest when a filter matches nothing', () => {
    expect(countLabel({ kind: 'rating', min: 5 }, 0, 812)).toBe('0 of 812')
  })
})
