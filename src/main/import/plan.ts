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
 *
 * A RAW follows the day of the JPG it is paired with. The script bucketed every
 * file by its own date, which split a pair across two days whenever exiftool
 * could read the JPG but not the RAW — and a split pair never pairs, so the
 * photo would later export as "RAW missing". Culling happens on the JPG, so the
 * JPG's date is the authoritative one for the pair. A RAW with no matching JPG
 * still uses its own date.
 */
export function buildImportPlan(
  candidates: ImportCandidate[],
  dayByPath: ReadonlyMap<string, string>
): ImportPlan {
  const dayByJpgStem = jpgDaysByStem(candidates, dayByPath)

  const items: ImportPlanItem[] = candidates.map((candidate) => {
    const ownDay = dayByPath.get(candidate.srcPath) ?? UNKNOWN_DAY
    const day =
      candidate.kind === 'raw' ? (dayByJpgStem.get(candidate.stem.toLowerCase()) ?? ownDay) : ownDay

    return { ...candidate, day }
  })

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

/**
 * Day of each JPG, keyed by lowercased stem — pairing is case-insensitive
 * because the script's globs ran under `nocaseglob`.
 *
 * If a card somehow holds two JPGs with the same stem (`A.jpg` and `A.JPEG`),
 * the first in scan order wins, so the result does not depend on readdir luck.
 */
function jpgDaysByStem(
  candidates: ImportCandidate[],
  dayByPath: ReadonlyMap<string, string>
): Map<string, string> {
  const days = new Map<string, string>()

  for (const candidate of candidates) {
    if (candidate.kind !== 'jpg') continue

    const key = candidate.stem.toLowerCase()
    if (days.has(key)) continue

    days.set(key, dayByPath.get(candidate.srcPath) ?? UNKNOWN_DAY)
  }

  return days
}
