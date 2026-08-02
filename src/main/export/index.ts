import type { ExportPlan } from '@shared/export'
import type { LibraryHandle } from '../library'
import { buildExportPlan, type PickedPhoto } from './plan'

/**
 * Builds the export plan for a library's picks.
 *
 * Only `pick = 'pick'` selects a photo. Ratings and colour labels are for
 * sorting during a cull; they do not decide what gets exported.
 */
export function planExport(library: LibraryHandle): ExportPlan {
  const picked: PickedPhoto[] = library
    .listDays()
    .flatMap((day) => library.listPhotos(day.day, { kind: 'picks' }))
    .map((photo) => ({
      id: photo.id,
      day: photo.day,
      jpgPath: photo.jpgPath,
      rawPath: photo.rawPath
    }))

  return buildExportPlan(picked)
}

export { buildExportPlan, type PickedPhoto } from './plan'
export { executeExport } from './execute'
