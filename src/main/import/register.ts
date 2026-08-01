import { mkdir, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { exiftool } from 'exiftool-vendored'
import { JPG_EXTENSIONS, type ImportFailure } from '@shared/import'
import type { LibraryHandle } from '../library'
import { resolveInLibrary } from '../library/paths'
import { extractExif } from './exif-subset'
import type { TagReader } from './exif'
import { generateLowres } from './lowres'
import { findRawFor } from './pairing'

const JPG_EXTS = new Set<string>(JPG_EXTENSIONS)

export interface RegistrationResult {
  /** Photos written to the database. */
  registered: number
  /** Proxies actually generated; an existing one is left alone. */
  lowresCreated: number
  /** JPG filenames with no matching RAW in the same day. */
  unpaired: string[]
  failures: ImportFailure[]
}

function isJpg(fileName: string): boolean {
  const dot = fileName.lastIndexOf('.')
  return dot > 0 && !fileName.startsWith('.') && JPG_EXTS.has(fileName.slice(dot + 1).toLowerCase())
}

async function readDirOrEmpty(path: string): Promise<string[]> {
  try {
    return await readdir(path)
  } catch {
    return []
  }
}

/**
 * Walks one day of an already-organised library: pairs each JPG with its RAW,
 * generates the missing proxies, and records everything in the database.
 *
 * It reads the library rather than the import plan, so a day can be re-scanned
 * on its own and a hand-dropped file is picked up the same way an imported one
 * is.
 */
export async function registerDay(
  library: LibraryHandle,
  day: string,
  tool: TagReader = exiftool
): Promise<RegistrationResult> {
  const jpgDir = resolveInLibrary(library.root, join(day, 'JPG'))
  const rawDir = resolveInLibrary(library.root, join(day, 'RAW'))
  const lowresDir = resolveInLibrary(library.root, join(day, 'JPG_lowres'))

  const jpgFiles = (await readDirOrEmpty(jpgDir)).filter(isJpg).sort()
  if (jpgFiles.length === 0) {
    return { registered: 0, lowresCreated: 0, unpaired: [], failures: [] }
  }

  await mkdir(lowresDir, { recursive: true })

  const rawFiles = await readDirOrEmpty(rawDir)
  const result: RegistrationResult = {
    registered: 0,
    lowresCreated: 0,
    unpaired: [],
    failures: []
  }

  for (const fileName of jpgFiles) {
    const stem = fileName.slice(0, fileName.lastIndexOf('.'))

    try {
      const rawFile = findRawFor(stem, rawFiles)
      if (!rawFile) result.unpaired.push(fileName)

      const lowresName = `${stem}_lowres.jpg`
      const lowres = await generateLowres(join(jpgDir, fileName), join(lowresDir, lowresName))
      if (lowres.created) result.lowresCreated += 1

      const tags = await tool.read(join(jpgDir, fileName)).catch(() => ({}))

      library.upsertPhoto({
        day,
        stem,
        jpgPath: `${day}/JPG/${fileName}`,
        rawPath: rawFile ? `${day}/RAW/${rawFile}` : null,
        lowresPath: `${day}/JPG_lowres/${lowresName}`,
        width: lowres.width,
        height: lowres.height,
        exifJson: JSON.stringify(extractExif(tags))
      })
      result.registered += 1
    } catch (cause) {
      result.failures.push({
        fileName,
        reason: cause instanceof Error ? cause.message : String(cause)
      })
    }
  }

  return result
}

/** Registers several days, accumulating one result. */
export async function registerDays(
  library: LibraryHandle,
  days: readonly string[],
  tool?: TagReader
): Promise<RegistrationResult> {
  const total: RegistrationResult = {
    registered: 0,
    lowresCreated: 0,
    unpaired: [],
    failures: []
  }

  for (const day of days) {
    const result = await registerDay(library, day, tool)
    total.registered += result.registered
    total.lowresCreated += result.lowresCreated
    total.unpaired.push(...result.unpaired)
    total.failures.push(...result.failures)
  }

  return total
}
