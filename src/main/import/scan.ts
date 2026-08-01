import { readdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import {
  JPG_EXTENSIONS,
  RAW_EXTENSIONS,
  type ImportCandidate,
  type PhotoKind
} from '@shared/import'

const KIND_BY_EXT = new Map<string, PhotoKind>([
  ...JPG_EXTENSIONS.map((ext) => [ext, 'jpg'] as const),
  ...RAW_EXTENSIONS.map((ext) => [ext, 'raw'] as const)
])

/** Splits `DSC_1234.NEF` into `DSC_1234` and `nef`. */
export function splitFileName(fileName: string): { stem: string; ext: string } {
  const dot = fileName.lastIndexOf('.')
  if (dot <= 0) return { stem: fileName, ext: '' }
  return { stem: fileName.slice(0, dot), ext: fileName.slice(dot + 1).toLowerCase() }
}

export function classify(fileName: string): ImportCandidate['kind'] | null {
  return KIND_BY_EXT.get(splitFileName(fileName).ext) ?? null
}

/**
 * Lists importable files in the top level of `sourceDir`, mirroring
 * `find "$SOURCE_DIR" -maxdepth 1 -type f \( -iname "*.jpg" -o ... \)`.
 *
 * Not recursive, and directories and symlinks are skipped, exactly as
 * `-maxdepth 1 -type f` did.
 *
 * Dotfiles are skipped, which the script did not do. macOS writes AppleDouble
 * sidecars named `._DSC_1234.JPG` onto FAT/exFAT cards; the script matched
 * them on extension and would have imported them as dateless photos.
 */
export function listImportCandidates(sourceDir: string): ImportCandidate[] {
  const root = resolve(sourceDir)
  const candidates: ImportCandidate[] = []

  for (const entry of readdirSync(root, { withFileTypes: true })) {
    if (!entry.isFile()) continue
    if (entry.name.startsWith('.')) continue

    const { stem, ext } = splitFileName(entry.name)
    const kind = KIND_BY_EXT.get(ext)
    if (!kind) continue

    candidates.push({
      srcPath: join(root, entry.name),
      fileName: entry.name,
      stem,
      ext,
      kind
    })
  }

  return candidates.sort((a, b) => a.fileName.localeCompare(b.fileName))
}
