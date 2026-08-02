import { describe, expect, it } from 'vitest'
import type { ImportCandidate } from '@shared/import'
import { UNKNOWN_DAY } from '@shared/library'
import { buildImportPlan, sortDays } from './plan'

/**
 * Encodes reference/organize_photos.sh:
 *   17      find -maxdepth 1 and the extension list
 *   18-23   date read, empty -> "sconosciuta"
 *   26-30   the RAW / JPG / JPG_lowres layout per day
 */

function candidate(fileName: string): ImportCandidate {
  const dot = fileName.lastIndexOf('.')
  const ext = fileName.slice(dot + 1).toLowerCase()
  return {
    srcPath: `/card/${fileName}`,
    fileName,
    stem: fileName.slice(0, dot),
    ext,
    kind: ext === 'jpg' || ext === 'jpeg' ? 'jpg' : 'raw'
  }
}

describe('sortDays', () => {
  it('sorts dates ascending', () => {
    expect(sortDays(['2025-10-21', '2025-09-01', '2025-10-20'])).toEqual([
      '2025-09-01',
      '2025-10-20',
      '2025-10-21'
    ])
  })

  it('keeps the unknown bucket last rather than sorting it alphabetically', () => {
    expect(sortDays([UNKNOWN_DAY, '2025-10-20'])).toEqual(['2025-10-20', UNKNOWN_DAY])
  })
})

describe('buildImportPlan', () => {
  it('attaches the day bucket to each file', () => {
    const plan = buildImportPlan([candidate('a.jpg')], new Map([['/card/a.jpg', '2025-10-20']]))
    expect(plan.items[0]).toMatchObject({ fileName: 'a.jpg', day: '2025-10-20' })
  })

  it('drops a file with no known date into the unknown bucket', () => {
    const plan = buildImportPlan([candidate('a.jpg')], new Map())
    expect(plan.items[0]?.day).toBe(UNKNOWN_DAY)
    expect(plan.counts.unknownDate).toBe(1)
  })

  it('groups distinct days and lists them in order', () => {
    const plan = buildImportPlan(
      [candidate('a.jpg'), candidate('b.jpg'), candidate('c.jpg')],
      new Map([
        ['/card/a.jpg', '2025-10-21'],
        ['/card/b.jpg', '2025-10-20'],
        ['/card/c.jpg', '2025-10-20']
      ])
    )
    expect(plan.days).toEqual(['2025-10-20', '2025-10-21'])
  })

  it('puts the unknown bucket after real dates', () => {
    const plan = buildImportPlan(
      [candidate('a.jpg'), candidate('b.jpg')],
      new Map([['/card/a.jpg', '2025-10-20']])
    )
    expect(plan.days).toEqual(['2025-10-20', UNKNOWN_DAY])
  })

  it('counts JPGs and RAWs separately', () => {
    const plan = buildImportPlan(
      [candidate('a.jpg'), candidate('a.NEF'), candidate('b.jpeg')],
      new Map()
    )
    expect(plan.counts).toMatchObject({ jpg: 2, raw: 1 })
  })

  // The script bucketed every file by its own date, splitting a pair across two
  // days whenever exiftool could read the JPG but not the RAW. A split pair
  // never pairs, and later exports as "RAW missing".
  describe('keeping a RAW with its JPG', () => {
    it('gives a dateless RAW the day of its JPG', () => {
      const plan = buildImportPlan(
        [candidate('DSC_0001.jpg'), candidate('DSC_0001.NEF')],
        new Map([['/card/DSC_0001.jpg', '2025-10-20']])
      )

      expect(plan.items.map((item) => [item.fileName, item.day])).toEqual([
        ['DSC_0001.jpg', '2025-10-20'],
        ['DSC_0001.NEF', '2025-10-20']
      ])
      expect(plan.days).toEqual(['2025-10-20'])
    })

    it('overrides a RAW whose own date disagrees with its JPG', () => {
      const plan = buildImportPlan(
        [candidate('DSC_0001.jpg'), candidate('DSC_0001.NEF')],
        new Map([
          ['/card/DSC_0001.jpg', '2025-10-20'],
          ['/card/DSC_0001.NEF', '2025-10-19']
        ])
      )

      expect(plan.items[1]?.day).toBe('2025-10-20')
    })

    // Pairing is case-insensitive: the script's globs ran under nocaseglob.
    it('pairs across filename case', () => {
      const plan = buildImportPlan(
        [candidate('dsc_0001.jpg'), candidate('DSC_0001.NEF')],
        new Map([['/card/dsc_0001.jpg', '2025-10-20']])
      )

      expect(plan.items[1]?.day).toBe('2025-10-20')
    })

    it('leaves an unpaired RAW on its own date', () => {
      const plan = buildImportPlan(
        [candidate('ORPHAN.NEF')],
        new Map([['/card/ORPHAN.NEF', '2025-10-19']])
      )

      expect(plan.items[0]?.day).toBe('2025-10-19')
    })

    it('sends a pair with no date at all to the unknown bucket', () => {
      const plan = buildImportPlan(
        [candidate('DSC_0001.jpg'), candidate('DSC_0001.NEF')],
        new Map()
      )

      expect(plan.items.every((item) => item.day === UNKNOWN_DAY)).toBe(true)
    })

    /**
     * A card holding A.jpg and A.JPEG gives one stem two JPGs. The first in
     * scan order decides the pair's day, so the result cannot depend on
     * readdir ordering.
     */
    it('lets the first JPG in scan order decide the day for a shared stem', () => {
      const plan = buildImportPlan(
        [candidate('A.jpg'), candidate('A.jpeg'), candidate('A.NEF')],
        new Map([
          ['/card/A.jpg', '2025-10-20'],
          ['/card/A.jpeg', '2025-10-22']
        ])
      )

      expect(plan.items.find((item) => item.fileName === 'A.NEF')?.day).toBe('2025-10-20')
    })

    it('does not let a RAW influence its JPG', () => {
      const plan = buildImportPlan(
        [candidate('DSC_0001.jpg'), candidate('DSC_0001.NEF')],
        new Map([['/card/DSC_0001.NEF', '2025-10-19']])
      )

      expect(plan.items[0]?.day).toBe(UNKNOWN_DAY)
      expect(plan.items[1]?.day).toBe(UNKNOWN_DAY)
    })
  })

  it('handles an empty scan', () => {
    expect(buildImportPlan([], new Map())).toEqual({
      items: [],
      days: [],
      counts: { jpg: 0, raw: 0, unknownDate: 0 }
    })
  })
})
