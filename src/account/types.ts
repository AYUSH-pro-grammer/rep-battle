import { LEVELS, type Level, type Rating } from '../battle/protocol.ts'
import type { Exercise } from '../engine/types.ts'
import type { Body, Goals } from './health.ts'
import type { MentorId } from '../mentors/sprites.ts'

export type Kind = 'guest' | 'email' | 'google'

/** Onboarding answers. Each list is in order, so an index works as a score. */
export const FREQUENCY = [
  ['rarely', 'Rarely', 'A few times a month or less'],
  ['weekly', '1–2 times a week', 'When I find the time'],
  ['often', '3–4 times a week', 'It is part of my routine'],
  ['daily', 'Almost every day', 'I train most days'],
] as const
export const PUSHUPS = [
  ['0-5', '0–5', 'Just starting out'],
  ['6-15', '6–15', 'A short set'],
  ['16-30', '16–30', 'A solid set'],
  ['30+', 'More than 30', 'I could go all day'],
] as const
export const GOALS = [
  ['strength', 'Get stronger'],
  ['habit', 'Build a habit'],
  ['compete', 'Compete with friends'],
  ['weight', 'Lose weight'],
  ['fun', 'Just for fun'],
] as const

export type Frequency = typeof FREQUENCY[number][0]
export type PushupBand = typeof PUSHUPS[number][0]
export type Goal = typeof GOALS[number][0]
export type Answers = { frequency: Frequency; pushups: PushupBand; goals: Goal[] }

export function cleanAnswers(value: unknown): Answers | null {
  if (!value || typeof value !== 'object') return null
  const { frequency, pushups, goals } = value as Record<string, unknown>
  const often = FREQUENCY.find(([id]) => id === frequency)
  const band = PUSHUPS.find(([id]) => id === pushups)
  if (!often || !band || !Array.isArray(goals)) return null
  return { frequency: often[0], pushups: band[0], goals: GOALS.map(([id]) => id).filter((id) => goals.includes(id)) }
}

/** A starting level from how often someone trains and how many push-ups they can do. */
export function suggestLevel(answers: Pick<Answers, 'frequency' | 'pushups'>): Level {
  const score = FREQUENCY.findIndex(([id]) => id === answers.frequency) +
    PUSHUPS.findIndex(([id]) => id === answers.pushups)
  return LEVELS[Math.min(LEVELS.length - 1, Math.max(0, Math.floor(score / 2)))][0]
}

/** Background colours for people without a photo. */
export const AVATAR_COLORS = ['#dfe8d2', '#e6dff0', '#f3e0cf', '#d6e6ec', '#f1dbe2', '#e8e4cf'] as const

export type Me = {
  id: string
  kind: Kind
  email: string | null
  name: string | null
  avatar: string | null
  color: number
  level: Level | null
  answers: Answers | null
  onboarded: boolean
  hasPassword: boolean
  ratings: Record<Exercise, Rating>
  /** Null until answered; each detail inside may be null too. */
  body: Body | null
  goals: Goals
  mentor: MentorId | null
}

export type DaySummary = { day: number; reps: number }
export type RecordSummary = {
  exercise: Exercise
  total: number
  today: number
  sets: number
  best: { reps: number; at: number; source: 'practice' | 'match' } | null
  /** Seven local days, oldest first, ending today. */
  week: DaySummary[]
  /** Days in a row with at least one rep, ending today or yesterday. */
  streak: number
}

export const NAME_MAX = 20
export const PASSWORD_MIN = 8
