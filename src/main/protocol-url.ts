/**
 * URL rules for the `cull://` scheme, kept apart from the Electron wiring so
 * they can be tested without an Electron runtime — and so a stray top-level
 * use of `net` or `protocol` can never creep into the test path.
 */
import { CULL_SCHEME, LIBRARY_HOST } from '@shared/protocol'
import { resolveInLibrary } from './library/paths'

export class CullUrlError extends Error {
  constructor(
    message: string,
    readonly status: number
  ) {
    super(message)
    this.name = 'CullUrlError'
  }
}

/**
 * Maps a `cull://` URL to an absolute path inside the library.
 *
 * Pure, so the refusal rules can be tested without an Electron runtime.
 */
export function resolveCullUrl(libraryRoot: string | null, rawUrl: string): string {
  if (!libraryRoot) throw new CullUrlError('No library is open', 404)

  let url: URL
  try {
    url = new URL(rawUrl)
  } catch {
    throw new CullUrlError('Malformed URL', 400)
  }

  if (url.protocol !== `${CULL_SCHEME}:`) throw new CullUrlError('Wrong scheme', 400)
  if (url.host !== LIBRARY_HOST) throw new CullUrlError('Unknown host', 404)

  const relative = url.pathname
    .replace(/^\//, '')
    .split('/')
    .map((segment) => safeDecode(segment))
    .join('/')

  if (!relative) throw new CullUrlError('No path', 404)

  try {
    return resolveInLibrary(libraryRoot, relative)
  } catch {
    // resolveInLibrary refuses traversal, absolute paths, and sibling
    // directories that merely share the root as a string prefix.
    throw new CullUrlError('Outside the library', 403)
  }
}

function safeDecode(segment: string): string {
  try {
    return decodeURIComponent(segment)
  } catch {
    throw new CullUrlError('Malformed URL', 400)
  }
}
