import { join } from 'node:path'
import { app } from 'electron'
import type { DaySummary, Flags, PhotoWithFlags } from '@shared/library'
import type { LibraryInfo } from '@shared/ipc'
import { openLibrary, type LibraryHandle } from './library'
import { rememberLibrary } from './library/recent'
import { asDay, asFilter, asFlagPatch, asPhotoId } from './validate'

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
