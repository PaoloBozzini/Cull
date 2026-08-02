import { isColorLabel, type FlagPatch, type PhotoFilter } from '@shared/library'

/**
 * Everything the renderer sends is rebuilt field by field rather than passed
 * through, so an unexpected key can never reach a SQL statement. The CHECK
 * constraints in the schema are the backstop, not the first line.
 */

export function asFlagPatch(value: unknown): FlagPatch {
  if (typeof value !== 'object' || value === null) return {}
  const { pick, rating, color } = value as Record<string, unknown>

  const patch: FlagPatch = {}
  if (pick === 'none' || pick === 'pick' || pick === 'reject') patch.pick = pick
  if (typeof rating === 'number' && Number.isInteger(rating) && rating >= 0 && rating <= 5) {
    patch.rating = rating
  }
  // `color` present-and-null is meaningful: it clears the label. Absent is not.
  if ('color' in value) {
    // Only the known labels, or an explicit clear.
    patch.color = isColorLabel(color) ? color : null
  }
  return patch
}

export function asFilter(value: unknown): PhotoFilter {
  if (typeof value !== 'object' || value === null) return { kind: 'all' }
  const { kind, min } = value as { kind?: unknown; min?: unknown }

  switch (kind) {
    case 'picks':
    case 'rejects':
    case 'unflagged':
      return { kind }
    case 'rating':
      return { kind: 'rating', min: typeof min === 'number' ? min : 0 }
    case 'color': {
      const { color } = value as { color?: unknown }
      return isColorLabel(color) ? { kind: 'color', color } : { kind: 'all' }
    }
    default:
      return { kind: 'all' }
  }
}

export function asPhotoId(value: unknown): number {
  if (typeof value !== 'number' || !Number.isInteger(value)) {
    throw new Error('photoId must be an integer')
  }
  return value
}

export function asDay(value: unknown): string {
  if (typeof value !== 'string') throw new Error('day must be a string')
  return value
}
