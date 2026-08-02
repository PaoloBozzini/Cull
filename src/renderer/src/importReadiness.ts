/**
 * Why an import cannot start yet.
 *
 * A disabled button that does not say what is missing is a guessing game, and
 * the import needs two separate things chosen in two different places.
 */

export type ImportBlocker = 'source' | 'library' | 'running' | null

export function importBlocker(options: {
  source: string | null
  libraryRoot: string | null
  running: boolean
}): ImportBlocker {
  if (options.running) return 'running'
  // Source first: the library is usually already open, so the missing half is
  // almost always the card.
  if (!options.source) return 'source'
  if (!options.libraryRoot) return 'library'
  return null
}

export function blockerMessage(blocker: ImportBlocker): string | null {
  switch (blocker) {
    case 'source':
      return 'Choose a folder to import from'
    case 'library':
      return 'Open a library to import into'
    case 'running':
      return null
    case null:
      return null
  }
}
