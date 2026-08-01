import { RAW_EXTENSIONS } from '@shared/import'

const RAW_EXTS = new Set<string>(RAW_EXTENSIONS)

function splitName(fileName: string): { stem: string; ext: string } {
  const dot = fileName.lastIndexOf('.')
  if (dot <= 0) return { stem: fileName, ext: '' }
  return { stem: fileName.slice(0, dot), ext: fileName.slice(dot + 1).toLowerCase() }
}

/**
 * Finds the RAW belonging to a JPG stem, among the filenames in that day's RAW
 * directory.
 *
 * Mirrors the lookup in sync_selected.sh:
 *
 *     for ext in "${RAW_EXTS[@]}"; do
 *         for cand in "$raw_dir/$stem".$ext; do ...
 *
 * which ran under `nocaseglob`, so both the stem and the extension match
 * case-insensitively. Extensions are tried in the script's order, so a stem
 * with two RAWs resolves the same way the script resolved it.
 */
export function findRawFor(stem: string, rawFileNames: readonly string[]): string | null {
  const wanted = stem.toLowerCase()

  const candidates = rawFileNames.filter((fileName) => {
    const parsed = splitName(fileName)
    return parsed.stem.toLowerCase() === wanted && RAW_EXTS.has(parsed.ext)
  })

  for (const ext of RAW_EXTENSIONS) {
    const match = candidates.find((fileName) => splitName(fileName).ext === ext)
    if (match) return match
  }

  return null
}
