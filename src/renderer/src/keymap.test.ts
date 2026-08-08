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

    // Ratings stop at 5; 6 onwards belong to the colour labels.
    it('does not treat 6 as a rating', () => {
      expect(actionForKey('6')).not.toHaveProperty('patch.rating')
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

    it.each([
      ['+', 1],
      ['=', 1],
      ['-', -1],
      ['_', -1]
    ])('%s steps the zoom by %d', (key, direction) => {
      expect(actionForKey(key)).toEqual({ kind: 'zoomStep', direction })
    })

    // 0 clears the pick state, so it cannot double as reset-to-fit.
    it('leaves 0 to the pick state', () => {
      expect(actionForKey('0')).toEqual({ kind: 'flags', patch: { pick: 'none' } })
    })
  })

  describe('colour labels', () => {
    it.each([
      ['6', 'red'],
      ['7', 'yellow'],
      ['8', 'green'],
      ['9', 'blue']
    ])('%s sets %s', (key, color) => {
      expect(actionForKey(key)).toEqual({ kind: 'color', color })
    })

    // 0 already clears the pick; the colour keys toggle instead of spending
    // another key on "no colour".
    it('does not collide with the pick-clearing 0', () => {
      expect(actionForKey('0')).toEqual({ kind: 'flags', patch: { pick: 'none' } })
    })
  })

  describe('compare', () => {
    it.each(['c', 'C'])('%s toggles 2-up compare', (key) => {
      expect(actionForKey(key)).toEqual({ kind: 'toggleCompare' })
    })

    it('Tab swaps the active side', () => {
      expect(actionForKey('Tab')).toEqual({ kind: 'swapSide' })
    })
  })

  describe('external editor', () => {
    it.each(['o', 'O'])('%s opens the photo in an editor', (key) => {
      expect(actionForKey(key)).toEqual({ kind: 'openInEditor' })
    })
  })

  describe('keys that do nothing', () => {
    it.each(['a', 'Shift', 'ArrowUp', 'ArrowDown'])('%s is unmapped', (key) => {
      expect(actionForKey(key)).toBe(null)
    })
  })
})
