import { isAbsolute, relative, resolve, sep } from 'node:path'

/** Directory inside a library root holding the database. */
export const CULL_DIR = '.cull'
export const DB_FILENAME = 'cull.db'

export class PathEscapeError extends Error {
  constructor(candidate: string) {
    super(`Path escapes the library root: ${candidate}`)
    this.name = 'PathEscapeError'
  }
}

/**
 * Resolves a library-relative path to an absolute one, refusing anything that
 * would land outside the library. Every path crossing IPC goes through here.
 */
export function resolveInLibrary(libraryRoot: string, relativePath: string): string {
  const root = resolve(libraryRoot)
  // resolve() also handles an absolute `relativePath` — it wins outright, and
  // the prefix check below then rejects it.
  const candidate = resolve(root, relativePath)

  if (candidate !== root && !candidate.startsWith(root + sep)) {
    throw new PathEscapeError(relativePath)
  }
  return candidate
}

/**
 * Inverse of {@link resolveInLibrary}: an absolute path becomes the relative
 * form stored in the database. Refuses paths outside the library.
 *
 * The invariant the rest of the codebase relies on: **every path stored in the
 * database, and every path built as a string, is library-relative and uses
 * POSIX separators.** Native separators only exist after `resolveInLibrary`,
 * which is what hands a path to the filesystem. That is what lets a library
 * created on macOS open on Windows.
 */
export function toLibraryRelative(libraryRoot: string, absolutePath: string): string {
  const root = resolve(libraryRoot)
  const target = resolve(absolutePath)
  const rel = relative(root, target)

  if (rel === '' || rel.startsWith('..') || isAbsolute(rel)) {
    throw new PathEscapeError(absolutePath)
  }
  // Store POSIX separators so a library survives a move between platforms.
  return rel.split(sep).join('/')
}

export function databasePath(libraryRoot: string): string {
  return resolve(libraryRoot, CULL_DIR, DB_FILENAME)
}
