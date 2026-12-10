import type { DatabaseSync } from 'node:sqlite'
import { START_ELO, type Board, type Level, type Profile, type Rating, type Row } from '../src/battle/protocol.ts'
import type { Exercise } from '../src/engine/types.ts'
import { avatarUrl } from './accounts.ts'

export function updateElo(a: number, b: number, actualA: number): [number, number] {
  const expectedA = 1 / (1 + 10 ** ((b - a) / 400))
  const delta = Math.round(32 * (actualA - expectedA))
  const clamp = (value: number) => Math.min(2000, Math.max(0, value))
  return [clamp(a + delta), clamp(b - delta)]
}

const startElo = (level: unknown) => START_ELO[level as Level] ?? START_ELO.Mover

export class Ratings {
  constructor(readonly db: DatabaseSync) {}

  /** What the battle screens need: null until the person has finished onboarding. */
  profile(id: string): Profile | null {
    const row = this.db.prepare('SELECT name, level, color, avatar_version, onboarded FROM users WHERE id = ?').get(id)
    if (!row?.name || !row.level || !row.onboarded) return null
    return {
      name: String(row.name), level: row.level as Level, color: Number(row.color),
      avatar: avatarUrl(id, Number(row.avatar_version)),
      ratings: { pushup: this.rating(id, 'pushup'), squat: this.rating(id, 'squat') },
    }
  }

  rating(id: string, exercise: Exercise): Rating {
    const row = this.db.prepare('SELECT elo, matches FROM ratings WHERE player = ? AND exercise = ?').get(id, exercise)
    if (row) return { elo: Number(row.elo), matches: Number(row.matches) }
    const user = this.db.prepare('SELECT level FROM users WHERE id = ?').get(id)
    return { elo: startElo(user?.level), matches: 0 }
  }

  board(id: string, exercise: Exercise): Board {
    const ranked = `SELECT name, elo, matches, player, color, avatar_version,
      (SELECT MAX(reps) FROM sets WHERE sets.user = player AND sets.exercise = ratings.exercise) AS best,
      ROW_NUMBER() OVER (ORDER BY elo DESC, player ASC) AS rank
      FROM ratings JOIN users ON player = users.id WHERE exercise = ? AND matches > 0`
    const toRow = (row: Record<string, unknown>): Row => ({
      rank: Number(row.rank), name: String(row.name ?? 'Player'), elo: Number(row.elo), matches: Number(row.matches),
      color: Number(row.color), avatar: avatarUrl(String(row.player), Number(row.avatar_version)),
      best: row.best == null ? null : Number(row.best),
    })
    const rows = this.db.prepare(`SELECT * FROM (${ranked}) ORDER BY rank LIMIT 20`).all(exercise).map(toRow)
    const yours = this.db.prepare(`SELECT * FROM (${ranked}) WHERE player = ?`).get(exercise, id)
    return { exercise, rows, yours: yours ? toRow(yours) : null }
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
      // Someone may have deleted their account during the match.
      const exists = this.db.prepare('SELECT 1 FROM users WHERE id = ?')
      if (rated) {
        const write = this.db.prepare(`INSERT INTO ratings VALUES (?, ?, ?, 1)
          ON CONFLICT(player, exercise) DO UPDATE SET elo = excluded.elo, matches = matches + 1`)
        players.forEach((player, index) => { if (exists.get(player)) write.run(player, exercise, after[index]) })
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
