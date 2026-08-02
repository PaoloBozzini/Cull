import { execFileSync } from 'node:child_process'
import { existsSync, unlinkSync } from 'node:fs'
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { buildExportPlan, type PickedPhoto } from './plan'
import { executeExport } from './execute'

/**
 * The acceptance test for this issue: run the original `sync_selected.sh` and
 * our export over the same library, and require the two `Selected/` trees to
 * match file for file and byte for byte.
 *
 * The script selects by a `+` filename prefix and we select from the database,
 * so the fixture is built twice — once flagged in a list, once with the picked
 * JPGs renamed — and the outputs compared.
 */

const SCRIPT = resolve('reference/sync_selected.sh')

let base: string
let ours: string
let theirs: string

/** day, jpg filename, raw filename or null, picked. */
type Fixture = [string, string, string | null, boolean]

const FIXTURES: Fixture[] = [
  // plain pair
  ['2025-10-20', 'DSC_0001.JPG', 'DSC_0001.NEF', true],
  // not picked — must not appear
  ['2025-10-20', 'DSC_0002.JPG', 'DSC_0002.NEF', false],
  // picked, no RAW
  ['2025-10-20', 'LONELY.JPG', null, true],
  // lowercase extensions
  ['2025-10-20', 'lower.jpg', 'lower.nef', true],
  // .jpeg, processed after every .jpg in the day
  ['2025-10-20', 'B.jpeg', 'B.CR2', true],
  ['2025-10-20', 'A.JPEG', 'A.ARW', true],
  // colliding stem on a later day — must become DSC_0001__2025-10-21
  ['2025-10-21', 'DSC_0001.JPG', 'DSC_0001.NEF', true],
  ['2025-10-21', 'OTHER.jpg', 'OTHER.RAF', true],
  // undated bucket
  ['sconosciuta', 'NODATE.JPG', 'NODATE.NEF', true]
]

function buildLibrary(root: string): void {
  for (const [day, jpg, raw] of FIXTURES) {
    mkdirSync(join(root, day, 'JPG'), { recursive: true })
    mkdirSync(join(root, day, 'RAW'), { recursive: true })
    mkdirSync(join(root, day, 'JPG_lowres'), { recursive: true })

    // Unique content, so the comparison checks which bytes landed where.
    writeFileSync(join(root, day, 'JPG', jpg), `jpg:${day}/${jpg}`)
    if (raw) writeFileSync(join(root, day, 'RAW', raw), `raw:${day}/${raw}`)
    writeFileSync(join(root, day, 'JPG_lowres', `${jpg.split('.')[0]}_lowres.jpg`), 'proxy')
  }
}

function picks(): PickedPhoto[] {
  return FIXTURES.filter(([, , , picked]) => picked).map(([day, jpg, raw], index) => ({
    id: index + 1,
    day,
    jpgPath: `${day}/JPG/${jpg}`,
    rawPath: raw ? `${day}/RAW/${raw}` : null
  }))
}

/**
 * Whether the filesystem under `dir` is case-insensitive.
 *
 * This decides how much of the script's output we can match, so it is probed
 * rather than assumed from the platform name: an APFS volume can be formatted
 * either way.
 */
function isCaseInsensitive(dir: string): boolean {
  const probe = join(dir, 'CaseProbe.tmp')
  writeFileSync(probe, '')
  try {
    return existsSync(join(dir, 'caseprobe.tmp'))
  } finally {
    unlinkSync(probe)
  }
}

/** Maps every file under a Selected/ tree to its contents. */
function treeOf(selectedRoot: string): Record<string, string> {
  const out: Record<string, string> = {}
  for (const sub of ['JPG', 'RAW', 'Edited']) {
    const dir = join(selectedRoot, sub)
    let entries: string[]
    try {
      entries = readdirSync(dir).sort()
    } catch {
      continue
    }
    // Record the directory itself so an empty Edited/ still shows up.
    out[`${sub}/`] = ''
    for (const name of entries) out[`${sub}/${name}`] = readFileSync(join(dir, name), 'utf8')
  }
  return out
}

beforeEach(() => {
  base = mkdtempSync(join(tmpdir(), 'cull-diff-'))
  ours = join(base, 'ours')
  theirs = join(base, 'theirs')

  buildLibrary(ours)
  cpSync(ours, theirs, { recursive: true })

  // The script's convention: a keeper is a JPG renamed with a leading "+".
  for (const [day, jpg, , picked] of FIXTURES) {
    if (!picked) continue
    renameSync(join(theirs, day, 'JPG', jpg), join(theirs, day, 'JPG', `+${jpg}`))
  }
})

afterEach(() => {
  rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
})

function runScript(): void {
  execFileSync('bash', [SCRIPT, theirs], { env: { ...process.env, LC_ALL: 'C' }, stdio: 'pipe' })
}

function subtree(tree: Record<string, string>, prefix: string): Record<string, string> {
  return Object.fromEntries(Object.entries(tree).filter(([key]) => key.startsWith(prefix)))
}

describe('export against the original sync_selected.sh', () => {
  /**
   * The JPG side matches everywhere. The script selected keepers with a real
   * glob (`+*.jpg`), and `nocaseglob` applies to globs, so it finds `.JPG` on
   * any filesystem.
   */
  it('produces an identical JPG tree and an empty Edited', async () => {
    runScript()
    await executeExport(buildExportPlan(picks()), ours, 'copy')

    const scriptTree = treeOf(join(theirs, 'Selected'))
    const ourTree = treeOf(join(ours, 'Selected'))

    expect(subtree(ourTree, 'JPG/')).toEqual(subtree(scriptTree, 'JPG/'))
    expect(subtree(ourTree, 'Edited/')).toEqual(subtree(scriptTree, 'Edited/'))
  })

  /**
   * The RAW side only matches on a case-insensitive filesystem, and that is a
   * bug in the script rather than a difference of opinion.
   *
   * It located a RAW with `for cand in "$raw_dir/$stem".$ext` where `$ext`
   * comes from the lowercase RAW_EXTS list. That word holds no glob
   * metacharacters, so pathname expansion never runs and `nocaseglob` does
   * nothing; `$cand` stays the literal lowercase pattern. `[[ -f ]]` then
   * matches only because macOS volumes are case-insensitive.
   *
   * On a case-sensitive filesystem it finds nothing, and every RAW whose
   * extension is uppercase is reported missing and never copied. Ours matches
   * on the real filename, so it does not inherit that.
   */
  describe('the RAW side', () => {
    it('matches the script exactly on a case-insensitive filesystem', async () => {
      runScript()
      await executeExport(buildExportPlan(picks()), ours, 'copy')

      const scriptRaw = subtree(treeOf(join(theirs, 'Selected')), 'RAW/')
      const ourRaw = subtree(treeOf(join(ours, 'Selected')), 'RAW/')

      if (!isCaseInsensitive(base)) {
        // Covered by the companion test below.
        expect(Object.keys(ourRaw).length).toBeGreaterThan(Object.keys(scriptRaw).length)
        return
      }
      expect(ourRaw).toEqual(scriptRaw)
    })

    it('recovers the RAWs the script drops on a case-sensitive filesystem', async () => {
      runScript()
      await executeExport(buildExportPlan(picks()), ours, 'copy')

      const scriptRaw = subtree(treeOf(join(theirs, 'Selected')), 'RAW/')
      const ourRaw = subtree(treeOf(join(ours, 'Selected')), 'RAW/')

      // Whatever the script did find, we found too, with the same bytes.
      for (const [name, contents] of Object.entries(scriptRaw)) {
        expect(ourRaw[name]).toBe(contents)
      }

      if (isCaseInsensitive(base)) {
        expect(Object.keys(ourRaw)).toHaveLength(Object.keys(scriptRaw).length)
        return
      }

      // Only the RAWs that were already lowercase on disk survive the script.
      expect(Object.keys(scriptRaw).sort()).toEqual(['RAW/', 'RAW/lower.nef'])
      expect(Object.keys(ourRaw).sort()).toEqual([
        'RAW/',
        'RAW/A.arw',
        'RAW/B.cr2',
        'RAW/DSC_0001.nef',
        'RAW/DSC_0001__2025-10-21.nef',
        'RAW/NODATE.nef',
        'RAW/OTHER.raf',
        'RAW/lower.nef'
      ])
    })
  })

  it('reproduces the collision name the script chose', async () => {
    runScript()
    await executeExport(buildExportPlan(picks()), ours, 'copy')

    const names = readdirSync(join(ours, 'Selected', 'JPG')).sort()
    expect(names).toContain('DSC_0001.jpg')
    expect(names).toContain('DSC_0001__2025-10-21.jpg')
    expect(readdirSync(join(theirs, 'Selected', 'JPG')).sort()).toEqual(names)
  })

  it('reproduces the extension-case asymmetry', async () => {
    await executeExport(buildExportPlan(picks()), ours, 'copy')

    // Both extensions lowercased — see the note in plan.ts on why the RAW is too.
    expect(readdirSync(join(ours, 'Selected', 'JPG')).sort()).toEqual([
      'A.jpeg',
      'B.jpeg',
      'DSC_0001.jpg',
      'DSC_0001__2025-10-21.jpg',
      'LONELY.jpg',
      'NODATE.jpg',
      'OTHER.jpg',
      'lower.jpg'
    ])
    expect(readdirSync(join(ours, 'Selected', 'RAW')).sort()).toEqual([
      'A.arw',
      'B.cr2',
      'DSC_0001.nef',
      'DSC_0001__2025-10-21.nef',
      'NODATE.nef',
      'OTHER.raf',
      'lower.nef'
    ])
  })

  it('leaves the unpicked photo out of both trees', async () => {
    runScript()
    await executeExport(buildExportPlan(picks()), ours, 'copy')

    expect(readdirSync(join(ours, 'Selected', 'JPG')).join()).not.toContain('DSC_0002')
    expect(readdirSync(join(theirs, 'Selected', 'JPG')).join()).not.toContain('DSC_0002')
  })

  it('creates an empty Edited/, as the script did', async () => {
    await executeExport(buildExportPlan(picks()), ours, 'copy')
    expect(readdirSync(join(ours, 'Selected', 'Edited'))).toEqual([])
  })

  it('reports the missing RAW without dropping its JPG', async () => {
    const summary = await executeExport(buildExportPlan(picks()), ours, 'copy')

    expect(summary.rawMissing).toBe(1)
    expect(summary.jpgExported).toBe(8)
    expect(summary.rawCopied).toBe(7)
    expect(readdirSync(join(ours, 'Selected', 'JPG'))).toContain('LONELY.jpg')
  })

  it('leaves the originals in place, since copy is the default', async () => {
    await executeExport(buildExportPlan(picks()), ours, 'copy')
    expect(readdirSync(join(ours, '2025-10-20', 'JPG')).sort()).toContain('DSC_0001.JPG')
  })

  it('is safe to run twice — nothing is overwritten', async () => {
    await executeExport(buildExportPlan(picks()), ours, 'copy')
    const first = treeOf(join(ours, 'Selected'))

    const second = await executeExport(buildExportPlan(picks()), ours, 'copy')

    expect(second.jpgExported).toBe(0)
    expect(second.skipped).toBe(15)
    expect(treeOf(join(ours, 'Selected'))).toEqual(first)
  })
})
