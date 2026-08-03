import { describe, expect, it } from 'vitest'
import { clampZoom, useLibrary } from './store'

describe('clampZoom', () => {
  it('keeps a scale between the fitted size and the ceiling', () => {
    expect(clampZoom(1.5, 0.3)).toBe(1.5)
  })

  it('lands on fit rather than a number equal to it', () => {
    expect(clampZoom(0.3, 0.3)).toBe('fit')
  })

  it('never zooms out past the fitted size', () => {
    expect(clampZoom(0.1, 0.3)).toBe('fit')
  })

  it('stops at 4:1, where the JPEG has nothing left to show', () => {
    expect(clampZoom(50, 0.3)).toBe(4)
  })
})

describe('zoomStep', () => {
  it('steps up from whatever fit works out to', () => {
    useLibrary.setState({ zoom: 'fit', fitScale: 0.4 })
    useLibrary.getState().zoomStep(1)
    expect(useLibrary.getState().zoom).toBeCloseTo(0.5)
  })

  it('steps back down to fit', () => {
    useLibrary.setState({ zoom: 0.5, fitScale: 0.4 })
    useLibrary.getState().zoomStep(-1)
    expect(useLibrary.getState().zoom).toBe('fit')
  })

  it('holds at the ceiling instead of running away', () => {
    useLibrary.setState({ zoom: 4, fitScale: 0.4 })
    useLibrary.getState().zoomStep(1)
    expect(useLibrary.getState().zoom).toBe(4)
  })
})
