import { mkdir } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import type {
  ImportFailure,
  ImportMode,
  ImportPlan,
  ImportProgress,
  TransferSummary
} from '@shared/import'
import { resolveInLibrary } from '../library/paths'
import { DAY_SUBDIRS, destinationFor } from './destination'
import { transferFile } from '../transfer'

export type ProgressListener = (progress: ImportProgress) => void

/**
 * Writes a scanned plan into the library.
 *
 * Files are processed one at a time: a card is the bottleneck, and serial work
 * keeps progress honest and the summary counts matching what is on disk.
 *
 * A file that fails is recorded and the run continues — one unreadable frame
 * on a card should not cost the other 800.
 */
export async function executeImport(
  plan: ImportPlan,
  libraryRoot: string,
  mode: ImportMode,
  onProgress?: ProgressListener
): Promise<TransferSummary> {
  const root = resolve(libraryRoot)
  await createDayDirectories(root, plan.days)

  const failures: ImportFailure[] = []
  const touchedDays = new Set<string>()
  let imported = 0
  let skipped = 0

  for (const [index, item] of plan.items.entries()) {
    onProgress?.({
      done: index,
      total: plan.items.length,
      fileName: item.fileName,
      day: item.day
    })

    try {
      const destPath = resolveInLibrary(root, destinationFor(item))
      const result = await transferFile(item.srcPath, destPath, mode)

      if (result === 'transferred') {
        imported += 1
        touchedDays.add(item.day)
      } else {
        skipped += 1
      }
    } catch (cause) {
      failures.push({
        fileName: item.fileName,
        reason: cause instanceof Error ? cause.message : String(cause)
      })
    }
  }

  onProgress?.({
    done: plan.items.length,
    total: plan.items.length,
    fileName: '',
    day: ''
  })

  return {
    mode,
    imported,
    skipped,
    failures,
    days: plan.days.filter((day) => touchedDays.has(day))
  }
}

/**
 * Creates RAW, JPG and JPG_lowres for every day in the plan up front, as the
 * script's `mkdir -p` did per file. JPG_lowres is created empty here; #5 fills
 * it.
 */
async function createDayDirectories(root: string, days: string[]): Promise<void> {
  for (const day of days) {
    for (const subdir of DAY_SUBDIRS) {
      await mkdir(resolveInLibrary(root, join(day, subdir)), { recursive: true })
    }
  }
}
