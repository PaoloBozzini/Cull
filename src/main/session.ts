import { join } from 'node:path'
import { app } from 'electron'
import type { DaySummary, Flags, PhotoWithFlags } from '@shared/library'
import type { ExportMode, ExportPlan, ExportSummary } from '@shared/export'
import type { RescanSummary } from '@shared/rescan'
import type { LibraryInfo } from '@shared/ipc'
import { openLibrary, type LibraryHandle } from './library'
import { rememberLibrary } from './library/recent'
import { asDay, asFilter, asFlagPatch, asPhotoId } from './validate'
import { executeExport, planExport as buildPlan } from './export'
import { rescanLibrary } from './import'

/**
 * One library is open at a time. The protocol handler reads {@link libraryRoot}
 * to decide which root a `cull://` request is allowed to touch, so closing a
 * library also revokes access to its files.
 */
let current: LibraryHandle | null = null

function recentLibrariesPath(): string {
  return join(app.getPath('userData'), 'recent-libraries.json')
}

export function libraryRoot(): string | null {
  return current?.root ?? null
}

function requireLibrary(): LibraryHandle {
  if (!current) throw new Error('No library is open')
  return current
}

export function open(root: string): LibraryInfo {
  current?.close()
  current = openLibrary(root)
  rememberLibrary(recentLibrariesPath(), current.root)

  return { root: current.root, name: current.name, days: current.listDays() }
}

export function close(): void {
  current?.close()
  current = null
}

export function listDays(): DaySummary[] {
  return requireLibrary().listDays()
}

export function listPhotos(day: unknown, filter: unknown): PhotoWithFlags[] {
  return requireLibrary().listPhotos(asDay(day), asFilter(filter))
}

export function setFlags(photoId: unknown, patch: unknown): Flags {
  return requireLibrary().setFlags(asPhotoId(photoId), asFlagPatch(patch))
}

export function planExport(): ExportPlan {
  return buildPlan(requireLibrary())
}

export function runExport(mode: ExportMode): Promise<ExportSummary> {
  const library = requireLibrary()
  return executeExport(buildPlan(library), library.root, mode)
}

export async function rescan(): Promise<RescanSummary> {
  const library = requireLibrary()
  const { daysScanned, registered, lowresCreated, unpaired, nowMissing, restored, failures } =
    await rescanLibrary(library)
  return { daysScanned, registered, lowresCreated, unpaired, nowMissing, restored, failures }
}
