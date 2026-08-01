/**
 * Photos are served over a custom scheme rather than `file://`.
 *
 * `file://` would hand the renderer the whole filesystem; this scheme resolves
 * every request against the open library root and refuses anything outside it.
 * The URL builder lives here because the renderer needs it too.
 */

export const CULL_SCHEME = 'cull'

/** The only host served. Anything else is a 404. */
export const LIBRARY_HOST = 'library'

/** Builds the URL that goes in an `<img src>`, from a library-relative path. */
export function cullUrl(relativePath: string): string {
  const encoded = relativePath.split('/').map(encodeURIComponent).join('/')
  return `${CULL_SCHEME}://${LIBRARY_HOST}/${encoded}`
}
