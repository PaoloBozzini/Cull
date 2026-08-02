import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { readRecentLibraries, rememberLibrary } from './recent'

let dir: string
let store: string

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'cull-recent-'))
  store = join(dir, 'nested', 'recent-libraries.json')
})

afterEach(() => {
  rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
})

describe('readRecentLibraries', () => {
  it('returns empty when the file does not exist', () => {
    expect(readRecentLibraries(store)).toEqual([])
  })

  it('returns empty for unparseable content rather than failing a launch', () => {
    writeFileSync(join(dir, 'bad.json'), '{not json')
    expect(readRecentLibraries(join(dir, 'bad.json'))).toEqual([])
  })

  it('drops entries that are not shaped like a library', () => {
    writeFileSync(
      join(dir, 'mixed.json'),
      JSON.stringify([{ path: '/a', openedAt: 'x' }, 42, null])
    )
    expect(readRecentLibraries(join(dir, 'mixed.json'))).toEqual([{ path: '/a', openedAt: 'x' }])
  })
})

describe('rememberLibrary', () => {
  it('creates the store directory on first write', () => {
    expect(rememberLibrary(store, '/photos/Norvegia', 'T1')).toEqual([
      { path: '/photos/Norvegia', openedAt: 'T1' }
    ])
    expect(readRecentLibraries(store)).toHaveLength(1)
  })

  it('moves a re-opened library to the front without duplicating it', () => {
    rememberLibrary(store, '/a', 'T1')
    rememberLibrary(store, '/b', 'T2')
    const result = rememberLibrary(store, '/a', 'T3')

    expect(result.map((entry) => entry.path)).toEqual(['/a', '/b'])
    expect(result[0]?.openedAt).toBe('T3')
  })

  it('keeps at most ten entries', () => {
    for (let i = 0; i < 12; i += 1) rememberLibrary(store, `/lib-${i}`, `T${i}`)

    const result = readRecentLibraries(store)
    expect(result).toHaveLength(10)
    expect(result[0]?.path).toBe('/lib-11')
  })
})
