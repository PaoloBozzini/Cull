import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { LATEST_VERSION, migrate, migrations } from './migrations'

let db: Database.Database

beforeEach(() => {
  db = new Database(':memory:')
})

afterEach(() => {
  db.close()
})

function version(): number {
  return db.pragma('user_version', { simple: true }) as number
}

function tables(): string[] {
  const rows = db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")
    .all() as { name: string }[]
  return rows.map((r) => r.name).sort()
}

describe('migrate', () => {
  it('takes a fresh database to the latest version', () => {
    expect(migrate(db)).toBe(migrations.length)
    expect(version()).toBe(LATEST_VERSION)
  })

  it('creates the schema', () => {
    migrate(db)
    expect(tables()).toEqual(['flags', 'library', 'photo_tags', 'photos'])
  })

  it('is idempotent — a second run applies nothing and changes nothing', () => {
    migrate(db)
    const before = tables()

    expect(migrate(db)).toBe(0)
    expect(version()).toBe(LATEST_VERSION)
    expect(tables()).toEqual(before)
  })

  it('applies only migrations newer than the recorded version', () => {
    db.pragma(`user_version = ${LATEST_VERSION}`)
    expect(migrate(db)).toBe(0)
    expect(tables()).toEqual([])
  })
})

/**
 * A library created by an earlier version has to survive the upgrade with its
 * flags intact — those are the user's culling work.
 */
describe('upgrading a v1 database', () => {
  function migrateToV1(): void {
    const first = migrations[0]
    expect(first?.version).toBe(1)
    db.transaction(() => {
      first?.up(db)
      db.pragma('user_version = 1')
    })()
  }

  it('applies only the migrations after v1', () => {
    migrateToV1()
    expect(migrate(db)).toBe(migrations.length - 1)
    expect(version()).toBe(LATEST_VERSION)
  })

  it('adds missing_at, defaulting to null for existing rows', () => {
    migrateToV1()
    db.prepare(
      `INSERT INTO photos (day, stem, jpg_path, imported_at)
       VALUES ('2025-10-20', 'A', '2025-10-20/JPG/A.JPG', 'then')`
    ).run()

    migrate(db)

    const row = db.prepare('SELECT missing_at FROM photos WHERE stem = ?').get('A') as {
      missing_at: string | null
    }
    expect(row.missing_at).toBe(null)
  })

  it('adds deleted_at, defaulting to null for existing rows', () => {
    migrateToV1()
    db.prepare(
      `INSERT INTO photos (day, stem, jpg_path, imported_at)
       VALUES ('2025-10-20', 'A', '2025-10-20/JPG/A.JPG', 'then')`
    ).run()

    migrate(db)

    const row = db.prepare('SELECT deleted_at FROM photos WHERE stem = ?').get('A') as {
      deleted_at: string | null
    }
    expect(row.deleted_at).toBe(null)
  })

  /**
   * The files of an existing library genuinely have no XMP in them, but
   * backfilling is still right: the alternative is rewriting every photo in
   * the library the first time it is opened after the upgrade.
   */
  it('backfills xmp_written_at, so an upgrade does not rewrite the whole library', () => {
    migrateToV1()
    db.prepare(
      `INSERT INTO photos (day, stem, jpg_path, imported_at)
       VALUES ('2025-10-20', 'A', '2025-10-20/JPG/A.JPG', 'then')`
    ).run()

    migrate(db)

    const pending = db
      .prepare('SELECT id FROM photos WHERE xmp_written_at IS NULL')
      .all() as unknown[]
    expect(pending).toEqual([])
  })

  it('keeps flags across the upgrade', () => {
    migrateToV1()
    const { id } = db
      .prepare(
        `INSERT INTO photos (day, stem, jpg_path, imported_at)
         VALUES ('2025-10-20', 'A', '2025-10-20/JPG/A.JPG', 'then') RETURNING id`
      )
      .get() as { id: number }
    db.prepare(
      `INSERT INTO flags (photo_id, pick, rating, updated_at) VALUES (?, 'pick', 5, 'then')`
    ).run(id)

    migrate(db)

    expect(db.prepare('SELECT pick, rating FROM flags WHERE photo_id = ?').get(id)).toEqual({
      pick: 'pick',
      rating: 5
    })
  })
})

describe('migration list', () => {
  it('is numbered from 1 with no gaps, so user_version stays meaningful', () => {
    expect(migrations.map((m) => m.version)).toEqual(migrations.map((_, index) => index + 1))
  })
})
