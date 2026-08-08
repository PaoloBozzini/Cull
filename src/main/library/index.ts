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
import { normalizeTag } from '@shared/library'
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
  missing_at: string | null
  deleted_at: string | null
  pick: Flags['pick']
  rating: number
  color: string | null
  updated_at: string
}

function toPhotoWithFlags(row: PhotoRow, tags: string[] = []): PhotoWithFlags {
  return {
    tags,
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
    missingAt: row.missing_at,
    deletedAt: row.deleted_at,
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
  p.width, p.height, p.exif_json, p.imported_at, p.missing_at, p.deleted_at,
  f.pick, f.rating, f.color, f.updated_at
`

/**
 * Trashed photos are hidden from every listing, so a library reads as what is
 * left after a cull. The rows stay for their flags — the files are recoverable
 * from the Trash, and a rescan brings a restored one back.
 */
const LIVE = 'p.deleted_at IS NULL'

/**
 * Tags for a set of photos, in one query rather than one per photo. Grouping
 * happens here rather than with GROUP_CONCAT because a tag may contain any
 * character, so there is no separator that is safe to split on.
 */
function groupTags(rows: { photo_id: number; tag: string }[]): Map<number, string[]> {
  const byPhoto = new Map<number, string[]>()
  for (const { photo_id, tag } of rows) {
    const existing = byPhoto.get(photo_id)
    if (existing) existing.push(tag)
    else byPhoto.set(photo_id, [tag])
  }
  return byPhoto
}

function filterClause(filter: PhotoFilter): { sql: string; min: number; color: string | null } {
  const base = { min: 0, color: null }
  switch (filter.kind) {
    case 'all':
      return { ...base, sql: '1 = 1' }
    case 'picks':
      return { ...base, sql: "f.pick = 'pick'" }
    case 'rejects':
      return { ...base, sql: "f.pick = 'reject'" }
    // Unflagged means untouched: no pick, no rating, no colour.
    case 'unflagged':
      return { ...base, sql: "f.pick = 'none' AND f.rating = 0 AND f.color IS NULL" }
    case 'rating':
      return { ...base, sql: 'f.rating >= @min', min: filter.min }
    case 'color':
      return { ...base, sql: 'f.color = @color', color: filter.color }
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
  /** Every photo in the library, for reconciling against what is on disk. */
  listAllPhotos: () => PhotoWithFlags[]
  /** Every rejected photo, across all days. What the Trash button acts on. */
  listRejected: () => PhotoWithFlags[]
  /** Records that a photo's JPG is gone, or that it is back. */
  setMissing: (photoId: number, missingAt: string | null) => void
  /** Hides a photo whose files went to the Trash. Its flags are left alone. */
  setDeleted: (photoId: number, deletedAt: string) => void
  /** Adds tags to a photo, ignoring ones it already has. Returns the new set. */
  addTags: (photoId: number, tags: string[]) => string[]
  removeTag: (photoId: number, tag: string) => string[]
  /** Every tag in use, for completing what is being typed. */
  listTags: () => string[]
  /** Records that a photo's metadata reached its files. */
  markMetadataWritten: (photoId: number, at: string) => void
  /**
   * Photos whose metadata has not been confirmed written into their files.
   * Non-empty at startup means the last session ended before the queue drained.
   */
  listPendingMetadata: () => number[]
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

  // A photo arrives with its file just read, so at that instant the database
  // and the file agree and there is nothing to write. On conflict the mark is
  // left alone: a rescan re-reads the file, but the database is the source of
  // truth by then and may be ahead of it.
  const insertPhoto = db.prepare(`
    INSERT INTO photos (day, stem, jpg_path, raw_path, lowres_path, width, height, exif_json, imported_at, xmp_written_at)
    VALUES (@day, @stem, @jpgPath, @rawPath, @lowresPath, @width, @height, @exifJson, @importedAt, @importedAt)
    ON CONFLICT (day, stem) DO UPDATE SET
      jpg_path    = excluded.jpg_path,
      raw_path    = excluded.raw_path,
      lowres_path = excluded.lowres_path,
      width       = excluded.width,
      height      = excluded.height,
      exif_json   = excluded.exif_json,
      -- Re-registering means the file is on disk again, whether it went
      -- missing or was restored from the Trash by hand.
      missing_at  = NULL,
      deleted_at  = NULL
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
    WHERE ${LIVE}
    GROUP BY p.day
    ORDER BY p.day
  `)

  const selectRejected = db.prepare(`
    SELECT ${PHOTO_COLUMNS}
    FROM photos p JOIN flags f ON f.photo_id = p.id
    WHERE ${LIVE} AND f.pick = 'reject'
    ORDER BY p.day, p.stem
  `)

  // Tags are read alongside the photos rather than one query per photo. Each
  // statement covers the same rows as the listing it serves; extra rows are
  // simply never looked up.
  const tagsForPhoto = db.prepare('SELECT tag FROM photo_tags WHERE photo_id = ? ORDER BY tag')
  const tagsForDay = db.prepare(`
    SELECT pt.photo_id AS photo_id, pt.tag AS tag
    FROM photo_tags pt JOIN photos p ON p.id = pt.photo_id
    WHERE p.day = ? AND ${LIVE}
    ORDER BY pt.tag
  `)
  const allTags = db.prepare('SELECT photo_id, tag FROM photo_tags ORDER BY tag')

  const insertTag = db.prepare(
    'INSERT INTO photo_tags (photo_id, tag) VALUES (?, ?) ON CONFLICT DO NOTHING'
  )
  const deleteTag = db.prepare('DELETE FROM photo_tags WHERE photo_id = ? AND tag = ?')

  const clearWritten = db.prepare('UPDATE photos SET xmp_written_at = NULL WHERE id = ?')
  const setWritten = db.prepare('UPDATE photos SET xmp_written_at = ? WHERE id = ?')

  function readTags(photoId: number): string[] {
    return (tagsForPhoto.all(photoId) as { tag: string }[]).map((row) => row.tag)
  }

  /** Attaches each row's tags. Not `.map(toPhotoWithFlags)` — map passes an index. */
  function withTags(rows: PhotoRow[], byPhoto: Map<number, string[]>): PhotoWithFlags[] {
    return rows.map((row) => toPhotoWithFlags(row, byPhoto.get(row.id) ?? []))
  }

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
      return row ? toPhotoWithFlags(row, readTags(id)) : null
    },

    listDays: () => selectDays.all() as DaySummary[],

    listAllPhotos: () =>
      withTags(
        db
          .prepare(
            `SELECT ${PHOTO_COLUMNS}
             FROM photos p JOIN flags f ON f.photo_id = p.id
             WHERE ${LIVE}
             ORDER BY p.day, p.stem`
          )
          .all() as PhotoRow[],
        groupTags(allTags.all() as { photo_id: number; tag: string }[])
      ),

    listRejected: () =>
      withTags(
        selectRejected.all() as PhotoRow[],
        groupTags(allTags.all() as { photo_id: number; tag: string }[])
      ),

    setMissing: (photoId, missingAt) => {
      db.prepare('UPDATE photos SET missing_at = ? WHERE id = ?').run(missingAt, photoId)
    },

    setDeleted: (photoId, deletedAt) => {
      db.prepare('UPDATE photos SET deleted_at = ? WHERE id = ?').run(deletedAt, photoId)
    },

    listPhotos: (day, filter = { kind: 'all' }) => {
      const { sql, min, color } = filterClause(filter)
      const rows = db
        .prepare(
          `SELECT ${PHOTO_COLUMNS}
           FROM photos p JOIN flags f ON f.photo_id = p.id
           WHERE p.day = @day AND ${LIVE} AND (${sql})
           ORDER BY p.stem`
        )
        .all({ day, min, color }) as PhotoRow[]
      return withTags(rows, groupTags(tagsForDay.all(day) as { photo_id: number; tag: string }[]))
    },

    // Both only clear the written mark when something actually changed. A
    // rescan re-adopting the keywords a file already has changes nothing, and
    // must not queue a rewrite of every photo in the library.
    addTags: (photoId, tags) => {
      db.transaction(() => {
        let added = 0
        for (const tag of tags) {
          const normalized = normalizeTag(tag)
          if (normalized) added += insertTag.run(photoId, normalized).changes
        }
        if (added > 0) clearWritten.run(photoId)
      })()
      return readTags(photoId)
    },

    removeTag: (photoId, tag) => {
      if (deleteTag.run(photoId, tag).changes > 0) clearWritten.run(photoId)
      return readTags(photoId)
    },

    markMetadataWritten: (photoId, at) => {
      setWritten.run(at, photoId)
    },

    listPendingMetadata: () =>
      (
        db
          .prepare(
            `SELECT id FROM photos
             WHERE xmp_written_at IS NULL AND deleted_at IS NULL
             ORDER BY id`
          )
          .all() as { id: number }[]
      ).map((row) => row.id),

    listTags: () =>
      (
        db.prepare('SELECT DISTINCT tag FROM photo_tags ORDER BY tag').all() as { tag: string }[]
      ).map((row) => row.tag),

    setFlags: (photoId, patch) => {
      // Rating and colour are written into the file, so a flag change leaves
      // the file behind until the queue catches up.
      clearWritten.run(photoId)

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
