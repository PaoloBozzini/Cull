import { describe, expect, it } from 'vitest'
import { asDay, asFilter, asFlagPatch, asPhotoId } from './validate'

describe('asFlagPatch', () => {
  it('keeps a valid pick', () => {
    expect(asFlagPatch({ pick: 'pick' })).toEqual({ pick: 'pick' })
  })

  it('keeps a valid rating', () => {
    expect(asFlagPatch({ rating: 3 })).toEqual({ rating: 3 })
  })

  it('keeps pick and rating together', () => {
    expect(asFlagPatch({ pick: 'reject', rating: 0 })).toEqual({ pick: 'reject', rating: 0 })
  })

  describe('drops what the schema would reject anyway', () => {
    it.each([
      ['an unknown pick state', { pick: 'maybe' }],
      ['a rating above 5', { rating: 6 }],
      ['a negative rating', { rating: -1 }],
      ['a fractional rating', { rating: 2.5 }],
      ['a rating that is a string', { rating: '3' }]
    ])('%s', (_label, input) => {
      expect(asFlagPatch(input)).toEqual({})
    })
  })

  it('drops keys that are not flags, so they cannot reach the statement', () => {
    expect(asFlagPatch({ pick: 'pick', photo_id: 1, jpg_path: '/etc/passwd' })).toEqual({
      pick: 'pick'
    })
  })

  describe('colour', () => {
    it('keeps a string', () => {
      expect(asFlagPatch({ color: 'red' })).toEqual({ color: 'red' })
    })

    // Present-and-null clears the label; absent leaves it alone.
    it('treats an explicit null as a clear', () => {
      expect(asFlagPatch({ color: null })).toEqual({ color: null })
    })

    it('leaves colour alone when the key is absent', () => {
      expect(asFlagPatch({ pick: 'pick' })).not.toHaveProperty('color')
    })
  })

  it.each([
    ['null', null],
    ['undefined', undefined],
    ['a string', 'pick'],
    ['a number', 3]
  ])('returns an empty patch for %s', (_label, input) => {
    expect(asFlagPatch(input)).toEqual({})
  })
})

describe('asFilter', () => {
  it.each(['picks', 'rejects', 'unflagged'])('keeps %s', (kind) => {
    expect(asFilter({ kind })).toEqual({ kind })
  })

  it('keeps a rating threshold', () => {
    expect(asFilter({ kind: 'rating', min: 3 })).toEqual({ kind: 'rating', min: 3 })
  })

  it('defaults a missing threshold to 0', () => {
    expect(asFilter({ kind: 'rating' })).toEqual({ kind: 'rating', min: 0 })
  })

  it.each([
    ['an unknown kind', { kind: 'everything' }],
    ['a SQL fragment', { kind: '1=1; DROP TABLE photos--' }],
    ['null', null],
    ['a string', 'picks']
  ])('falls back to all for %s', (_label, input) => {
    expect(asFilter(input)).toEqual({ kind: 'all' })
  })
})

describe('asPhotoId', () => {
  it('accepts an integer', () => {
    expect(asPhotoId(7)).toBe(7)
  })

  it.each([
    ['a string', '7'],
    ['a float', 1.5],
    ['null', null],
    ['NaN', Number.NaN]
  ])('rejects %s', (_label, input) => {
    expect(() => asPhotoId(input)).toThrow()
  })
})

describe('asDay', () => {
  it('accepts a string', () => {
    expect(asDay('2025-10-20')).toBe('2025-10-20')
  })

  it('rejects a non-string', () => {
    expect(() => asDay(20251020)).toThrow()
  })
})
