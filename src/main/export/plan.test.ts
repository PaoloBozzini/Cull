import { describe, expect, it } from 'vitest'
import { UNKNOWN_DAY } from '@shared/library'
import { buildExportPlan, type PickedPhoto } from './plan'

/**
 * Encodes reference/sync_selected.sh:
 *   62      the +*.jpg then +*.jpeg glob order within a day
 *   65-69   stem and extension split, $jext_lc
 *   71-72   STRIP_PLUS
 *   74-80   RAW lookup by stem within the same day
 *   82-87   collision -> ${out_stem}__${day_name}
 *   93-101  RAW destination naming, missing-RAW reporting
 *   103     find -mindepth 1 -maxdepth 1 -type d | sort
 */

let nextId = 1

function pick(day: string, jpg: string, raw: string | null = null): PickedPhoto {
  return {
    id: nextId++,
    day,
    jpgPath: `${day}/JPG/${jpg}`,
    rawPath: raw ? `${day}/RAW/${raw}` : null
  }
}

function dests(...picked: PickedPhoto[]): { jpg: string[]; raw: (string | null)[] } {
  const plan = buildExportPlan(picked)
  return {
    jpg: plan.items.map((item) => item.jpgDest),
    raw: plan.items.map((item) => item.rawDest)
  }
}

describe('buildExportPlan', () => {
  it('puts a picked pair into Selected/JPG and Selected/RAW', () => {
    expect(dests(pick('2025-10-20', 'DSC_1234.jpg', 'DSC_1234.NEF'))).toEqual({
      jpg: ['Selected/JPG/DSC_1234.jpg'],
      raw: ['Selected/RAW/DSC_1234.nef']
    })
  })

  // The old workflow marked keepers as +NAME.jpg and the script stripped it.
  it('carries no + prefix, since selection no longer lives in the filename', () => {
    const plan = buildExportPlan([pick('2025-10-20', 'DSC_1234.jpg')])
    expect(plan.items[0]?.jpgDest).not.toContain('+')
  })

  /**
   * Both extensions come out lowercase. The JPG via `$jext_lc`; the RAW because
   * the script matched it against a literal lowercase pattern that only
   * resolves on a case-insensitive volume, so `${raw_src##*.}` returned the
   * pattern's extension rather than the file's. Confirmed by diffing against
   * the real script.
   */
  describe('extension case', () => {
    it('lowercases the JPG extension', () => {
      expect(dests(pick('2025-10-20', 'DSC_1234.JPG')).jpg).toEqual(['Selected/JPG/DSC_1234.jpg'])
    })

    it('lowercases .JPEG too', () => {
      expect(dests(pick('2025-10-20', 'A.JPEG')).jpg).toEqual(['Selected/JPG/A.jpeg'])
    })

    it('lowercases an uppercase RAW extension', () => {
      expect(dests(pick('2025-10-20', 'A.JPG', 'A.NEF')).raw).toEqual(['Selected/RAW/A.nef'])
    })

    it('leaves an already-lowercase RAW extension alone', () => {
      expect(dests(pick('2025-10-20', 'A.JPG', 'A.nef')).raw).toEqual(['Selected/RAW/A.nef'])
    })

    it('never touches the stem case', () => {
      expect(dests(pick('2025-10-20', 'DsC_1234.JPG')).jpg).toEqual(['Selected/JPG/DsC_1234.jpg'])
    })
  })

  describe('collisions', () => {
    it('appends the day to the second stem, keeping JPG and RAW paired', () => {
      const result = dests(
        pick('2025-10-20', 'DSC_0001.jpg', 'DSC_0001.NEF'),
        pick('2025-10-21', 'DSC_0001.jpg', 'DSC_0001.NEF')
      )

      expect(result.jpg).toEqual([
        'Selected/JPG/DSC_0001.jpg',
        'Selected/JPG/DSC_0001__2025-10-21.jpg'
      ])
      expect(result.raw).toEqual([
        'Selected/RAW/DSC_0001.nef',
        'Selected/RAW/DSC_0001__2025-10-21.nef'
      ])
    })

    it('leaves the earliest day holding the plain stem', () => {
      const result = dests(pick('2025-10-21', 'A.jpg'), pick('2025-10-20', 'A.jpg'))
      expect(result.jpg).toEqual(['Selected/JPG/A.jpg', 'Selected/JPG/A__2025-10-21.jpg'])
    })

    // The script checked once; a second clash made `cp -pn` drop the file silently.
    it('keeps counting when the day-suffixed stem is also taken', () => {
      const result = dests(
        pick('2025-10-20', 'A.jpg'),
        pick('2025-10-21', 'A.jpg'),
        pick('2025-10-21', 'A__2025-10-21.jpg')
      )

      expect(result.jpg).toEqual([
        'Selected/JPG/A.jpg',
        'Selected/JPG/A__2025-10-21.jpg',
        'Selected/JPG/A__2025-10-21__2025-10-21.jpg'
      ])
    })

    it('treats differing extensions as different destinations', () => {
      const result = dests(pick('2025-10-20', 'A.jpg'), pick('2025-10-20', 'A.jpeg'))
      expect(result.jpg).toEqual(['Selected/JPG/A.jpg', 'Selected/JPG/A.jpeg'])
    })

    // macOS volumes are case-insensitive, and the script tested with -e.
    it('treats A.JPG and a.jpg as the same destination', () => {
      const result = dests(pick('2025-10-20', 'A.JPG'), pick('2025-10-21', 'a.jpg'))
      expect(result.jpg).toEqual(['Selected/JPG/A.jpg', 'Selected/JPG/a__2025-10-21.jpg'])
    })

    /**
     * Beyond the script: distinct JPG names can still produce the same RAW
     * name, and `cp -pn` dropped the second RAW without a word.
     */
    it('disambiguates when only the RAW name would clash', () => {
      const result = dests(
        pick('2025-10-20', 'A.jpg', 'A.NEF'),
        pick('2025-10-20', 'A.jpeg', 'A.NEF')
      )

      expect(result.raw).toEqual(['Selected/RAW/A.nef', 'Selected/RAW/A__2025-10-20.nef'])
      expect(new Set(result.raw).size).toBe(2)
    })

    it('counts how many stems had to be disambiguated', () => {
      const plan = buildExportPlan([
        pick('2025-10-20', 'A.jpg'),
        pick('2025-10-21', 'A.jpg'),
        pick('2025-10-21', 'B.jpg')
      ])
      expect(plan.counts.renamed).toBe(1)
    })
  })

  /**
   * Collision naming depends on processing order, so the order has to match
   * `find | sort` over days and `+*.jpg` then `+*.jpeg` within each.
   */
  describe('processing order', () => {
    it('walks days in ascending order', () => {
      const plan = buildExportPlan([
        pick('2025-10-22', 'C.jpg'),
        pick('2025-10-20', 'A.jpg'),
        pick('2025-10-21', 'B.jpg')
      ])
      expect(plan.items.map((item) => item.day)).toEqual(['2025-10-20', '2025-10-21', '2025-10-22'])
    })

    it('puts sconosciuta after the dated days', () => {
      const plan = buildExportPlan([pick(UNKNOWN_DAY, 'Z.jpg'), pick('2025-10-20', 'A.jpg')])
      expect(plan.items.map((item) => item.day)).toEqual(['2025-10-20', UNKNOWN_DAY])
    })

    it('processes every .jpg in a day before any .jpeg', () => {
      const plan = buildExportPlan([
        pick('2025-10-20', 'B.jpeg'),
        pick('2025-10-20', 'C.jpg'),
        pick('2025-10-20', 'A.jpeg'),
        pick('2025-10-20', 'D.jpg')
      ])

      expect(plan.items.map((item) => item.jpgSource.split('/').pop())).toEqual([
        'C.jpg',
        'D.jpg',
        'A.jpeg',
        'B.jpeg'
      ])
    })

    it('sorts within a group by filename', () => {
      const plan = buildExportPlan([
        pick('2025-10-20', 'C.jpg'),
        pick('2025-10-20', 'A.jpg'),
        pick('2025-10-20', 'B.jpg')
      ])
      expect(plan.items.map((item) => item.destStem)).toEqual(['A', 'B', 'C'])
    })
  })

  describe('missing RAW', () => {
    it('reports the JPG and still exports it', () => {
      const plan = buildExportPlan([pick('2025-10-20', 'LONELY.jpg')])

      expect(plan.missingRaw).toEqual(['LONELY.jpg'])
      expect(plan.counts).toMatchObject({ jpg: 1, raw: 0, missingRaw: 1 })
      expect(plan.items[0]?.jpgDest).toBe('Selected/JPG/LONELY.jpg')
      expect(plan.items[0]?.rawDest).toBe(null)
    })

    it('counts several', () => {
      const plan = buildExportPlan([
        pick('2025-10-20', 'A.jpg', 'A.NEF'),
        pick('2025-10-20', 'B.jpg'),
        pick('2025-10-20', 'C.jpg')
      ])
      expect(plan.counts).toMatchObject({ jpg: 3, raw: 1, missingRaw: 2 })
    })
  })

  describe('odd filenames', () => {
    it('handles a JPG with no extension at all', () => {
      const plan = buildExportPlan([
        { id: 1, day: '2025-10-20', jpgPath: '2025-10-20/JPG/NOEXT', rawPath: null }
      ])
      expect(plan.items[0]?.jpgDest).toBe('Selected/JPG/NOEXT.')
    })

    it('treats a leading dot as part of the name, not an extension', () => {
      const plan = buildExportPlan([
        { id: 1, day: '2025-10-20', jpgPath: '2025-10-20/JPG/.hidden', rawPath: null }
      ])
      expect(plan.items[0]?.destStem).toBe('.hidden')
    })

    /**
     * UNIQUE (day, stem) stops this arising from the database, but the sort
     * must still be total or the order would depend on the input ordering.
     */
    it('orders two identical filenames in the same day deterministically', () => {
      const a: PickedPhoto = {
        id: 1,
        day: '2025-10-20',
        jpgPath: '2025-10-20/JPG/A.jpg',
        rawPath: null
      }
      const b: PickedPhoto = {
        id: 2,
        day: '2025-10-20',
        jpgPath: '2025-10-20/JPG/A.jpg',
        rawPath: null
      }

      expect(buildExportPlan([a, b]).items.map((item) => item.jpgDest)).toEqual(
        buildExportPlan([b, a]).items.map((item) => item.jpgDest)
      )
    })
  })

  it('handles a library with no picks', () => {
    expect(buildExportPlan([])).toEqual({
      items: [],
      missingRaw: [],
      counts: { jpg: 0, raw: 0, missingRaw: 0, renamed: 0 }
    })
  })
})
