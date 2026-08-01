import { describe, expect, it } from 'vitest'
import type { ImportCandidate } from '@shared/import'
import { UNKNOWN_DAY } from '@shared/library'
import { buildImportPlan, sortDays } from './plan'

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

  it('handles an empty scan', () => {
    expect(buildImportPlan([], new Map())).toEqual({
      items: [],
      days: [],
      counts: { jpg: 0, raw: 0, unknownDate: 0 }
    })
  })
})
