import type { Database } from 'better-sqlite3'

export interface Migration {
  version: number
  up: (db: Database) => void
}

/**
 * Forward-only. Never edit a migration that has shipped — add the next one.
 * `user_version` records how far a database has been taken.
 */
export const migrations: Migration[] = [
  {
    version: 1,
    up: (db) => {
      db.exec(`
        -- Exactly one row. The database lives inside the library, so the
        -- database is the library; there is nothing to key against.
        CREATE TABLE library (
          id         INTEGER PRIMARY KEY CHECK (id = 1),
          name       TEXT NOT NULL,
          created_at TEXT NOT NULL
        );

        -- One row per JPG. The RAW rides along on the same row, because
        -- culling always happens on the JPG.
        CREATE TABLE photos (
          id          INTEGER PRIMARY KEY,
          day         TEXT NOT NULL,
          stem        TEXT NOT NULL,
          jpg_path    TEXT NOT NULL,
          raw_path    TEXT,
          lowres_path TEXT,
          width       INTEGER,
          height      INTEGER,
          exif_json   TEXT,
          imported_at TEXT NOT NULL,
          -- Two JPGs cannot share a stem within a day: they would collide in
          -- the same JPG directory on disk.
          UNIQUE (day, stem)
        );

        CREATE INDEX photos_day ON photos (day);

        -- Written only by culling. Kept apart from photos so import and cull
        -- never write the same row.
        CREATE TABLE flags (
          photo_id   INTEGER PRIMARY KEY REFERENCES photos (id) ON DELETE CASCADE,
          pick       TEXT NOT NULL DEFAULT 'none' CHECK (pick IN ('none', 'pick', 'reject')),
          rating     INTEGER NOT NULL DEFAULT 0 CHECK (rating BETWEEN 0 AND 5),
          color      TEXT,
          updated_at TEXT NOT NULL
        );

        CREATE INDEX flags_pick ON flags (pick);
      `)
    }
  },
  {
    version: 2,
    up: (db) => {
      db.exec(`
        -- Set when a rescan finds the JPG gone from disk. The row is kept, not
        -- deleted: the flags on it are the user's work, and a drive being
        -- unplugged must not destroy a cull.
        ALTER TABLE photos ADD COLUMN missing_at TEXT;
      `)
    }
  }
]

export const LATEST_VERSION = migrations.reduce((max, m) => Math.max(max, m.version), 0)

/**
 * Applies every migration the database has not seen yet.
 * Returns how many ran, so a caller can assert a re-open is a no-op.
 */
export function migrate(db: Database): number {
  const current = db.pragma('user_version', { simple: true }) as number
  let applied = 0

  for (const migration of migrations) {
    if (migration.version <= current) continue

    db.transaction(() => {
      migration.up(db)
      db.pragma(`user_version = ${migration.version}`)
    })()
    applied += 1
  }

  return applied
}
