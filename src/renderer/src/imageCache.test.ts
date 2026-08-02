import { describe, expect, it } from 'vitest'
import { MAX_CACHED, createImageCache, type CachedImage } from './imageCache'

/** Stands in for HTMLImageElement, recording what was asked to load. */
function fakeImages(): { create: () => CachedImage; loaded: string[]; cleared: () => number } {
  const made: CachedImage[] = []
  const loaded: string[] = []

  return {
    create: () => {
      let current = ''
      const image: CachedImage = {
        get src(): string {
          return current
        },
        set src(value: string) {
          current = value
          if (value !== '') loaded.push(value)
        }
      }
      made.push(image)
      return image
    },
    loaded,
    cleared: () => made.filter((image) => image.src === '').length
  }
}

const urls = Array.from({ length: 20 }, (_, index) => `cull://library/p${index}.jpg`)

describe('warm', () => {
  it('starts a load for a new url', () => {
    const images = fakeImages()
    const cache = createImageCache(images.create)

    cache.warm('a.jpg')

    expect(images.loaded).toEqual(['a.jpg'])
    expect(cache.has('a.jpg')).toBe(true)
  })

  it('does not reload something already cached', () => {
    const images = fakeImages()
    const cache = createImageCache(images.create)

    cache.warm('a.jpg')
    cache.warm('a.jpg')

    expect(images.loaded).toEqual(['a.jpg'])
    expect(cache.size()).toBe(1)
  })
})

describe('eviction', () => {
  it('never holds more than the bound', () => {
    const cache = createImageCache(fakeImages().create, 4)
    for (const url of urls) cache.warm(url)

    expect(cache.size()).toBe(4)
  })

  it('drops the least recently warmed first', () => {
    const cache = createImageCache(fakeImages().create, 3)
    cache.warm('a')
    cache.warm('b')
    cache.warm('c')
    cache.warm('d')

    expect(cache.has('a')).toBe(false)
    expect(cache.has('d')).toBe(true)
  })

  it('re-warming moves an entry back to the front', () => {
    const cache = createImageCache(fakeImages().create, 3)
    cache.warm('a')
    cache.warm('b')
    cache.warm('c')
    cache.warm('a') // a is now the most recent, so b is the oldest
    cache.warm('d')

    expect(cache.has('a')).toBe(true)
    expect(cache.has('b')).toBe(false)
  })

  // Dropping the reference is not enough — clearing src releases the bitmap.
  it('clears src on eviction so the decoded bitmap can be freed', () => {
    const images = fakeImages()
    const cache = createImageCache(images.create, 2)

    cache.warm('a')
    cache.warm('b')
    cache.warm('c')

    expect(images.cleared()).toBe(1)
  })

  it('clear() releases everything', () => {
    const images = fakeImages()
    const cache = createImageCache(images.create, 8)
    cache.warm('a')
    cache.warm('b')

    cache.clear()

    expect(cache.size()).toBe(0)
    expect(images.cleared()).toBe(2)
  })
})

describe('warmAround', () => {
  it('loads the visible photo first, so it cannot lose to a neighbour', () => {
    const images = fakeImages()
    createImageCache(images.create).warmAround(urls, 5)

    expect(images.loaded[0]).toBe(urls[5])
  })

  it('loads the neighbours either side', () => {
    const images = fakeImages()
    createImageCache(images.create).warmAround(urls, 5, 2)

    expect(new Set(images.loaded)).toEqual(new Set([urls[3], urls[4], urls[5], urls[6], urls[7]]))
  })

  it('prefers the forward neighbour, since arrowing right is the common case', () => {
    const images = fakeImages()
    createImageCache(images.create).warmAround(urls, 5, 1)

    expect(images.loaded).toEqual([urls[5], urls[6], urls[4]])
  })

  it('does not run off the start of a day', () => {
    const images = fakeImages()
    createImageCache(images.create).warmAround(urls, 0, 2)

    expect(images.loaded).toEqual([urls[0], urls[1], urls[2]])
  })

  it('does not run off the end of a day', () => {
    const images = fakeImages()
    createImageCache(images.create).warmAround(urls, 19, 2)

    expect(images.loaded).toEqual([urls[19], urls[18], urls[17]])
  })

  it('does nothing for an empty day', () => {
    const images = fakeImages()
    createImageCache(images.create).warmAround([], 0)

    expect(images.loaded).toEqual([])
  })

  it('stays bounded while walking a whole 500-photo day', () => {
    const many = Array.from({ length: 500 }, (_, index) => `p${index}.jpg`)
    const cache = createImageCache(fakeImages().create)

    for (let index = 0; index < many.length; index += 1) cache.warmAround(many, index)

    expect(cache.size()).toBeLessThanOrEqual(MAX_CACHED)
  })
})
