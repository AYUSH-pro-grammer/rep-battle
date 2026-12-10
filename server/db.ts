import { DatabaseSync } from 'node:sqlite'

const VERSION = 3

/** Opens the database and brings its tables up to date. */
export function openDatabase(path: string): DatabaseSync {
  const db = new DatabaseSync(path)
  db.exec('PRAGMA busy_timeout = 3000')
  if (path !== ':memory:') db.exec('PRAGMA journal_mode = WAL')
  migrate(db)
  db.exec('PRAGMA foreign_keys = ON')
  return db
}

const tables = (db: DatabaseSync) => new Set(
  db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((row) => String(row.name)),
)

function migrate(db: DatabaseSync) {
  const version = Number(db.prepare('PRAGMA user_version').get()?.user_version ?? 0)
  if (version >= VERSION) return
  // Foreign keys can only be switched off outside a transaction.
  db.exec('PRAGMA foreign_keys = OFF')
  db.exec('BEGIN IMMEDIATE')
  try {
    if (version < 1) createFirstVersion(db)
    if (version < 2) {
      db.exec(`
        ALTER TABLE users ADD COLUMN body TEXT;
        ALTER TABLE users ADD COLUMN goals TEXT;
        CREATE TABLE activities (
          id INTEGER PRIMARY KEY,
          user TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          key TEXT NOT NULL,
          game TEXT NOT NULL,
          seconds INTEGER NOT NULL,
          at INTEGER NOT NULL,
          UNIQUE (user, key)
        );
        CREATE INDEX activities_user ON activities(user, game, at);
      `)
    }
    if (version < 3) {
      db.exec(`
        ALTER TABLE users ADD COLUMN mentor TEXT;
        CREATE TABLE enrollments (
          user TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          program TEXT NOT NULL,
          version INTEGER NOT NULL,
          assessment TEXT NOT NULL,
          placement TEXT NOT NULL,
          drill TEXT NOT NULL,
          easier INTEGER NOT NULL DEFAULT 0,
          paused_from TEXT,
          sessions INTEGER NOT NULL DEFAULT 0,
          last_feeling TEXT,
          reason TEXT,
          started_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL,
          PRIMARY KEY (user, program)
        );
        CREATE TABLE drill_logs (
          id INTEGER PRIMARY KEY,
          user TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          program TEXT NOT NULL,
          key TEXT NOT NULL,
          drill TEXT NOT NULL,
          easier INTEGER NOT NULL,
          sets TEXT NOT NULL,
          feeling TEXT NOT NULL,
          choice TEXT NOT NULL,
          next_drill TEXT NOT NULL,
          next_easier INTEGER NOT NULL,
          reason TEXT NOT NULL,
          at INTEGER NOT NULL,
          UNIQUE (user, key)
        );
        CREATE INDEX drill_logs_user ON drill_logs(user, program, at);
      `)
    }
    db.exec(`PRAGMA user_version = ${VERSION}`)
    db.exec('COMMIT')
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}

/** Version 1: accounts, sessions, photos, sets and ratings. */
function createFirstVersion(db: DatabaseSync) {
  {
    const existing = tables(db)
    db.exec(`
      CREATE TABLE users (
        id TEXT PRIMARY KEY,
        kind TEXT NOT NULL CHECK (kind IN ('guest', 'email', 'google')),
        email TEXT UNIQUE,
        google_sub TEXT UNIQUE,
        password TEXT,
        name TEXT,
        level TEXT,
        color INTEGER NOT NULL DEFAULT 0,
        answers TEXT,
        onboarded INTEGER NOT NULL DEFAULT 0,
        avatar_version INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL
      );
      CREATE TABLE sessions (
        token TEXT PRIMARY KEY,
        user TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        created_at INTEGER NOT NULL,
        expires_at INTEGER NOT NULL
      );
      CREATE INDEX sessions_user ON sessions(user);
      CREATE TABLE avatars (
        user TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        mime TEXT NOT NULL,
        data BLOB NOT NULL
      );
      CREATE TABLE sets (
        id INTEGER PRIMARY KEY,
        user TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        key TEXT NOT NULL,
        exercise TEXT NOT NULL,
        reps INTEGER NOT NULL,
        seconds INTEGER NOT NULL,
        source TEXT NOT NULL,
        at INTEGER NOT NULL,
        UNIQUE (user, key)
      );
      CREATE INDEX sets_user ON sets(user, exercise, at);
      CREATE TABLE IF NOT EXISTS results (id TEXT PRIMARY KEY, data TEXT NOT NULL);
    `)
    if (existing.has('ratings')) db.exec('ALTER TABLE ratings RENAME TO ratings_old')
    db.exec(`
      CREATE TABLE ratings (
        player TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        exercise TEXT NOT NULL,
        elo INTEGER NOT NULL,
        matches INTEGER NOT NULL,
        PRIMARY KEY (player, exercise)
      );
    `)
    // Version 0 only had guests. Named ones keep their ratings and answer the
    // new questions the next time they sign in.
    if (existing.has('guests')) {
      db.prepare(`INSERT INTO users (id, kind, name, level, created_at)
        SELECT id, 'guest', name, level, ? FROM guests WHERE name IS NOT NULL`).run(Date.now())
      db.exec('DROP TABLE guests')
    }
    if (existing.has('ratings')) {
      db.exec(`INSERT INTO ratings SELECT player, exercise, elo, matches FROM ratings_old
        WHERE player IN (SELECT id FROM users)`)
      db.exec('DROP TABLE ratings_old')
    }
  }
}
