import { randomBytes, randomInt } from 'node:crypto'
import { TRACKING } from '../src/engine/config.ts'
import type { Exercise } from '../src/engine/types.ts'
import {
  MAX_NAME,
  type ClientMessage,
  type DuelPhase,
  type PlayerReview,
  type RoomView,
  type Seat,
  type ServerMessage,
} from '../src/duel/protocol.ts'

export interface Peer {
  send(message: ServerMessage): void
}

interface Player {
  token: string
  name: string
  peer: Peer | null
  left: boolean
  inPosition: boolean
  reps: number
  wantsRematch: boolean
  review: PlayerReview | null
  dropTimer?: NodeJS.Timeout
}

interface Room {
  code: string
  exercise: Exercise
  phase: DuelPhase
  round: number
  players: [Player | null, Player | null]
  startedAt: number
  deadline: number
  /** Decided once when the round ends, so leaving afterwards can't change it. */
  winner: Seat | null
  timer?: NodeJS.Timeout
}

export interface HubOptions {
  roundMs?: number
}

const COUNTDOWN_MS = 3000
/** After the buzzer, wait this long for reps finished just before it. */
const SETTLE_MS = 800
/** A dropped phone has this long to come back. */
const RECONNECT_MS = 20_000
const MAX_ROOMS = 500
// No 0/O, 1/I/L: the code may be read out loud.
const CODE_LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'

/** Runs every duel. Knows nothing about sockets, so tests can drive it directly. */
export class DuelHub {
  private rooms = new Map<string, Room>()
  private seats = new Map<Peer, { room: Room; seat: Seat }>()
  private roundMs: number

  constructor({ roundMs = 60_000 }: HubOptions = {}) {
    this.roundMs = roundMs
  }

  get roomCount(): number {
    return this.rooms.size
  }

  receive(peer: Peer, text: string): void {
    const message = parse(text)
    if (!message) return
    if (message.type === 'create') return this.create(peer, message.name, message.exercise)
    if (message.type === 'join') return this.join(peer, message.code, message.name)
    if (message.type === 'resume') return this.resume(peer, message.code, message.token)

    const at = this.seats.get(peer)
    if (!at) return
    const { room, seat } = at
    const player = room.players[seat]!
    switch (message.type) {
      case 'position':
        player.inPosition = message.ok
        if (room.phase === 'position') this.startIfReady(room)
        break
      case 'reps':
        if (room.phase !== 'live' || message.round !== room.round) return
        if (message.total <= player.reps || message.total > this.mostReps(room)) return
        player.reps = message.total
        break
      case 'review':
        if (message.round !== room.round) return
        player.review = message.review
        break
      case 'rematch':
        if (room.phase !== 'finished') return
        this.rematch(room, seat)
        break
      case 'leave':
        this.seats.delete(peer)
        player.peer = null
        this.vacate(room, seat)
        return
    }
    this.broadcast(room)
  }

  /** The connection closed. The seat is kept for a while. */
  disconnect(peer: Peer): void {
    const at = this.seats.get(peer)
    if (!at) return
    this.seats.delete(peer)
    const { room, seat } = at
    const player = room.players[seat]!
    player.peer = null
    player.inPosition = false
    player.dropTimer = setTimeout(() => this.vacate(room, seat), RECONNECT_MS)
    if (room.phase === 'countdown') this.enter(room, 'position')
    this.broadcast(room)
  }

  private create(peer: Peer, name: string, exercise: Exercise): void {
    this.abandon(peer)
    if (this.rooms.size >= MAX_ROOMS) return peer.send({ type: 'error', code: 'busy' })
    let code: string
    do {
      code = Array.from({ length: 5 }, () => CODE_LETTERS[randomInt(CODE_LETTERS.length)]).join('')
    } while (this.rooms.has(code))
    const room: Room = {
      code,
      exercise,
      phase: 'waiting',
      round: 0,
      players: [null, null],
      startedAt: 0,
      deadline: 0,
      winner: null,
    }
    this.rooms.set(code, room)
    this.sit(peer, room, 0, name)
  }

  private join(peer: Peer, code: string, name: string): void {
    this.abandon(peer)
    const room = this.rooms.get(code)
    if (!room) return peer.send({ type: 'error', code: 'not-found' })
    const seat = room.players.indexOf(null)
    if (seat < 0) return peer.send({ type: 'error', code: 'full' })
    this.enter(room, 'position')
    this.sit(peer, room, seat as Seat, name)
  }

  private resume(peer: Peer, code: string, token: string): void {
    this.abandon(peer)
    const room = this.rooms.get(code)
    const seat = room ? room.players.findIndex((p) => p && !p.left && p.token === token) : -1
    if (!room || seat < 0) return peer.send({ type: 'error', code: 'not-found' })
    const player = room.players[seat]!
    if (player.peer) {
      this.seats.delete(player.peer)
      player.peer.send({ type: 'error', code: 'replaced' })
    }
    clearTimeout(player.dropTimer)
    player.peer = peer
    this.seats.set(peer, { room, seat: seat as Seat })
    this.broadcast(room)
  }

  private sit(peer: Peer, room: Room, seat: Seat, name: string): void {
    const token = randomBytes(16).toString('hex')
    room.players[seat] = {
      token,
      name: name || `Player ${seat + 1}`,
      peer,
      left: false,
      inPosition: false,
      reps: 0,
      wantsRematch: false,
      review: null,
    }
    this.seats.set(peer, { room, seat })
    peer.send({ type: 'seat', code: room.code, token })
    this.broadcast(room)
  }

  /** A peer that starts something new gives up the seat it had. */
  private abandon(peer: Peer): void {
    const at = this.seats.get(peer)
    if (!at) return
    this.seats.delete(peer)
    at.room.players[at.seat]!.peer = null
    this.vacate(at.room, at.seat)
  }

  /** A player is gone for good: by choice, or by not reconnecting in time. */
  private vacate(room: Room, seat: Seat): void {
    const player = room.players[seat]
    if (!player) return
    clearTimeout(player.dropTimer)
    if (room.phase === 'live') {
      // Giving up mid-round hands the win to the other player.
      player.left = true
      this.enter(room, 'finished')
    } else if (room.phase === 'finished') {
      player.left = true
    } else {
      room.players[seat] = null
      this.enter(room, 'waiting')
    }
    if (room.players.every((p) => !p || p.left)) {
      clearTimeout(room.timer)
      this.rooms.delete(room.code)
      return
    }
    this.broadcast(room)
  }

  private rematch(room: Room, seat: Seat): void {
    room.players[seat]!.wantsRematch = true
    const other = (1 - seat) as Seat
    if (room.players[other]?.left) {
      // Nobody to play again, so open the seat for someone new.
      room.players[other] = null
      this.enter(room, 'waiting')
    } else if (room.players[other]?.wantsRematch) {
      this.enter(room, 'position')
    }
  }

  private startIfReady(room: Room): void {
    if (room.players.every((p) => p?.peer && p.inPosition)) this.enter(room, 'countdown')
  }

  private enter(room: Room, phase: DuelPhase): void {
    clearTimeout(room.timer)
    room.phase = phase
    room.deadline = 0
    room.winner = phase === 'finished' ? decide(room.players) : null
    if (phase === 'waiting' || phase === 'position') {
      for (const p of room.players) {
        if (p) Object.assign(p, { inPosition: false, reps: 0, wantsRematch: false, review: null })
      }
    }
    const after = (ms: number, next: () => void) => {
      room.timer = setTimeout(() => {
        next()
        this.broadcast(room)
      }, ms)
    }
    if (phase === 'countdown') {
      room.deadline = Date.now() + COUNTDOWN_MS
      after(COUNTDOWN_MS, () => this.enter(room, 'live'))
    } else if (phase === 'live') {
      room.round += 1
      room.startedAt = Date.now()
      room.deadline = room.startedAt + this.roundMs
      after(this.roundMs + SETTLE_MS, () => this.enter(room, 'finished'))
    }
  }

  /** More reps than the counter could have seen by now can't be real. */
  private mostReps(room: Room): number {
    return Math.floor((Date.now() - room.startedAt) / TRACKING.minRepMs)
  }

  private broadcast(room: Room): void {
    for (const seat of [0, 1] as const) {
      room.players[seat]?.peer?.send({ type: 'room', room: view(room, seat) })
    }
  }
}

function view(room: Room, you: Seat): RoomView {
  const show = (p: Player | null) =>
    p && {
      name: p.name,
      connected: p.peer !== null,
      left: p.left,
      inPosition: p.inPosition,
      reps: p.reps,
      wantsRematch: p.wantsRematch,
      review: p.review,
    }
  return {
    code: room.code,
    exercise: room.exercise,
    phase: room.phase,
    msLeft: room.deadline ? Math.max(0, room.deadline - Date.now()) : 0,
    round: room.round,
    you,
    players: [show(room.players[0]), show(room.players[1])],
    winner: room.winner,
  }
}

function decide([a, b]: Room['players']): Seat | null {
  if (!a || !b) return null
  if (a.left !== b.left) return a.left ? 1 : 0
  return a.reps === b.reps ? null : a.reps > b.reps ? 0 : 1
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null
const cleanName = (v: unknown) =>
  typeof v === 'string' ? Array.from(v.replace(/\s+/g, ' ').trim()).slice(0, MAX_NAME).join('') : ''

/** Accepts only well-formed messages; anything else is ignored. */
function parse(text: string): ClientMessage | null {
  let m: unknown
  try {
    m = JSON.parse(text)
  } catch {
    return null
  }
  if (!isRecord(m)) return null
  const code = typeof m.code === 'string' ? m.code.trim().toUpperCase() : ''
  switch (m.type) {
    case 'create':
      if (m.exercise !== 'pushup' && m.exercise !== 'squat') return null
      return { type: 'create', name: cleanName(m.name), exercise: m.exercise }
    case 'join':
      return { type: 'join', code, name: cleanName(m.name) }
    case 'resume':
      return typeof m.token === 'string' ? { type: 'resume', code, token: m.token } : null
    case 'position':
      return { type: 'position', ok: m.ok === true }
    case 'reps':
      return Number.isInteger(m.total) && Number.isInteger(m.round)
        ? { type: 'reps', round: m.round as number, total: m.total as number }
        : null
    case 'review': {
      const r = m.review
      if (!isRecord(r) || !Number.isInteger(m.round) || !Array.isArray(r.tips)) return null
      return {
        type: 'review',
        round: m.round as number,
        review: {
          notCounted: Number.isInteger(r.notCounted) ? Math.max(0, r.notCounted as number) : 0,
          averageSeconds: Number.isFinite(r.averageSeconds) ? (r.averageSeconds as number) : null,
          tips: r.tips
            .filter((t) => typeof t === 'string')
            .slice(0, 3)
            .map((t) => t.slice(0, 120)),
        },
      }
    }
    case 'rematch':
      return { type: 'rematch' }
    case 'leave':
      return { type: 'leave' }
    default:
      return null
  }
}
