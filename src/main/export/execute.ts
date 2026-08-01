import { mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { ImportFailure } from '@shared/import'
import {
  SELECTED_DIR,
  SELECTED_SUBDIRS,
  type ExportMode,
  type ExportPlan,
  type ExportSummary
} from '@shared/export'
import { resolveInLibrary } from '../library/paths'
import { transferFile } from '../transfer'

/**
 * Writes a plan into `Selected/`.
 *
 * `Edited/` is created empty, as the script created it: it is where your edited
 * versions go, and the app never writes there.
 */
export async function executeExport(
  plan: ExportPlan,
  libraryRoot: string,
  mode: ExportMode
): Promise<ExportSummary> {
  const root = resolve(libraryRoot)
  const selectedPath = resolveInLibrary(root, SELECTED_DIR)

  for (const subdir of SELECTED_SUBDIRS) {
    await mkdir(resolveInLibrary(root, `${SELECTED_DIR}/${subdir}`), { recursive: true })
  }

  const failures: ImportFailure[] = []
  let jpgExported = 0
  let rawCopied = 0
  let skipped = 0

  for (const item of plan.items) {
    try {
      const jpgResult = await transferFile(
        resolveInLibrary(root, item.jpgSource),
        resolveInLibrary(root, item.jpgDest),
        mode
      )
      if (jpgResult === 'transferred') jpgExported += 1
      else skipped += 1

      if (item.rawSource && item.rawDest) {
        const rawResult = await transferFile(
          resolveInLibrary(root, item.rawSource),
          resolveInLibrary(root, item.rawDest),
          mode
        )
        if (rawResult === 'transferred') rawCopied += 1
        else skipped += 1
      }
    } catch (cause) {
      failures.push({
        fileName: item.jpgSource,
        reason: cause instanceof Error ? cause.message : String(cause)
      })
    }
  }

  return {
    mode,
    jpgExported,
    rawCopied,
    rawMissing: plan.counts.missingRaw,
    skipped,
    failures,
    selectedPath
  }
}
