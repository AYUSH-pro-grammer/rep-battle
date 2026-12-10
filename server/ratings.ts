import { randomUUID } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import type { Board, Level, Profile, Rating } from '../src/battle/protocol.ts'
import type { Exercise } from '../src/engine/types.ts'

export function updateElo(a: number, b: number, actualA: number): [number, number] {
  const expectedA = 1 / (1 + 10 ** ((b - a) / 400))
  const delta = Math.round(32 * (actualA - expectedA))
  const clamp = (value: number) => Math.min(2000, Math.max(0, value))
  return [clamp(a + delta), clamp(b - delta)]
}

export class Ratings {
  readonly db: DatabaseSync

  constructor(path: string) {
    this.db = new DatabaseSync(path)
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA foreign_keys = ON;
      CREATE TABLE IF NOT EXISTS guests (
        id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT, level TEXT
      );
      CREATE TABLE IF NOT EXISTS ratings (
        player TEXT REFERENCES guests(id), exercise TEXT, elo INTEGER NOT NULL,
        matches INTEGER NOT NULL, PRIMARY KEY (player, exercise)
      );
      CREATE TABLE IF NOT EXISTS results (id TEXT PRIMARY KEY, data TEXT NOT NULL);
    `)
  }

  guest(token: unknown): { id: string; token: string } {
    const found = typeof token === 'string' &&
      this.db.prepare('SELECT id, token FROM guests WHERE token = ?').get(token)
    if (found) return found as { id: string; token: string }
    const guest = { id: randomUUID(), token: randomUUID() }
    this.db.prepare('INSERT INTO guests (id, token) VALUES (?, ?)').run(guest.id, guest.token)
    return guest
  }

  profile(id: string): Profile | null {
    const row = this.db.prepare('SELECT name, level FROM guests WHERE id = ?').get(id)
    if (!row?.name) return null
    return {
      name: String(row.name), level: row.level as Level,
      ratings: { pushup: this.rating(id, 'pushup'), squat: this.rating(id, 'squat') },
    }
  }

  saveProfile(id: string, name: string, level: Level): Profile {
    this.db.prepare('UPDATE guests SET name = ?, level = ? WHERE id = ? AND name IS NULL').run(name, level, id)
    return this.profile(id)!
  }

  rating(id: string, exercise: Exercise): Rating {
    return this.db.prepare('SELECT elo, matches FROM ratings WHERE player = ? AND exercise = ?')
      .get(id, exercise) as Rating | undefined ?? { elo: 500, matches: 0 }
  }

  board(id: string, exercise: Exercise): Board {
    const ranked = `SELECT name, elo, matches, player,
      ROW_NUMBER() OVER (ORDER BY elo DESC, player ASC) AS rank
      FROM ratings JOIN guests ON player = guests.id WHERE exercise = ? AND matches > 0`
    const rows = this.db.prepare(`SELECT rank, name, elo, matches FROM (${ranked}) ORDER BY rank LIMIT 20`)
      .all(exercise) as Board['rows']
    const yours = this.db.prepare(`SELECT rank, name, elo, matches FROM (${ranked}) WHERE player = ?`)
      .get(exercise, id) as Board['yours'] | undefined
    return { exercise, rows, yours: yours ?? null }
  }

  finish(
    id: string, exercise: Exercise, players: [string, string], before: [number, number],
    scores: [number, number], rated: boolean, outcome: string,
  ): [number, number] {
    this.db.exec('BEGIN IMMEDIATE')
    try {
      const existing = this.db.prepare('SELECT data FROM results WHERE id = ?').get(id)
      if (existing) {
        this.db.exec('COMMIT')
        return JSON.parse(String(existing.data)).after
      }
      const actual = scores[0] === scores[1] ? 0.5 : Number(scores[0] > scores[1])
      const after = rated ? updateElo(...before, actual) : before
      if (rated) {
        const write = this.db.prepare(`INSERT INTO ratings VALUES (?, ?, ?, 1)
          ON CONFLICT(player, exercise) DO UPDATE SET elo = excluded.elo, matches = matches + 1`)
        players.forEach((player, index) => write.run(player, exercise, after[index]))
      }
      this.db.prepare('INSERT INTO results VALUES (?, ?)').run(id,
        JSON.stringify({ exercise, players, before, after, scores, outcome, rated }))
      this.db.exec('COMMIT')
      return after
    } catch (error) {
      this.db.exec('ROLLBACK')
      throw error
    }
  }
}
