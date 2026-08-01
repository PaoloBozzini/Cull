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

  it('creates the v1 schema', () => {
    migrate(db)
    expect(tables()).toEqual(['flags', 'library', 'photos'])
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

describe('migration list', () => {
  it('is numbered from 1 with no gaps, so user_version stays meaningful', () => {
    expect(migrations.map((m) => m.version)).toEqual(migrations.map((_, index) => index + 1))
  })
})
