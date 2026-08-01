import { describe, expect, it } from 'vitest'
import { PathEscapeError, databasePath, resolveInLibrary, toLibraryRelative } from './paths'

const ROOT = '/photos/Norvegia'

describe('resolveInLibrary', () => {
  it('resolves a normal in-library path', () => {
    expect(resolveInLibrary(ROOT, '2025-10-20/JPG/DSC_1234.jpg')).toBe(
      '/photos/Norvegia/2025-10-20/JPG/DSC_1234.jpg'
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
    expect(() => resolveInLibrary(ROOT, '/etc/passwd')).toThrow(PathEscapeError)
  })

  it('rejects a sibling directory sharing the root as a string prefix', () => {
    expect(() => resolveInLibrary(ROOT, '../Norvegia-backup/secret.jpg')).toThrow(PathEscapeError)
  })
})

describe('toLibraryRelative', () => {
  it('strips the library root', () => {
    expect(toLibraryRelative(ROOT, '/photos/Norvegia/2025-10-20/RAW/DSC_1234.NEF')).toBe(
      '2025-10-20/RAW/DSC_1234.NEF'
    )
  })

  it('rejects a path outside the library', () => {
    expect(() => toLibraryRelative(ROOT, '/photos/Other/a.jpg')).toThrow(PathEscapeError)
  })

  it('rejects the library root itself, which is not a photo', () => {
    expect(() => toLibraryRelative(ROOT, ROOT)).toThrow(PathEscapeError)
  })
})

describe('databasePath', () => {
  it('sits in .cull inside the library', () => {
    expect(databasePath(ROOT)).toBe('/photos/Norvegia/.cull/cull.db')
  })
})
