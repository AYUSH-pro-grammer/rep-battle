import type { Exercise } from '../engine/types'

export const BATTLE_PATH = '/battle-socket'
export const LEVELS = [
  ['Starter', 'Beginner', 'Building the habit and learning good form.'],
  ['Mover', 'Intermediate', 'Training regularly and building stamina.'],
  ['Athlete', 'Advanced', 'Pushing hard with high-intensity training.'],
  ['Titan', 'Mastery', 'Elite conditioning and total body control.'],
] as const
export type Level = typeof LEVELS[number][0]
/** Rating before someone's first ranked match, from the level they start at. */
export const START_ELO: Record<Level, number> = { Starter: 400, Mover: 500, Athlete: 600, Titan: 700 }
export const ROUND_SECONDS = 30
export type Range = 100 | 500 | 'any'
export type Rating = { elo: number; matches: number }
export type Look = { name: string; avatar: string | null; color: number }
export type Profile = Look & { level: Level; ratings: Record<Exercise, Rating> }
/** best is the player's best set of this exercise, in reps. */
export type Row = Rating & Look & { rank: number; best?: number | null }
export type Board = { exercise: Exercise; rows: Row[]; yours: Row | null }
export type Search = { exercise: Exercise; since: number; range: Range }
export type Phase = 'waiting' | 'ready' | 'countdown' | 'live' | 'result' | 'cancelled' | 'no-contest'
export type BattlePlayer = Look & {
  elo: number; score: number; ready: boolean; connected: boolean; level: Level | null; bot?: boolean
}
export type MatchView = {
  id: string; exercise: Exercise; phase: Phase; ranked: boolean; bot?: boolean; code?: string
  you: number; players: BattlePlayer[]; readyBy: number; countdownAt: number; startsAt: number
  endsAt: number; winner: number | null; ratings: number[]; reason?: string
  /** For a match sent to one friend: who it's waiting for. */
  invitee?: Look
}
/** A friend asked you to a match. */
export type MatchInvite = { id: string; exercise: Exercise; from: Look; expiresAt: number }
export type Command =
  | { type: 'board'; exercise: Exercise }
  | { type: 'queue'; exercise: Exercise; range?: Range }
  | { type: 'bot'; exercise: Exercise }
  | { type: 'invite'; exercise: Exercise }
  | { type: 'join'; code: string }
  | { type: 'friend-match'; friend: string; exercise: Exercise }
  | { type: 'accept'; id: string }
  | { type: 'decline'; id: string }
  | { type: 'range'; range: Range }
  | { type: 'ready'; id: string; camera: boolean }
  | { type: 'rep'; id: string; rep: string }
  | { type: 'leave' }
  | { type: 'ping'; sentAt: number }
export type Message =
  | { type: 'hello'; profile: Profile | null }
  | { type: 'profile'; profile: Profile | null }
  | { type: 'board'; board: Board }
  | { type: 'state'; search: Search | null; match: MatchView | null; invites?: MatchInvite[] }
  /** Something changed for your friends or challenges; fetch again. */
  | { type: 'social' }
  | { type: 'pong'; sentAt: number; now: number }
  | { type: 'error'; text: string }
