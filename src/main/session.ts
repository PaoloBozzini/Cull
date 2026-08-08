import { join } from 'node:path'
import { app } from 'electron'
import type { DaySummary, Flags, PhotoWithFlags } from '@shared/library'
import { normalizeTag } from '@shared/library'
import type { ExportMode, ExportPlan, ExportSummary } from '@shared/export'
import type { Histogram } from '@shared/histogram'
import type { RescanSummary } from '@shared/rescan'
import type { RejectsSummary } from '@shared/rejects'
import type { LibraryInfo } from '@shared/ipc'
import { emptyHistogram } from '@shared/histogram'
import { openLibrary, type LibraryHandle } from './library'
import { resolveInLibrary } from './library/paths'
import { rememberLibrary } from './library/recent'
import { asDay, asFilter, asFlagPatch, asPhotoId } from './validate'
import { executeExport, planExport as buildPlan } from './export'
import { rescanLibrary } from './import'
import { trashRejects, type Trash } from './rejects'
import type { MetadataQueue } from './metadata'
import { computeHistogram } from './histogram'
import { readFullExif } from './import/exif'

/**
 * One library is open at a time. The protocol handler reads {@link libraryRoot}
 * to decide which root a `cull://` request is allowed to touch, so closing a
 * library also revokes access to its files.
 */
let current: LibraryHandle | null = null

/**
 * Where tag, rating and colour changes go on their way into the files. Set
 * once by {@link useMetadataQueue}, which is what hands over the exiftool
 * writer and the channel a failure is reported on.
 */
let queue: MetadataQueue | null = null

export function useMetadataQueue(created: MetadataQueue): void {
  queue = created
}

function recentLibrariesPath(): string {
  return join(app.getPath('userData'), 'recent-libraries.json')
}

export function libraryRoot(): string | null {
  return current?.root ?? null
}

/** The open library, for the metadata queue — which runs between keypresses. */
export function libraryHandle(): LibraryHandle | null {
  return current
}

function requireLibrary(): LibraryHandle {
  if (!current) throw new Error('No library is open')
  return current
}

/**
 * Both of these flush first: pending writes are keyed by photo id, and those
 * ids mean nothing once a different library is open.
 */
export async function open(root: string): Promise<LibraryInfo> {
  await flushMetadata()
  current?.close()
  current = openLibrary(root)
  rememberLibrary(recentLibrariesPath(), current.root)

  // Anything the last session did not finish writing. Non-empty means that
  // session ended — crashed, or was killed — between a tag reaching the
  // database and reaching the file.
  const pending = current.listPendingMetadata()
  if (pending.length > 0) {
    console.log(`[cull] ${pending.length} photo(s) with metadata to write into their files`)
    for (const photoId of pending) queue?.mark(photoId)
  }

  return { root: current.root, name: current.name, days: current.listDays() }
}

export async function close(): Promise<void> {
  await flushMetadata()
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
  const id = asPhotoId(photoId)
  const flags = requireLibrary().setFlags(id, asFlagPatch(patch))
  // Rating and colour are standard XMP fields, so they follow the photo out.
  queue?.mark(id)
  return flags
}

export function addTag(photoId: unknown, tag: unknown): string[] {
  const id = asPhotoId(photoId)
  const normalized = normalizeTag(tag)
  if (!normalized) throw new Error('Not a usable tag')

  const tags = requireLibrary().addTags(id, [normalized])
  queue?.mark(id)
  return tags
}

export function removeTag(photoId: unknown, tag: unknown): string[] {
  const id = asPhotoId(photoId)
  if (typeof tag !== 'string') throw new Error('tag must be a string')

  const tags = requireLibrary().removeTag(id, tag)
  queue?.mark(id)
  return tags
}

export function listTags(): string[] {
  return requireLibrary().listTags()
}

/** Writes anything still pending to the files. Called before quit. */
export function flushMetadata(): Promise<void> {
  return queue?.flush() ?? Promise.resolve()
}

/** How many rejects the Trash button would act on. Drives its confirmation. */
export function countRejects(): number {
  return requireLibrary().listRejected().length
}

export function deleteRejects(trash: Trash): Promise<RejectsSummary> {
  return trashRejects(requireLibrary(), trash)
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

export async function histogram(photoId: unknown): Promise<Histogram> {
  const library = requireLibrary()
  const photo = library.getPhoto(asPhotoId(photoId))
  if (!photo?.lowresPath) return emptyHistogram()
  return computeHistogram(resolveInLibrary(library.root, photo.lowresPath))
}

/**
 * The file an external editor should get: the RAW when there is one, since that
 * is what there is anything left to develop from, and the JPG otherwise.
 */
export function pathForEditing(photoId: unknown): string {
  const library = requireLibrary()
  const photo = library.getPhoto(asPhotoId(photoId))
  if (!photo) throw new Error('No such photo')
  return resolveInLibrary(library.root, photo.rawPath ?? photo.jpgPath)
}

/**
 * The full tag dump, read from the file rather than the database. Only the
 * fields the UI always shows are stored; the rest is a few tens of kilobytes
 * per photo and is cheap to re-read for the one frame being looked at.
 */
export async function fullExif(photoId: unknown): Promise<Record<string, string>> {
  const library = requireLibrary()
  const photo = library.getPhoto(asPhotoId(photoId))
  if (!photo) return {}
  return readFullExif(resolveInLibrary(library.root, photo.jpgPath))
}
