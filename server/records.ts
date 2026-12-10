import type { DatabaseSync } from 'node:sqlite'
import { gameKcal, GAMES, repsKcal, type Activity, type Game, type HealthSummary } from '../src/account/health.ts'
import type { RecordSummary } from '../src/account/types.ts'
import type { Exercise } from '../src/engine/types.ts'

const DAY = 86_400_000
export const isExercise = (value: unknown): value is Exercise => value === 'pushup' || value === 'squat'

export type NewSet = { key?: unknown; exercise?: unknown; reps?: unknown; seconds?: unknown }
export type NewActivity = { key?: unknown; game?: unknown; seconds?: unknown }
const isGame = (value: unknown): value is Game => GAMES.includes(value as Game)
const dayOffset = (tz: number) => (Number.isInteger(tz) && Math.abs(tz) <= 14 * 60 ? tz * 60_000 : 0)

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
    const offset = dayOffset(tz)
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

  /** Saves a game played with the camera, once per key. Returns false for a repeat, or what was wrong. */
  addActivity(user: string, activity: NewActivity): boolean | string {
    const { key, game, seconds } = activity
    if (typeof key !== 'string' || !key || key.length > 80) return 'Missing game ID.'
    if (!isGame(game)) return 'This game doesn’t count calories.'
    if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds < 5 || seconds > 2 * 3600) return 'Game time is out of range.'
    const result = this.db.prepare('INSERT OR IGNORE INTO activities (user, key, game, seconds, at) VALUES (?, ?, ?, ?, ?)')
      .run(user, key, game, Math.round(seconds), this.now())
    return Number(result.changes) > 0
  }

  /**
   * Calories today, over the last week and in each game. Worked out from reps and
   * game time with today's weight, so a new weight updates every estimate.
   */
  health(user: string, kg: number, weightKnown: boolean, tz: number): HealthSummary {
    const offset = dayOffset(tz)
    const today = Math.floor((this.now() - offset) / DAY)
    const since = (today - 6) * DAY + offset
    const kcalByDay = new Map<number, number>()
    const add = (day: number, kcal: number) => kcalByDay.set(day, (kcalByDay.get(day) ?? 0) + kcal)
    const reps = { pushup: 0, squat: 0 }
    const todayKcal: Record<Activity, number> = { pushup: 0, squat: 0, 'candy-run': 0, boxing: 0, 'ridge-run': 0 }

    for (const row of this.db.prepare(`SELECT CAST((at - ?) / ${DAY} AS INTEGER) AS day, exercise, SUM(reps) AS reps
      FROM sets WHERE user = ? AND at >= ? GROUP BY day, exercise`).all(offset, user, since)) {
      if (!isExercise(row.exercise)) continue
      const kcal = repsKcal(row.exercise, Number(row.reps), kg)
      add(Number(row.day), kcal)
      if (Number(row.day) === today) {
        reps[row.exercise] = Number(row.reps)
        todayKcal[row.exercise] = kcal
      }
    }
    for (const row of this.db.prepare(`SELECT CAST((at - ?) / ${DAY} AS INTEGER) AS day, game, SUM(seconds) AS seconds
      FROM activities WHERE user = ? AND at >= ? GROUP BY day, game`).all(offset, user, since)) {
      if (!isGame(row.game)) continue
      const kcal = gameKcal(row.game, Number(row.seconds), kg)
      add(Number(row.day), kcal)
      if (Number(row.day) === today) todayKcal[row.game] = kcal
    }

    let allTime = 0
    for (const row of this.db.prepare('SELECT exercise, SUM(reps) AS reps FROM sets WHERE user = ? GROUP BY exercise').all(user)) {
      if (isExercise(row.exercise)) allTime += repsKcal(row.exercise, Number(row.reps), kg)
    }
    const games = {} as HealthSummary['games']
    for (const game of GAMES) {
      const row = this.db.prepare('SELECT COUNT(*) AS plays, COALESCE(SUM(seconds), 0) AS seconds FROM activities WHERE user = ? AND game = ?')
        .get(user, game)!
      const plays = Number(row.plays)
      const kcal = gameKcal(game, Number(row.seconds), kg)
      allTime += kcal
      games[game] = { plays, minutes: Math.round(Number(row.seconds) / 60), average: plays ? kcal / plays : 0 }
    }
    return {
      weightKg: kg,
      weightKnown,
      today: { reps, kcal: todayKcal, total: Object.values(todayKcal).reduce((a, b) => a + b, 0) },
      week: Array.from({ length: 7 }, (_, i) => ({ day: today - 6 + i, kcal: kcalByDay.get(today - 6 + i) ?? 0 })),
      allTime,
      games,
    }
  }
}
