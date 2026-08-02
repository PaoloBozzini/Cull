import { SELECTED_DIR, type ExportPlan, type ExportPlanItem } from '@shared/export'
import { UNKNOWN_DAY } from '@shared/library'

/** The minimum a picked photo has to tell us. */
export interface PickedPhoto {
  id: number
  day: string
  /** Library-relative, e.g. `2025-10-20/JPG/DSC_1234.JPG`. */
  jpgPath: string
  rawPath: string | null
}

/** Operates on the POSIX, library-relative paths held in the database. */
function baseName(path: string): string {
  return path.slice(path.lastIndexOf('/') + 1)
}

function splitName(fileName: string): { stem: string; ext: string } {
  const dot = fileName.lastIndexOf('.')
  if (dot <= 0) return { stem: fileName, ext: '' }
  return { stem: fileName.slice(0, dot), ext: fileName.slice(dot + 1) }
}

/**
 * Order matters, because collision naming depends on who gets a plain stem
 * first. The script walked days from `find | sort`, then within each day ran
 * `for jpg in "$jpg_dir"/+*.jpg "$jpg_dir"/+*.jpeg` — so every `.jpg` in a day
 * was processed before any `.jpeg`, each group in glob (byte) order.
 */
function compare(a: PickedPhoto, b: PickedPhoto): number {
  if (a.day !== b.day) {
    if (a.day === UNKNOWN_DAY) return 1
    if (b.day === UNKNOWN_DAY) return -1
    return a.day < b.day ? -1 : 1
  }

  const groupA = splitName(baseName(a.jpgPath)).ext.toLowerCase() === 'jpeg' ? 1 : 0
  const groupB = splitName(baseName(b.jpgPath)).ext.toLowerCase() === 'jpeg' ? 1 : 0
  if (groupA !== groupB) return groupA - groupB

  const nameA = baseName(a.jpgPath)
  const nameB = baseName(b.jpgPath)
  if (nameA === nameB) return 0
  return nameA < nameB ? -1 : 1
}

/**
 * Works out where every picked photo lands under `Selected/`. Pure — no disk
 * access — so the naming rules can be tested directly against the script's.
 *
 * Details carried over from `sync_selected.sh` exactly:
 *
 * - both extensions are **lowercased** at the destination. The JPG obviously
 *   so (`$jext_lc`). The RAW less obviously: the script found it with
 *
 *       for cand in "$raw_dir/$stem".$ext   # $ext from (nef cr2 arw raf)
 *
 *   which holds no glob metacharacters, so pathname expansion never runs and
 *   `nocaseglob` does nothing. `$cand` stays the literal lowercase pattern,
 *   `[[ -f ]]` matches only because macOS volumes are case-insensitive, and
 *   `${raw_src##*.}` then yields the pattern's extension rather than the
 *   file's. So `A.ARW` is written out as `A.arw`. Verified by diffing against
 *   the real script.
 * - a taken stem becomes `<stem>__<day>` for **both** files, so the pair stays
 *   together
 *
 * One detail is deliberately better. The script checked for a collision once;
 * if `<stem>__<day>` was also taken, `cp -pn` silently dropped the file. This
 * keeps counting — `_2`, `_3` — so nothing is lost quietly.
 */
export function buildExportPlan(picked: readonly PickedPhoto[]): ExportPlan {
  const items: ExportPlanItem[] = []
  const missingRaw: string[] = []
  const taken = new Set<string>()
  let renamed = 0

  for (const photo of [...picked].sort(compare)) {
    const jpgFile = baseName(photo.jpgPath)
    const { stem, ext } = splitName(jpgFile)
    const jpgExt = ext.toLowerCase()

    // Lowercased, matching the literal pattern the script matched against.
    const rawExt = photo.rawPath ? splitName(baseName(photo.rawPath)).ext.toLowerCase() : null
    if (!photo.rawPath) missingRaw.push(jpgFile)

    const destStem = claimStem(taken, stem, photo.day, jpgExt, rawExt)
    if (destStem !== stem) renamed += 1

    items.push({
      photoId: photo.id,
      day: photo.day,
      jpgSource: photo.jpgPath,
      rawSource: photo.rawPath,
      jpgDest: `${SELECTED_DIR}/JPG/${destStem}.${jpgExt}`,
      rawDest: rawExt ? `${SELECTED_DIR}/RAW/${destStem}.${rawExt}` : null,
      destStem
    })
  }

  return {
    items,
    missingRaw,
    counts: {
      jpg: items.length,
      raw: items.filter((item) => item.rawDest !== null).length,
      missingRaw: missingRaw.length,
      renamed
    }
  }
}

/**
 * Reserves a stem, disambiguating if it is already spoken for.
 *
 * The RAW destination is checked too, which the script did not do. Two days
 * holding `A.jpg`+`A.NEF` and `A.jpeg`+`A.NEF` produce distinct JPG names but
 * the same RAW name, and the script's `cp -pn` dropped the second RAW without
 * saying so.
 */
function claimStem(
  taken: Set<string>,
  stem: string,
  day: string,
  jpgExt: string,
  rawExt: string | null
): string {
  const free = (candidate: string): boolean =>
    !taken.has(key(candidate, jpgExt)) && (!rawExt || !taken.has(key(candidate, rawExt)))

  let candidate = stem
  if (!free(candidate)) {
    candidate = `${stem}__${day}`
    for (let n = 2; !free(candidate); n += 1) candidate = `${stem}__${day}_${n}`
  }

  taken.add(key(candidate, jpgExt))
  if (rawExt) taken.add(key(candidate, rawExt))
  return candidate
}

/**
 * Case-insensitive, because the script tested the destination with `-e` and
 * macOS volumes are case-insensitive by default — `A.jpg` and `a.JPG` are the
 * same file there.
 */
function key(stem: string, ext: string): string {
  return `${stem}.${ext}`.toLowerCase()
}
