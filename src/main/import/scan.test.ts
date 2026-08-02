import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { classify, listImportCandidates, splitFileName } from './scan'

let dir: string

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'cull-scan-'))
})

afterEach(() => {
  rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
})

function touch(name: string): void {
  writeFileSync(join(dir, name), '')
}

function names(): string[] {
  return listImportCandidates(dir).map((candidate) => candidate.fileName)
}

describe('splitFileName', () => {
  it('lowercases the extension but leaves the stem alone', () => {
    expect(splitFileName('DSC_1234.NEF')).toEqual({ stem: 'DSC_1234', ext: 'nef' })
  })

  it('splits on the last dot', () => {
    expect(splitFileName('holiday.2025.jpg')).toEqual({ stem: 'holiday.2025', ext: 'jpg' })
  })

  it('handles a file with no extension', () => {
    expect(splitFileName('README')).toEqual({ stem: 'README', ext: '' })
  })
})

describe('classify', () => {
  it.each(['a.jpg', 'a.JPG', 'a.jpeg', 'a.JPEG'])('treats %s as a JPG', (name) => {
    expect(classify(name)).toBe('jpg')
  })

  it.each(['a.nef', 'a.NEF', 'a.cr2', 'a.CR2', 'a.arw', 'a.ARW', 'a.raf', 'a.RAF'])(
    'treats %s as a RAW',
    (name) => {
      expect(classify(name)).toBe('raw')
    }
  )

  it.each(['a.txt', 'a.mov', 'a.dng', 'a.png', 'a'])('ignores %s', (name) => {
    expect(classify(name)).toBe(null)
  })
})

describe('listImportCandidates', () => {
  it('picks up every extension from the script, in any case', () => {
    for (const name of ['a.jpg', 'b.JPG', 'c.jpeg', 'd.NEF', 'e.cr2', 'f.ARW', 'g.raf']) touch(name)
    expect(names()).toHaveLength(7)
  })

  it('ignores unrecognised file types', () => {
    touch('a.jpg')
    touch('notes.txt')
    touch('clip.MOV')
    expect(names()).toEqual(['a.jpg'])
  })

  // The script used `-maxdepth 1`.
  it('does not recurse into subdirectories', () => {
    touch('top.jpg')
    mkdirSync(join(dir, 'nested'))
    writeFileSync(join(dir, 'nested', 'deep.jpg'), '')

    expect(names()).toEqual(['top.jpg'])
  })

  // The script used `-type f`, which does not match symlinks.
  it('skips symlinks', () => {
    touch('real.jpg')
    symlinkSync(join(dir, 'real.jpg'), join(dir, 'link.jpg'))

    expect(names()).toEqual(['real.jpg'])
  })

  // Deliberate divergence: the script matched these on extension and would
  // have imported them as dateless photos.
  it('skips macOS AppleDouble sidecars and other dotfiles', () => {
    touch('DSC_0001.JPG')
    touch('._DSC_0001.JPG')
    touch('.hidden.jpg')

    expect(names()).toEqual(['DSC_0001.JPG'])
  })

  it('reports stem, lowercased extension and kind, preserving the original filename', () => {
    touch('DSC_1234.NEF')
    expect(listImportCandidates(dir)[0]).toMatchObject({
      fileName: 'DSC_1234.NEF',
      stem: 'DSC_1234',
      ext: 'nef',
      kind: 'raw',
      srcPath: join(dir, 'DSC_1234.NEF')
    })
  })

  it('returns a stable, name-sorted order', () => {
    for (const name of ['c.jpg', 'a.jpg', 'b.jpg']) touch(name)
    expect(names()).toEqual(['a.jpg', 'b.jpg', 'c.jpg'])
  })

  it('returns nothing for an empty folder', () => {
    expect(names()).toEqual([])
  })
})
