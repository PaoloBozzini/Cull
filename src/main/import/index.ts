import type { ImportPlan } from '@shared/import'
import { readCaptureDays, type TagReader } from './exif'
import { buildImportPlan } from './plan'
import { listImportCandidates } from './scan'

/**
 * Scans the top level of a source folder and buckets every importable file by
 * capture date. Reads only — nothing is written until the import runs.
 */
export async function scanSource(sourceDir: string, tool?: TagReader): Promise<ImportPlan> {
  const candidates = listImportCandidates(sourceDir)
  const dayByPath = await readCaptureDays(
    candidates.map((candidate) => candidate.srcPath),
    tool
  )
  return buildImportPlan(candidates, dayByPath)
}

export { endExifTool } from './exif'
export { executeImport, type ProgressListener } from './execute'
export { registerDay, registerDays, type RegistrationResult } from './register'
export { generateLowres, LOWRES_MAX_WIDTH, LOWRES_QUALITY } from './lowres'
export { findRawFor } from './pairing'
export { rescanLibrary, listDayDirectories, type RescanResult } from './rescan'
