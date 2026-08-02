import { join, resolve, sep } from 'node:path'
import { describe, expect, it } from 'vitest'
import { PathEscapeError, databasePath, resolveInLibrary, toLibraryRelative } from './paths'

// Built from the platform's own separator: on Windows a leading "/" resolves
// onto the current drive, so a hardcoded POSIX string would not match.
const ROOT = resolve(sep, 'photos', 'Norvegia')

describe('resolveInLibrary', () => {
  it('resolves a normal in-library path', () => {
    expect(resolveInLibrary(ROOT, '2025-10-20/JPG/DSC_1234.jpg')).toBe(
      join(ROOT, '2025-10-20', 'JPG', 'DSC_1234.jpg')
    )
  })

  it('allows the library root itself', () => {
    expect(resolveInLibrary(ROOT, '.')).toBe(ROOT)
  })

  it('rejects a traversal escape', () => {
    expect(() => resolveInLibrary(ROOT, '../../etc/passwd')).toThrow(PathEscapeError)
  })

  it('rejects a traversal that starts inside the library', () => {
    expect(() => resolveInLibrary(ROOT, '2025-10-20/../../../etc/passwd')).toThrow(PathEscapeError)
  })

  it('rejects an absolute path outside the library', () => {
    expect(() => resolveInLibrary(ROOT, resolve(sep, 'etc', 'passwd'))).toThrow(PathEscapeError)
  })

  it('rejects a sibling directory sharing the root as a string prefix', () => {
    expect(() => resolveInLibrary(ROOT, '../Norvegia-backup/secret.jpg')).toThrow(PathEscapeError)
  })
})

describe('toLibraryRelative', () => {
  it('strips the library root', () => {
    expect(toLibraryRelative(ROOT, join(ROOT, '2025-10-20', 'RAW', 'DSC_1234.NEF'))).toBe(
      '2025-10-20/RAW/DSC_1234.NEF'
    )
  })

  it('rejects a path outside the library', () => {
    expect(() => toLibraryRelative(ROOT, resolve(sep, 'photos', 'Other', 'a.jpg'))).toThrow(
      PathEscapeError
    )
  })

  it('rejects the library root itself, which is not a photo', () => {
    expect(() => toLibraryRelative(ROOT, ROOT)).toThrow(PathEscapeError)
  })
})

/**
 * A library must open on a different platform than it was made on, which only
 * holds if stored paths never carry a native separator.
 */
describe('paths stored in the database', () => {
  it('never contain a backslash, whatever the platform', () => {
    const relative = toLibraryRelative(ROOT, join(ROOT, '2025-10-20', 'RAW', 'DSC_1234.NEF'))
    expect(relative).not.toContain('\\')
    expect(relative).toBe('2025-10-20/RAW/DSC_1234.NEF')
  })

  // Stored POSIX in, native path out — that conversion is the whole point.
  it('are accepted back with POSIX separators', () => {
    expect(resolveInLibrary(ROOT, '2025-10-20/JPG/A.jpg')).toBe(
      join(ROOT, '2025-10-20', 'JPG', 'A.jpg')
    )
  })

  it('round-trip through both directions unchanged', () => {
    const stored = '2025-10-20/JPG_lowres/DSC_1234_lowres.jpg'
    expect(toLibraryRelative(ROOT, resolveInLibrary(ROOT, stored))).toBe(stored)
  })
})

describe('databasePath', () => {
  it('sits in .cull inside the library', () => {
    expect(databasePath(ROOT)).toBe(join(ROOT, '.cull', 'cull.db'))
  })
})
