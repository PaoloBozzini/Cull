import { describe, expect, it } from 'vitest'
import { actionForKey } from './keymap'

describe('actionForKey', () => {
  describe('navigation', () => {
    it.each([
      ['ArrowRight', 1],
      [' ', 1],
      ['ArrowLeft', -1]
    ])('%s moves %d', (key, delta) => {
      expect(actionForKey(key)).toEqual({ kind: 'move', delta })
    })
  })

  describe('pick state', () => {
    it.each([
      ['p', 'pick'],
      ['P', 'pick'],
      ['x', 'reject'],
      ['X', 'reject'],
      ['u', 'none'],
      ['U', 'none'],
      ['0', 'none']
    ])('%s sets pick to %s', (key, pick) => {
      expect(actionForKey(key)).toEqual({ kind: 'flags', patch: { pick } })
    })

    // Pick and rating are separate axes.
    it('clearing the flag does not touch the rating', () => {
      const action = actionForKey('u')
      expect(action).toEqual({ kind: 'flags', patch: { pick: 'none' } })
      expect(action).not.toHaveProperty('patch.rating')
    })
  })

  describe('ratings', () => {
    it.each([1, 2, 3, 4, 5])('%d sets that rating', (rating) => {
      expect(actionForKey(String(rating))).toEqual({ kind: 'flags', patch: { rating } })
    })

    it('does not touch the pick state', () => {
      expect(actionForKey('3')).not.toHaveProperty('patch.pick')
    })

    it('has no 6, since ratings stop at 5', () => {
      expect(actionForKey('6')).toBe(null)
    })
  })

  describe('view and zoom', () => {
    it('Enter toggles grid and loupe', () => {
      expect(actionForKey('Enter')).toEqual({ kind: 'toggleView' })
    })

    it('Escape leaves the loupe', () => {
      expect(actionForKey('Escape')).toEqual({ kind: 'exitLoupe' })
    })

    it.each(['z', 'Z'])('%s toggles fit and 1:1', (key) => {
      expect(actionForKey(key)).toEqual({ kind: 'toggleZoom' })
    })
  })

  describe('keys that do nothing', () => {
    it.each(['a', 'Tab', 'Shift', 'ArrowUp', 'ArrowDown', '9'])('%s is unmapped', (key) => {
      expect(actionForKey(key)).toBe(null)
    })
  })
})
