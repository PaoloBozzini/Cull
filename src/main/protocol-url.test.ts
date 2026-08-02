import { join, resolve, sep } from 'node:path'
import { describe, expect, it } from 'vitest'
import { cullUrl } from '@shared/protocol'
import { CullUrlError, resolveCullUrl } from './protocol-url'

const ROOT = resolve(sep, 'photos', 'Norvegia')

function statusOf(root: string | null, url: string): number {
  try {
    resolveCullUrl(root, url)
    return 200
  } catch (cause) {
    return cause instanceof CullUrlError ? cause.status : 500
  }
}

describe('cullUrl', () => {
  it('builds a URL from a library-relative path', () => {
    expect(cullUrl('2025-10-20/JPG_lowres/DSC_1234_lowres.jpg')).toBe(
      'cull://library/2025-10-20/JPG_lowres/DSC_1234_lowres.jpg'
    )
  })

  it('encodes characters that would otherwise break the URL', () => {
    expect(cullUrl('2025-10-20/JPG/holiday #1.jpg')).toBe(
      'cull://library/2025-10-20/JPG/holiday%20%231.jpg'
    )
  })

  it('round-trips a filename with spaces and a hash', () => {
    const relative = '2025-10-20/JPG/holiday #1.jpg'
    expect(resolveCullUrl(ROOT, cullUrl(relative))).toBe(join(ROOT, ...relative.split('/')))
  })

  it('round-trips a non-ASCII filename', () => {
    const relative = 'sconosciuta/JPG/fjord_øy.jpg'
    expect(resolveCullUrl(ROOT, cullUrl(relative))).toBe(join(ROOT, ...relative.split('/')))
  })
})

describe('resolveCullUrl', () => {
  it('resolves a path inside the library', () => {
    expect(resolveCullUrl(ROOT, 'cull://library/2025-10-20/JPG_lowres/a_lowres.jpg')).toBe(
      join(ROOT, '2025-10-20', 'JPG_lowres', 'a_lowres.jpg')
    )
  })

  /**
   * Two layers stop a traversal, and they catch different attacks.
   *
   * WHATWG URL parsing resolves dot segments away before the handler runs, so
   * a literal `../` never reaches the resolver — the request lands harmlessly
   * inside the library and 404s as a missing file. Percent-encoded dots
   * survive that normalisation, and those are what the path check catches.
   */
  describe('traversal normalised away by URL parsing', () => {
    it.each([
      ['cull://library/../../etc/passwd', ['etc', 'passwd']],
      ['cull://library/2025-10-20/../../../etc/passwd', ['etc', 'passwd']],
      ['cull://library/../Norvegia-backup/secret.jpg', ['Norvegia-backup', 'secret.jpg']]
    ])('%s stays inside the library', (url, segments) => {
      expect(resolveCullUrl(ROOT, url)).toBe(join(ROOT, ...segments))
    })
  })

  describe('refusals', () => {
    it('404s when no library is open', () => {
      expect(statusOf(null, 'cull://library/a.jpg')).toBe(404)
    })

    // Percent-encoded dots survive URL normalisation, so this is the case the
    // path check actually has to stop.
    it('403s an encoded traversal', () => {
      expect(statusOf(ROOT, 'cull://library/%2E%2E%2F%2E%2E%2Fetc%2Fpasswd')).toBe(403)
    })

    it('403s an encoded escape into a prefix-sharing sibling', () => {
      expect(statusOf(ROOT, 'cull://library/%2E%2E%2FNorvegia-backup%2Fsecret.jpg')).toBe(403)
    })

    it('404s an unknown host', () => {
      expect(statusOf(ROOT, 'cull://elsewhere/a.jpg')).toBe(404)
    })

    it('400s a different scheme', () => {
      expect(statusOf(ROOT, 'file:///etc/passwd')).toBe(400)
    })

    it('404s an empty path', () => {
      expect(statusOf(ROOT, 'cull://library/')).toBe(404)
    })
  })
})
