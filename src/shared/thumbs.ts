/**
 * Grid thumbnails live beside the database, not among the photos, so the
 * library folder stays exactly the tree the scripts produced.
 */

export const THUMBS_DIR = '.cull/thumbs'

/**
 * Wide enough for a grid cell on a Retina display — cells are ~200-300 CSS px,
 * so 512 device pixels covers them without the browser downscaling a 1920px
 * proxy on every paint.
 */
export const THUMB_MAX_WIDTH = 512

/** Library-relative path of a photo's grid thumbnail. Derived, not stored. */
export function thumbPathFor(day: string, stem: string): string {
  return `${THUMBS_DIR}/${day}/${stem}.jpg`
}
