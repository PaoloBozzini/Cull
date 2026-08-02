/**
 * Keeps the neighbours of the current photo decoded so arrowing through a day
 * never shows a blank frame, without letting memory grow with the day.
 *
 * A full-res 24MP JPEG costs roughly 96MB decoded, so the bound is what stops
 * a 500-photo day from exhausting memory. Eviction clears `src`, which is what
 * actually lets the decoded bitmap go — dropping the reference alone is not
 * enough while a load is in flight.
 */

/** Current, plus this many either side. */
export const PRELOAD_RADIUS = 2

/** Enough for the radius in both directions plus a little slack when reversing. */
export const MAX_CACHED = 8

export interface CachedImage {
  src: string
}

export interface ImageCache {
  warm: (url: string) => void
  warmAround: (urls: readonly string[], index: number, radius?: number) => void
  has: (url: string) => boolean
  size: () => number
  clear: () => void
}

/**
 * `createImage` is injected so the eviction policy can be tested without a DOM.
 */
export function createImageCache(
  createImage: () => CachedImage = () => new Image(),
  maxCached: number = MAX_CACHED
): ImageCache {
  // Insertion order is the LRU order; re-warming moves an entry to the end.
  const cache = new Map<string, CachedImage>()

  function warm(url: string): void {
    const existing = cache.get(url)
    if (existing) {
      cache.delete(url)
      cache.set(url, existing)
      return
    }

    const image = createImage()
    image.src = url
    cache.set(url, image)

    while (cache.size > maxCached) {
      const oldest = cache.keys().next().value
      if (oldest === undefined) break
      const evicted = cache.get(oldest)
      // Cancels any in-flight load and releases the decoded bitmap.
      if (evicted) evicted.src = ''
      cache.delete(oldest)
    }
  }

  return {
    warm,

    warmAround: (urls, index, radius = PRELOAD_RADIUS) => {
      const current = urls[index]
      if (current === undefined) return

      // The visible one first, so it never loses a race to its neighbours.
      warm(current)

      for (let step = 1; step <= radius; step += 1) {
        // Forward first: arrowing right is the common direction.
        const next = urls[index + step]
        if (next !== undefined) warm(next)
        const previous = urls[index - step]
        if (previous !== undefined) warm(previous)
      }
    },

    has: (url) => cache.has(url),
    size: () => cache.size,
    clear: () => {
      for (const image of cache.values()) image.src = ''
      cache.clear()
    }
  }
}
