import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { ImportPlan, ImportPlanItem, ImportProgress } from '@shared/import'
import { UNKNOWN_DAY } from '@shared/library'
import { buildImportPlan } from './plan'
import { executeImport } from './execute'

let card: string
let library: string

beforeEach(() => {
  const base = mkdtempSync(join(tmpdir(), 'cull-exec-'))
  card = join(base, 'card')
  library = join(base, 'library')
  mkdirSync(card)
  mkdirSync(library)
})

afterEach(() => {
  rmSync(join(card, '..'), { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
})

function onCard(fileName: string, contents = fileName): string {
  const path = join(card, fileName)
  writeFileSync(path, contents)
  return path
}

function item(fileName: string, day: string): ImportPlanItem {
  const dot = fileName.lastIndexOf('.')
  const ext = fileName.slice(dot + 1).toLowerCase()
  return {
    srcPath: join(card, fileName),
    fileName,
    stem: fileName.slice(0, dot),
    ext,
    kind: ext === 'jpg' || ext === 'jpeg' ? 'jpg' : 'raw',
    day
  }
}

function planOf(...items: ImportPlanItem[]): ImportPlan {
  return buildImportPlan(items, new Map(items.map((entry) => [entry.srcPath, entry.day])))
}

describe('executeImport', () => {
  it('creates RAW, JPG and JPG_lowres for every day', async () => {
    onCard('a.jpg')
    await executeImport(planOf(item('a.jpg', '2025-10-20')), library, 'copy')

    for (const subdir of ['RAW', 'JPG', 'JPG_lowres']) {
      expect(existsSync(join(library, '2025-10-20', subdir))).toBe(true)
    }
  })

  it('files JPGs and RAWs into their own directories, keeping the filename', async () => {
    onCard('DSC_1234.JPG')
    onCard('DSC_1234.NEF')

    await executeImport(
      planOf(item('DSC_1234.JPG', '2025-10-20'), item('DSC_1234.NEF', '2025-10-20')),
      library,
      'copy'
    )

    expect(existsSync(join(library, '2025-10-20/JPG/DSC_1234.JPG'))).toBe(true)
    expect(existsSync(join(library, '2025-10-20/RAW/DSC_1234.NEF'))).toBe(true)
  })

  it('leaves the card untouched in copy mode', async () => {
    onCard('a.jpg')
    const summary = await executeImport(planOf(item('a.jpg', '2025-10-20')), library, 'copy')

    expect(summary.imported).toBe(1)
    expect(existsSync(join(card, 'a.jpg'))).toBe(true)
  })

  it('empties the card in move mode', async () => {
    onCard('a.jpg')
    await executeImport(planOf(item('a.jpg', '2025-10-20')), library, 'move')

    expect(existsSync(join(card, 'a.jpg'))).toBe(false)
    expect(existsSync(join(library, '2025-10-20/JPG/a.jpg'))).toBe(true)
  })

  it('sends dateless files to the sconosciuta bucket', async () => {
    onCard('a.jpg')
    await executeImport(planOf(item('a.jpg', UNKNOWN_DAY)), library, 'copy')

    expect(existsSync(join(library, 'sconosciuta/JPG/a.jpg'))).toBe(true)
    expect(existsSync(join(library, 'sconosciuta/JPG_lowres'))).toBe(true)
  })

  describe('re-running the same import', () => {
    it('skips everything and overwrites nothing', async () => {
      onCard('a.jpg', 'original')
      const plan = planOf(item('a.jpg', '2025-10-20'))

      const first = await executeImport(plan, library, 'copy')
      writeFileSync(join(card, 'a.jpg'), 'different bytes, same name')
      const second = await executeImport(plan, library, 'copy')

      expect(first).toMatchObject({ imported: 1, skipped: 0 })
      expect(second).toMatchObject({ imported: 0, skipped: 1 })
      expect(readFileSync(join(library, '2025-10-20/JPG/a.jpg'), 'utf8')).toBe('original')
    })

    it('leaves the card intact in move mode when everything is already there', async () => {
      onCard('a.jpg')
      const plan = planOf(item('a.jpg', '2025-10-20'))

      await executeImport(plan, library, 'move')
      onCard('a.jpg', 'a second card with the same filename')
      const second = await executeImport(plan, library, 'move')

      expect(second).toMatchObject({ imported: 0, skipped: 1 })
      expect(existsSync(join(card, 'a.jpg'))).toBe(true)
    })
  })

  describe('failures', () => {
    it('records a failure and keeps going', async () => {
      onCard('good.jpg')
      // never written to the card
      const plan = planOf(item('missing.jpg', '2025-10-20'), item('good.jpg', '2025-10-20'))

      const summary = await executeImport(plan, library, 'copy')

      expect(summary.imported).toBe(1)
      expect(summary.failures).toHaveLength(1)
      expect(summary.failures[0]?.fileName).toBe('missing.jpg')
      expect(existsSync(join(library, '2025-10-20/JPG/good.jpg'))).toBe(true)
    })
  })

  describe('progress', () => {
    it('reports each file and finishes at done === total', async () => {
      onCard('a.jpg')
      onCard('b.jpg')

      const seen: ImportProgress[] = []
      await executeImport(
        planOf(item('a.jpg', '2025-10-20'), item('b.jpg', '2025-10-20')),
        library,
        'copy',
        (progress) => seen.push(progress)
      )

      expect(seen.map((p) => p.fileName)).toEqual(['a.jpg', 'b.jpg', ''])
      expect(seen.every((p) => p.total === 2)).toBe(true)
      expect(seen.at(-1)).toMatchObject({ done: 2, total: 2 })
    })
  })

  describe('summary', () => {
    it('lists only days that actually received a file', async () => {
      onCard('a.jpg')
      const plan = planOf(item('a.jpg', '2025-10-20'), item('missing.jpg', '2025-10-21'))

      const summary = await executeImport(plan, library, 'copy')

      expect(summary.days).toEqual(['2025-10-20'])
    })

    it('counts match what is on disk', async () => {
      onCard('a.jpg')
      onCard('b.NEF')
      onCard('c.jpg')

      const summary = await executeImport(
        planOf(
          item('a.jpg', '2025-10-20'),
          item('b.NEF', '2025-10-20'),
          item('c.jpg', '2025-10-21')
        ),
        library,
        'copy'
      )

      expect(summary.imported).toBe(3)
      expect(existsSync(join(library, '2025-10-20/JPG/a.jpg'))).toBe(true)
      expect(existsSync(join(library, '2025-10-20/RAW/b.NEF'))).toBe(true)
      expect(existsSync(join(library, '2025-10-21/JPG/c.jpg'))).toBe(true)
    })
  })
})
