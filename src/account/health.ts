import type { Level } from '../battle/protocol.ts'
import type { Exercise } from '../engine/types.ts'

/**
 * Body details, daily goals and calorie estimates. Used by the server, the app
 * and the games, so every screen shows the same numbers.
 */

export type Sex = 'female' | 'male' | 'other'
export type Units = 'metric' | 'imperial'
/** Every detail is optional: null means the person chose not to say. */
export type Body = { weightKg: number | null; heightCm: number | null; age: number | null; sex: Sex | null; units: Units }
export type Goals = { pushup: number; squat: number; kcal: number }

export const SEXES: [Sex, string][] = [['female', 'Female'], ['male', 'Male'], ['other', 'Other']]
export const LIMITS = { weightKg: [25, 300], heightCm: [100, 250], age: [10, 100] } as const
export const GOAL_MAX = { pushup: 2000, squat: 2000, kcal: 5000 } as const

/** Used for calories when someone hasn't shared their weight. */
export const DEFAULT_WEIGHT_KG = 70

export type Activity = Exercise | Game
export type Game = 'candy-run' | 'boxing' | 'ridge-run'
export const GAMES: Game[] = ['candy-run', 'boxing', 'ridge-run']

/**
 * How hard each activity is, in METs (1 MET is sitting still), from the
 * Compendium of Physical Activities. These are averages for typical effort.
 */
export const EFFORT: Record<Activity, { label: string; met: number; basis: string }> = {
  pushup: { label: 'Push-ups', met: 8, basis: 'vigorous calisthenics, about 2 seconds a rep' },
  squat: { label: 'Squats', met: 8, basis: 'vigorous calisthenics, about 2 seconds a rep' },
  'candy-run': { label: 'Candy Run', met: 6, basis: 'running on the spot (about 8), lowered for the freezes and wall poses' },
  boxing: { label: 'Rhythm Boxing', met: 5.5, basis: 'punching-bag boxing, for the time the music plays' },
  'ridge-run': { label: 'Ridge Run', met: 4.5, basis: 'a step, jump or squat every 2 to 3 seconds, between moderate (3.8) and vigorous (8) calisthenics' },
}
export const SECONDS_PER_REP = 2

const round1 = (n: number) => Math.round(n * 10) / 10

/**
 * Calories burned by moving, on top of what the body burns at rest:
 * (MET − 1) × weight in kg × hours. Counting only the extra keeps the estimate honest.
 */
export const activeKcal = (met: number, kg: number, seconds: number) => Math.max(0, (met - 1) * kg * seconds / 3600)

export const repsKcal = (exercise: Exercise, reps: number, kg: number) =>
  activeKcal(EFFORT[exercise].met, kg, reps * SECONDS_PER_REP)

export const gameKcal = (game: Game, seconds: number, kg: number) => activeKcal(EFFORT[game].met, kg, seconds)

/** Calories a minute for an activity, for the game cards. */
export const kcalPerMinute = (activity: Activity, kg: number) => round1(activeKcal(EFFORT[activity].met, kg, 60))

/** Rounds calories for display: one decimal under 10, whole numbers above. */
export const formatKcal = (kcal: number) => (kcal < 10 ? String(round1(kcal)) : String(Math.round(kcal)))

export const weightFor = (body: Body | null) => body?.weightKg ?? DEFAULT_WEIGHT_KG

export function bmi(body: Body | null): number | null {
  if (!body?.weightKg || !body.heightCm) return null
  return round1(body.weightKg / (body.heightCm / 100) ** 2)
}

/** The WHO adult ranges. */
export const BMI_ZONES = [
  { from: 0, to: 18.5, label: 'Underweight' },
  { from: 18.5, to: 25, label: 'Healthy weight' },
  { from: 25, to: 30, label: 'Overweight' },
  { from: 30, to: Infinity, label: 'Obesity' },
] as const
export const bmiZone = (value: number) => BMI_ZONES.find((zone) => value >= zone.from && value < zone.to)!

/**
 * What the body burns in a day at rest (Mifflin–St Jeor). Needs weight, height
 * and age; without a sex it gives the middle of the female and male values.
 */
export function restingKcal(body: Body | null): number | null {
  if (!body?.weightKg || !body.heightCm || !body.age) return null
  const base = 10 * body.weightKg + 6.25 * body.heightCm - 5 * body.age
  return Math.round(base + (body.sex === 'male' ? 5 : body.sex === 'female' ? -161 : -78))
}

const inRange = (value: unknown, [min, max]: readonly [number, number]) =>
  typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max

/** Checks body details. Each one may be null. Returns null if any is out of range. */
export function cleanBody(value: unknown): Body | null {
  if (!value || typeof value !== 'object') return null
  const { weightKg, heightCm, age, sex, units } = value as Record<string, unknown>
  const optional = (v: unknown, range: readonly [number, number]) => (v === null || v === undefined ? null : inRange(v, range) ? v as number : undefined)
  const weight = optional(weightKg, LIMITS.weightKg)
  const height = optional(heightCm, LIMITS.heightCm)
  const years = optional(age, LIMITS.age)
  if (weight === undefined || height === undefined || years === undefined) return null
  if (sex !== null && sex !== undefined && !SEXES.some(([id]) => id === sex)) return null
  return {
    weightKg: weight === null ? null : round1(weight),
    heightCm: height === null ? null : round1(height),
    age: years === null ? null : Math.round(years),
    sex: (sex as Sex | undefined) ?? null,
    units: units === 'imperial' ? 'imperial' : 'metric',
  }
}

export function cleanGoals(value: unknown): Goals | null {
  if (!value || typeof value !== 'object') return null
  const goals = value as Record<string, unknown>
  const out: Partial<Goals> = {}
  for (const key of ['pushup', 'squat', 'kcal'] as const) {
    const n = goals[key]
    if (typeof n !== 'number' || !Number.isInteger(n) || n < 0 || n > GOAL_MAX[key]) return null
    out[key] = n
  }
  return out as Goals
}

const LEVEL_GOALS: Record<Level, Goals> = {
  Starter: { pushup: 20, squat: 30, kcal: 20 },
  Mover: { pushup: 40, squat: 50, kcal: 40 },
  Athlete: { pushup: 70, squat: 80, kcal: 60 },
  Titan: { pushup: 100, squat: 100, kcal: 80 },
}
export const defaultGoals = (level: Level | null): Goals => LEVEL_GOALS[level ?? 'Mover']

// Unit conversions for showing and typing values.
export const KG_PER_LB = 0.45359237
export const toLb = (kg: number) => Math.round(kg / KG_PER_LB)
export const fromLb = (lb: number) => lb * KG_PER_LB
export const toFeetInches = (cm: number) => {
  const inches = Math.round(cm / 2.54)
  return { feet: Math.floor(inches / 12), inches: inches % 12 }
}
export const fromFeetInches = (feet: number, inches: number) => (feet * 12 + inches) * 2.54

export function formatWeight(body: Body): string | null {
  if (!body.weightKg) return null
  return body.units === 'imperial' ? `${toLb(body.weightKg)} lb` : `${round1(body.weightKg)} kg`
}
export function formatHeight(body: Body): string | null {
  if (!body.heightCm) return null
  if (body.units === 'metric') return `${Math.round(body.heightCm)} cm`
  const { feet, inches } = toFeetInches(body.heightCm)
  return `${feet} ft ${inches} in`
}

/** What the Health page shows: today, the last week and each game. */
export type HealthSummary = {
  weightKg: number
  weightKnown: boolean
  today: { reps: Record<Exercise, number>; kcal: Record<Activity, number>; total: number }
  /** Seven local days, oldest first, ending today. */
  week: { day: number; kcal: number }[]
  allTime: number
  games: Record<Game, { plays: number; minutes: number; average: number }>
}
