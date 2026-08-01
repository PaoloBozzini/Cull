import { mkdirSync } from 'node:fs'
import { basename, dirname, resolve } from 'node:path'
import Database from 'better-sqlite3'
import type {
  DaySummary,
  FlagPatch,
  Flags,
  PhotoFilter,
  PhotoInput,
  PhotoWithFlags
} from '@shared/library'
import { LATEST_VERSION, migrate } from './migrations'
import { databasePath } from './paths'

/** Shape of a `photos` row joined with its `flags` row. */
interface PhotoRow {
  id: number
  day: string
  stem: string
  jpg_path: string
  raw_path: string | null
  lowres_path: string | null
  width: number | null
  height: number | null
  exif_json: string | null
  imported_at: string
  pick: Flags['pick']
  rating: number
  color: string | null
  updated_at: string
}

function toPhotoWithFlags(row: PhotoRow): PhotoWithFlags {
  return {
    id: row.id,
    day: row.day,
    stem: row.stem,
    jpgPath: row.jpg_path,
    rawPath: row.raw_path,
    lowresPath: row.lowres_path,
    width: row.width,
    height: row.height,
    exifJson: row.exif_json,
    importedAt: row.imported_at,
    flags: {
      pick: row.pick,
      rating: row.rating,
      color: row.color,
      updatedAt: row.updated_at
    }
  }
}

const PHOTO_COLUMNS = `
  p.id, p.day, p.stem, p.jpg_path, p.raw_path, p.lowres_path,
  p.width, p.height, p.exif_json, p.imported_at,
  f.pick, f.rating, f.color, f.updated_at
`

function filterClause(filter: PhotoFilter): { sql: string; min: number } {
  switch (filter.kind) {
    case 'all':
      return { sql: '1 = 1', min: 0 }
    case 'picks':
      return { sql: "f.pick = 'pick'", min: 0 }
    case 'rejects':
      return { sql: "f.pick = 'reject'", min: 0 }
    case 'unflagged':
      return { sql: "f.pick = 'none' AND f.rating = 0", min: 0 }
    case 'rating':
      return { sql: 'f.rating >= @min', min: filter.min }
  }
}

export interface LibraryHandle {
  /** Absolute path of the library root. */
  readonly root: string
  readonly name: string
  /** How many migrations this open applied. Zero for an existing library. */
  readonly migrationsApplied: number
  upsertPhoto: (input: PhotoInput) => number
  getPhoto: (id: number) => PhotoWithFlags | null
  listDays: () => DaySummary[]
  listPhotos: (day: string, filter?: PhotoFilter) => PhotoWithFlags[]
  setFlags: (photoId: number, patch: FlagPatch) => Flags
  close: () => void
}

/**
 * Opens (and creates, if needed) the database for a library root. The database
 * lives at `<root>/.cull/cull.db` so selection travels with the photos.
 */
export function openLibrary(libraryRoot: string): LibraryHandle {
  const root = resolve(libraryRoot)
  const file = databasePath(root)
  mkdirSync(dirname(file), { recursive: true })

  const db = new Database(file)
  db.pragma('journal_mode = WAL')
  db.pragma('foreign_keys = ON')

  const migrationsApplied = migrate(db)

  const now = new Date().toISOString()
  db.prepare(
    `INSERT INTO library (id, name, created_at) VALUES (1, ?, ?)
     ON CONFLICT (id) DO NOTHING`
  ).run(basename(root), now)

  const name = db.prepare('SELECT name FROM library WHERE id = 1').get() as { name: string }

  const insertPhoto = db.prepare(`
    INSERT INTO photos (day, stem, jpg_path, raw_path, lowres_path, width, height, exif_json, imported_at)
    VALUES (@day, @stem, @jpgPath, @rawPath, @lowresPath, @width, @height, @exifJson, @importedAt)
    ON CONFLICT (day, stem) DO UPDATE SET
      jpg_path    = excluded.jpg_path,
      raw_path    = excluded.raw_path,
      lowres_path = excluded.lowres_path,
      width       = excluded.width,
      height      = excluded.height,
      exif_json   = excluded.exif_json
    RETURNING id
  `)

  // Import must never disturb an existing flag, so this only ever inserts.
  const insertFlags = db.prepare(`
    INSERT INTO flags (photo_id, updated_at) VALUES (?, ?)
    ON CONFLICT (photo_id) DO NOTHING
  `)

  const upsertPhoto = db.transaction((input: PhotoInput): number => {
    const stamp = new Date().toISOString()
    const { id } = insertPhoto.get({ ...input, importedAt: stamp }) as { id: number }
    insertFlags.run(id, stamp)
    return id
  })

  const selectPhoto = db.prepare(`
    SELECT ${PHOTO_COLUMNS} FROM photos p JOIN flags f ON f.photo_id = p.id WHERE p.id = ?
  `)

  const selectDays = db.prepare(`
    SELECT
      p.day                                        AS day,
      COUNT(*)                                     AS total,
      SUM(CASE WHEN f.pick = 'pick' THEN 1 ELSE 0 END) AS picks
    FROM photos p JOIN flags f ON f.photo_id = p.id
    GROUP BY p.day
    ORDER BY p.day
  `)

  const updateFlags = db.prepare(`
    UPDATE flags SET
      pick       = COALESCE(@pick, pick),
      rating     = COALESCE(@rating, rating),
      color      = CASE WHEN @colorGiven = 1 THEN @color ELSE color END,
      updated_at = @updatedAt
    WHERE photo_id = @photoId
    RETURNING pick, rating, color, updated_at
  `)

  return {
    root,
    name: name.name,
    migrationsApplied,

    upsertPhoto,

    getPhoto: (id) => {
      const row = selectPhoto.get(id) as PhotoRow | undefined
      return row ? toPhotoWithFlags(row) : null
    },

    listDays: () => selectDays.all() as DaySummary[],

    listPhotos: (day, filter = { kind: 'all' }) => {
      const { sql, min } = filterClause(filter)
      const rows = db
        .prepare(
          `SELECT ${PHOTO_COLUMNS}
           FROM photos p JOIN flags f ON f.photo_id = p.id
           WHERE p.day = @day AND (${sql})
           ORDER BY p.stem`
        )
        .all({ day, min }) as PhotoRow[]
      return rows.map(toPhotoWithFlags)
    },

    setFlags: (photoId, patch) => {
      const row = updateFlags.get({
        photoId,
        pick: patch.pick ?? null,
        rating: patch.rating ?? null,
        colorGiven: 'color' in patch ? 1 : 0,
        color: patch.color ?? null,
        updatedAt: new Date().toISOString()
      }) as
        | { pick: Flags['pick']; rating: number; color: string | null; updated_at: string }
        | undefined

      if (!row) throw new Error(`No photo with id ${photoId}`)
      return { pick: row.pick, rating: row.rating, color: row.color, updatedAt: row.updated_at }
    },

    close: () => db.close()
  }
}

export { LATEST_VERSION }
