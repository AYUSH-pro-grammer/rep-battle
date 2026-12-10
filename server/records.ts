import type { DatabaseSync } from 'node:sqlite'
import type { RecordSummary } from '../src/account/types.ts'
import type { Exercise } from '../src/engine/types.ts'

const DAY = 86_400_000
export const isExercise = (value: unknown): value is Exercise => value === 'pushup' || value === 'squat'

export type NewSet = { key?: unknown; exercise?: unknown; reps?: unknown; seconds?: unknown }

/** Every set someone finishes, and the totals and personal bests built from them. */
export class Records {
  constructor(private db: DatabaseSync, private now = Date.now) {}

  /** Saves a set once per key. Returns false for a repeat, or what was wrong. */
  add(user: string, set: NewSet, source: 'practice' | 'match'): boolean | string {
    const { key, exercise, reps, seconds } = set
    if (typeof key !== 'string' || !key || key.length > 80) return 'Missing set ID.'
    if (!isExercise(exercise)) return 'Unknown exercise.'
    if (typeof reps !== 'number' || !Number.isInteger(reps) || reps < 1 || reps > 1000) return 'Reps must be 1 to 1000.'
    const time = typeof seconds === 'number' && Number.isFinite(seconds) ? Math.round(seconds) : 0
    if (time < 0 || time > 6 * 3600) return 'Set time is out of range.'
    const result = this.db.prepare(`INSERT OR IGNORE INTO sets (user, key, exercise, reps, seconds, source, at)
      VALUES (?, ?, ?, ?, ?, ?, ?)`).run(user, key, exercise, reps, time, source, this.now())
    return Number(result.changes) > 0
  }

  /**
   * Totals for one exercise. tz is the browser's getTimezoneOffset(), so that
   * "today" and the week follow the person's own calendar.
   */
  summary(user: string, exercise: Exercise, tz: number): RecordSummary {
    const offset = Number.isInteger(tz) && Math.abs(tz) <= 14 * 60 ? tz * 60_000 : 0
    const today = Math.floor((this.now() - offset) / DAY)
    const totals = this.db.prepare(`SELECT COALESCE(SUM(reps), 0) AS total, COUNT(*) AS sets
      FROM sets WHERE user = ? AND exercise = ?`).get(user, exercise)!
    const best = this.db.prepare(`SELECT reps, at, source FROM sets WHERE user = ? AND exercise = ?
      ORDER BY reps DESC, at ASC LIMIT 1`).get(user, exercise)
    const days = new Map(this.db.prepare(`SELECT CAST((at - ?) / ${DAY} AS INTEGER) AS day, SUM(reps) AS reps FROM sets
      WHERE user = ? AND exercise = ? GROUP BY day ORDER BY day DESC LIMIT 400`)
      .all(offset, user, exercise).map((row) => [Number(row.day), Number(row.reps)]))
    let streak = 0
    for (let day = days.has(today) ? today : today - 1; days.has(day); day--) streak++
    return {
      exercise,
      total: Number(totals.total),
      sets: Number(totals.sets),
      today: days.get(today) ?? 0,
      best: best ? { reps: Number(best.reps), at: Number(best.at), source: best.source === 'match' ? 'match' : 'practice' } : null,
      week: Array.from({ length: 7 }, (_, i) => ({ day: today - 6 + i, reps: days.get(today - 6 + i) ?? 0 })),
      streak,
    }
  }
}
