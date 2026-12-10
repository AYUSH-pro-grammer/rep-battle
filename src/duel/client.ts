import { load, save } from '../storage'
import {
  DUEL_PATH,
  type ClientMessage,
  type DuelErrorCode,
  type RoomView,
  type ServerMessage,
} from './protocol'

export interface DuelState {
  /** connecting covers the first connection and every reconnection. */
  connection: 'idle' | 'connecting' | 'open'
  room: RoomView | null
  /** When the countdown or round ends, on this device's performance.now() clock. */
  endsAt: number
  publicOrigin: string | null
  error: string | null
}

const ERRORS: Record<DuelErrorCode, string> = {
  'not-found': 'That duel has ended or the code is wrong. Start a new one.',
  full: 'That duel already has two players.',
  replaced: 'This duel is open in another tab.',
  busy: 'Too many duels are running. Try again in a minute.',
}
const SEAT_KEY = 'duel-seat'
export const IDLE: DuelState = {
  connection: 'idle',
  room: null,
  endsAt: 0,
  publicOrigin: null,
  error: null,
}

export type Entry = Extract<ClientMessage, { type: 'create' | 'join' | 'resume' }>

/** One seat in one duel. Reconnects by itself until the server says it's over. */
export class DuelClient {
  state: DuelState = IDLE
  private socket: WebSocket | null = null
  private seat: { code: string; token: string } | null = null
  private retry = 0
  private retryTimer = 0
  private onChange: (state: DuelState) => void

  constructor(onChange: (state: DuelState) => void) {
    this.onChange = onChange
  }

  /** Takes back a seat after a page reload, unless the page is for another duel. */
  resumeSaved(linkCode: string | null): void {
    try {
      this.seat = JSON.parse(load('sessionStorage', SEAT_KEY) ?? 'null')
    } catch {
      this.seat = null
    }
    if (this.seat && linkCode && this.seat.code !== linkCode) this.remember(null)
    if (this.seat) this.connect({ type: 'resume', ...this.seat })
  }

  enter(entry: Entry): void {
    this.close()
    this.remember(null)
    this.connect(entry)
  }

  send(message: ClientMessage): void {
    if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(message))
  }

  leave(): void {
    this.send({ type: 'leave' })
    this.remember(null)
    this.close()
    this.set(IDLE)
  }

  /** Drops the connection but keeps the seat, e.g. when the page goes away. */
  close(): void {
    clearTimeout(this.retryTimer)
    const socket = this.socket
    this.socket = null
    socket?.close()
  }

  private connect(entry: Entry): void {
    const url = new URL(DUEL_PATH, window.location.href)
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
    const socket = new WebSocket(url)
    this.socket = socket
    this.set({ ...this.state, connection: 'connecting', error: null })
    socket.onopen = () => {
      if (socket === this.socket) this.send(entry)
    }
    socket.onmessage = (e) => {
      if (socket === this.socket) this.receive(JSON.parse(e.data) as ServerMessage)
    }
    socket.onclose = () => {
      if (socket !== this.socket) return
      this.socket = null
      if (this.seat) {
        this.set({ ...this.state, connection: 'connecting' })
        const seat = this.seat
        const wait = Math.min(3000, 300 * 2 ** this.retry++)
        this.retryTimer = window.setTimeout(() => this.connect({ type: 'resume', ...seat }), wait)
      } else {
        this.set({ ...IDLE, error: "Couldn't reach the duel server. Check your connection and try again." })
      }
    }
  }

  private receive(message: ServerMessage): void {
    switch (message.type) {
      case 'seat':
        this.remember({ code: message.code, token: message.token })
        break
      case 'room':
        this.retry = 0
        this.set({
          ...this.state,
          connection: 'open',
          room: message.room,
          endsAt: performance.now() + message.room.msLeft,
        })
        break
      case 'public-origin':
        this.set({ ...this.state, publicOrigin: message.origin })
        break
      case 'error':
        this.remember(null)
        this.close()
        this.set({ ...IDLE, error: ERRORS[message.code] })
        break
    }
  }

  private remember(seat: { code: string; token: string } | null): void {
    this.seat = seat
    save('sessionStorage', SEAT_KEY, seat && JSON.stringify(seat))
  }

  private set(state: DuelState): void {
    this.state = state
    this.onChange(state)
  }
}
