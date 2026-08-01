import type { ImportCandidate, ImportPlan, ImportPlanItem } from '@shared/import'
import { UNKNOWN_DAY } from '@shared/library'

/**
 * Sorts day buckets ascending, keeping the unknown-date bucket last so it never
 * sits between two real dates in the tree.
 */
export function sortDays(days: Iterable<string>): string[] {
  return [...days].sort((a, b) => {
    if (a === UNKNOWN_DAY) return 1
    if (b === UNKNOWN_DAY) return -1
    return a.localeCompare(b)
  })
}

/**
 * Pairs each scanned file with its day bucket. Pure — no disk access — so the
 * bucketing rules can be tested without an exiftool process.
 *
 * Files missing from `dayByPath` fall into the unknown bucket, matching the
 * script's `[[ -z "$date_taken" ]] && date_taken="sconosciuta"`.
 */
export function buildImportPlan(
  candidates: ImportCandidate[],
  dayByPath: ReadonlyMap<string, string>
): ImportPlan {
  const items: ImportPlanItem[] = candidates.map((candidate) => ({
    ...candidate,
    day: dayByPath.get(candidate.srcPath) ?? UNKNOWN_DAY
  }))

  return {
    items,
    days: sortDays(new Set(items.map((item) => item.day))),
    counts: {
      jpg: items.filter((item) => item.kind === 'jpg').length,
      raw: items.filter((item) => item.kind === 'raw').length,
      unknownDate: items.filter((item) => item.day === UNKNOWN_DAY).length
    }
  }
}
