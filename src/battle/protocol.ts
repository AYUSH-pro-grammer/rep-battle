import type { Exercise } from '../engine/types'

export const BATTLE_PATH = '/battle-socket'
export const LEVELS = [
  ['Starter', 'Beginner', 'Building the habit and learning proper form.'],
  ['Mover', 'Intermediate', 'Developing consistency, stamina, and core strength.'],
  ['Athlete', 'Advanced', 'Pushing limits with high-intensity training and endurance.'],
  ['Titan', 'Mastery', 'Elite conditioning, maximum output, and total body control.'],
] as const
export type Level = typeof LEVELS[number][0]
export type Range = 100 | 500 | 'any'
export type Rating = { elo: number; matches: number }
export type Profile = { name: string; level: Level; ratings: Record<Exercise, Rating> }
export type Row = Rating & { rank: number; name: string }
export type Board = { exercise: Exercise; rows: Row[]; yours: Row | null }
export type Search = { exercise: Exercise; since: number; range: Range }
export type Phase = 'waiting' | 'ready' | 'countdown' | 'live' | 'result' | 'cancelled' | 'no-contest'
export type BattlePlayer = { name: string; elo: number; score: number; ready: boolean; connected: boolean }
export type MatchView = {
  id: string; exercise: Exercise; phase: Phase; ranked: boolean; code?: string
  you: number; players: BattlePlayer[]; readyBy: number; countdownAt: number; startsAt: number
  endsAt: number; winner: number | null; ratings: number[]; reason?: string
}
export type Command =
  | { type: 'hello'; token: string | null }
  | { type: 'profile'; name: string; level: Level }
  | { type: 'board'; exercise: Exercise }
  | { type: 'queue' | 'invite'; exercise: Exercise }
  | { type: 'join'; code: string }
  | { type: 'range'; range: Range }
  | { type: 'ready'; id: string; camera: boolean }
  | { type: 'rep'; id: string; rep: string }
  | { type: 'leave' }
  | { type: 'ping'; sentAt: number }
export type Message =
  | { type: 'hello'; token: string; profile: Profile | null }
  | { type: 'profile'; profile: Profile }
  | { type: 'board'; board: Board }
  | { type: 'state'; search: Search | null; match: MatchView | null }
  | { type: 'pong'; sentAt: number; now: number }
  | { type: 'error'; text: string }
