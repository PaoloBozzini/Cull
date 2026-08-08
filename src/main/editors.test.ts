import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { addEditor, editorName, readEditors } from './editors'

let dir: string
let store: string

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'cull-editors-'))
  store = join(dir, 'nested', 'editors.json')
})

afterEach(() => {
  rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
})

describe('readEditors', () => {
  it('returns empty when the file does not exist', () => {
    expect(readEditors(store)).toEqual([])
  })

  it('returns empty for unparseable content rather than failing a launch', () => {
    writeFileSync(join(dir, 'bad.json'), '{not json')
    expect(readEditors(join(dir, 'bad.json'))).toEqual([])
  })

  it('drops entries that are not shaped like an editor', () => {
    writeFileSync(
      join(dir, 'mixed.json'),
      JSON.stringify([{ name: 'Affinity Photo 2', path: '/Applications/Affinity Photo 2.app' }, 42])
    )
    expect(readEditors(join(dir, 'mixed.json'))).toEqual([
      { name: 'Affinity Photo 2', path: '/Applications/Affinity Photo 2.app' }
    ])
  })
})

describe('editorName', () => {
  it('strips the app extension', () => {
    expect(editorName('/Applications/Affinity Photo 2.app')).toBe('Affinity Photo 2')
    expect(editorName('/opt/affinity/photo.exe')).toBe('photo')
  })

  it('leaves an extensionless binary alone', () => {
    expect(editorName('/usr/bin/gimp')).toBe('gimp')
  })
})

describe('addEditor', () => {
  it('creates the store directory on first write', () => {
    expect(addEditor(store, '/Applications/Affinity Photo 2.app')).toEqual([
      { name: 'Affinity Photo 2', path: '/Applications/Affinity Photo 2.app' }
    ])
    expect(readEditors(store)).toHaveLength(1)
  })

  it('keeps the order apps were added in', () => {
    addEditor(store, '/Applications/A.app')
    const result = addEditor(store, '/Applications/B.app')
    expect(result.map((entry) => entry.name)).toEqual(['A', 'B'])
  })

  it('does not duplicate an app that is already there', () => {
    addEditor(store, '/Applications/A.app')
    addEditor(store, '/Applications/B.app')
    const result = addEditor(store, '/Applications/A.app')

    expect(result.map((entry) => entry.name)).toEqual(['B', 'A'])
  })
})
