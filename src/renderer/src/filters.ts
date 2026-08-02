import { COLOR_LABELS, type PhotoFilter } from '@shared/library'

export interface FilterChoice {
  label: string
  filter: PhotoFilter
}

export const SIMPLE_FILTERS: FilterChoice[] = [
  { label: 'All', filter: { kind: 'all' } },
  { label: 'Picks', filter: { kind: 'picks' } },
  { label: 'Rejects', filter: { kind: 'rejects' } },
  { label: 'Unflagged', filter: { kind: 'unflagged' } }
]

export const RATING_THRESHOLDS = [1, 2, 3, 4, 5] as const
export const FILTER_COLORS = COLOR_LABELS

/** Two filters are the same choice, so the right chip lights up. */
export function sameFilter(a: PhotoFilter, b: PhotoFilter): boolean {
  if (a.kind !== b.kind) return false
  if (a.kind === 'rating' && b.kind === 'rating') return a.min === b.min
  if (a.kind === 'color' && b.kind === 'color') return a.color === b.color
  return true
}

/** `124 of 812` while narrowed, plain `812` when showing everything. */
export function countLabel(filter: PhotoFilter, shown: number, dayTotal: number): string {
  return filter.kind === 'all' ? String(dayTotal) : `${shown} of ${dayTotal}`
}
