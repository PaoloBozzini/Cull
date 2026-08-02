import { existsSync } from 'node:fs'
import { readdir } from 'node:fs/promises'
import { SELECTED_DIR } from '@shared/export'
import type { LibraryHandle } from '../library'
import { CULL_DIR, resolveInLibrary } from '../library/paths'
import type { TagReader } from './exif'
import { registerDays, type RegistrationResult } from './register'

export interface RescanResult extends RegistrationResult {
  daysScanned: number
  /** Photos whose JPG has disappeared since the last scan. */
  nowMissing: number
  /** Photos that were marked missing and have come back. */
  restored: number
}

/**
 * Day directories as they exist on disk, rather than as the database remembers
 * them, so a folder dropped in by hand is picked up.
 *
 * `Selected/` is excluded because it is output, and would otherwise be
 * re-imported as if it were a day. `.cull/` holds the database.
 */
export async function listDayDirectories(root: string): Promise<string[]> {
  const entries = await readdir(root, { withFileTypes: true })

  return entries
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .filter((name) => name !== SELECTED_DIR && name !== CULL_DIR && !name.startsWith('.'))
    .sort()
}

/**
 * Brings the database back in line with the library on disk.
 *
 * Adopts files that were added by hand, regenerates proxies that went missing,
 * and marks rows whose JPG has disappeared. Nothing is ever deleted: the flags
 * on a row are the user's work, and an unplugged drive must not destroy a cull.
 */
export async function rescanLibrary(
  library: LibraryHandle,
  tool?: TagReader
): Promise<RescanResult> {
  const days = await listDayDirectories(library.root)

  // Reconcile before registering. Registration clears `missing_at` as a side
  // effect of the upsert, so doing it first would make `restored` unreachable —
  // a returning file would be silently un-marked and never counted.
  let nowMissing = 0
  let restored = 0

  for (const photo of library.listAllPhotos()) {
    const present = existsSync(resolveInLibrary(library.root, photo.jpgPath))

    if (!present && photo.missingAt === null) {
      library.setMissing(photo.id, new Date().toISOString())
      nowMissing += 1
    } else if (present && photo.missingAt !== null) {
      library.setMissing(photo.id, null)
      restored += 1
    }
  }

  const registration = await registerDays(library, days, tool)

  return { ...registration, daysScanned: days.length, nowMissing, restored }
}
