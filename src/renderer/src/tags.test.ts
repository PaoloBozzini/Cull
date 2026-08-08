import { describe, expect, it } from 'vitest'
import { MAX_TAG_LENGTH, normalizeTag } from '@shared/library'
import { suggest } from './TagBar'

describe('normalizeTag', () => {
  it('trims', () => {
    expect(normalizeTag('  portrait ')).toBe('portrait')
  })

  it('collapses inner whitespace', () => {
    expect(normalizeTag('golden   hour')).toBe('golden hour')
  })

  // The entry field splits on commas, so a tag cannot contain one.
  it('turns a comma into a separator, not a character', () => {
    expect(normalizeTag('golden,hour')).toBe('golden hour')
  })

  it('rejects an empty tag', () => {
    expect(normalizeTag('   ')).toBe(null)
  })

  it('rejects a tag longer than the limit', () => {
    expect(normalizeTag('x'.repeat(MAX_TAG_LENGTH + 1))).toBe(null)
  })

  it('accepts a tag exactly at the limit', () => {
    expect(normalizeTag('x'.repeat(MAX_TAG_LENGTH))).toHaveLength(MAX_TAG_LENGTH)
  })

  it('rejects anything that is not a string', () => {
    expect(normalizeTag(7)).toBe(null)
    expect(normalizeTag(null)).toBe(null)
  })
})

describe('suggest', () => {
  const known = ['portrait', 'portfolio', 'studio', 'unsupported']

  it('offers nothing until something is typed', () => {
    expect(suggest('', known, [])).toEqual([])
  })

  it('completes a prefix', () => {
    expect(suggest('portr', known, [])).toEqual(['portrait'])
  })

  // A prefix match is what was meant; "unsupported" matching "por" is a long
  // shot, so it comes last rather than not at all.
  it('puts prefix matches ahead of mid-word ones', () => {
    expect(suggest('por', known, [])).toEqual(['portfolio', 'portrait', 'unsupported'])
  })

  it('ignores case', () => {
    expect(suggest('POR', known, [])).toContain('portrait')
  })

  it('leaves out tags the photo already has', () => {
    expect(suggest('por', known, ['portrait'])).not.toContain('portrait')
  })

  it('matches an existing tag regardless of the case it was typed in', () => {
    expect(suggest('por', known, ['Portrait'])).not.toContain('portrait')
  })

  it('caps the list so it does not cover the photo', () => {
    const many = Array.from({ length: 20 }, (_, index) => `tag${index}`)
    expect(suggest('tag', many, []).length).toBeLessThanOrEqual(6)
  })
})
