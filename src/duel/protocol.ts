import type { Exercise } from '../engine/types'

/** Everything the two phones and the server say to each other. No video, ever. */

export const DUEL_PATH = '/duel'
export const MAX_NAME = 16

/**
 * waiting   – one player, sharing the code
 * position  – both here, waiting until both hold the start position
 * countdown – 3, 2, 1
 * live      – reps count
 * finished  – result on screen
 */
export type DuelPhase = 'waiting' | 'position' | 'countdown' | 'live' | 'finished'

export interface PlayerReview {
  notCounted: number
  averageSeconds: number | null
  tips: string[]
}

export interface PlayerView {
  name: string
  connected: boolean
  /** Gave up or never came back. */
  left: boolean
  inPosition: boolean
  reps: number
  wantsRematch: boolean
  review: PlayerReview | null
}

export type Seat = 0 | 1

export interface RoomView {
  code: string
  exercise: Exercise
  phase: DuelPhase
  /** Time left in the countdown or round; 0 in other phases. */
  msLeft: number
  /** Goes up by one each round. */
  round: number
  you: Seat
  players: [PlayerView | null, PlayerView | null]
  /** Set when finished; null then means a draw. */
  winner: Seat | null
}

export type ClientMessage =
  | { type: 'create'; name: string; exercise: Exercise }
  | { type: 'join'; code: string; name: string }
  | { type: 'resume'; code: string; token: string }
  | { type: 'position'; ok: boolean }
  /** Total reps this round, so a repeated or late message does no harm. */
  | { type: 'reps'; round: number; total: number }
  | { type: 'review'; round: number; review: PlayerReview }
  | { type: 'rematch' }
  | { type: 'leave' }

export type DuelErrorCode = 'not-found' | 'full' | 'replaced' | 'busy'

export type ServerMessage =
  /** Lets this player take their seat again after a dropped connection. */
  | { type: 'seat'; code: string; token: string }
  | { type: 'room'; room: RoomView }
  /** A public address for this server, when the page itself is on localhost. */
  | { type: 'public-origin'; origin: string }
  | { type: 'error'; code: DuelErrorCode }
