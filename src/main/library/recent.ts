import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

/**
 * The one piece of state that cannot live inside a library: which libraries
 * exist. Kept as a plain JSON file so it is trivially inspectable.
 *
 * The store path is injected rather than read from `app.getPath('userData')`
 * so this stays testable without an Electron runtime.
 */

const MAX_ENTRIES = 10

export interface RecentLibrary {
  path: string
  openedAt: string
}

export function readRecentLibraries(storePath: string): RecentLibrary[] {
  let raw: string
  try {
    raw = readFileSync(storePath, 'utf8')
  } catch {
    return []
  }

  try {
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter(
      (entry): entry is RecentLibrary =>
        typeof entry === 'object' &&
        entry !== null &&
        typeof (entry as RecentLibrary).path === 'string' &&
        typeof (entry as RecentLibrary).openedAt === 'string'
    )
  } catch {
    // A corrupt list is not worth failing a launch over.
    return []
  }
}

/** Moves `libraryPath` to the front, de-duplicated, and trims the tail. */
export function rememberLibrary(
  storePath: string,
  libraryPath: string,
  openedAt = new Date().toISOString()
): RecentLibrary[] {
  const rest = readRecentLibraries(storePath).filter((entry) => entry.path !== libraryPath)
  const next = [{ path: libraryPath, openedAt }, ...rest].slice(0, MAX_ENTRIES)

  mkdirSync(dirname(storePath), { recursive: true })
  writeFileSync(storePath, JSON.stringify(next, null, 2), 'utf8')
  return next
}
