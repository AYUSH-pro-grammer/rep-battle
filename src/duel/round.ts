import { reviewSet } from '../engine/feedback'
import type { EngineOutput, RepEvent } from '../engine/types'
import type { ClientMessage } from './protocol'
import type { DuelState } from './client'

/** The start position must be held this long before the player counts as ready. */
export const POSITION_HOLD_MS = 1000

/**
 * Turns what the rep engine sees into duel messages. Reps only count between the
 * start and the buzzer, judged on this device's clock.
 */
export class RoundTracker {
  /** This round's events, for the score, feedback and review. */
  events: RepEvent[] = []
  private round = 0
  private phase: string | null = null
  private carried = 0
  private topSince: number | null = null
  private reported = false
  private reviewed = true
  private send: (message: ClientMessage) => void
  private resetEngine: () => void

  constructor(send: (message: ClientMessage) => void, resetEngine: () => void) {
    this.send = send
    this.resetEngine = resetEngine
  }

  get reps(): number {
    return this.carried + this.events.filter((e) => e.type === 'rep-completed').length
  }

  /** Call on every duel state change. */
  sync({ room, connection }: DuelState): void {
    if (!room) {
      this.phase = null
      this.round = 0
      return
    }
    if (connection !== 'open') {
      // The server forgets our position while we're away.
      this.phase = this.phase === 'live' ? 'live-offline' : null
      return
    }
    const before = this.phase
    this.phase = room.phase
    if (room.phase === 'position' && before !== 'position') {
      this.topSince = null
      this.reported = false
    }
    if (room.phase === 'live' && room.round !== this.round) {
      this.round = room.round
      // Not zero only when the page was reloaded mid-round.
      this.carried = room.players[room.you]?.reps ?? 0
      this.events = []
      this.reviewed = false
      this.resetEngine()
    } else if (room.phase === 'live' && before === 'live-offline') {
      this.send({ type: 'reps', round: this.round, total: this.reps })
    }
    if (room.phase === 'finished' && !this.reviewed && room.round === this.round) {
      this.reviewed = true
      const { notCounted, averageSeconds, tips } = reviewSet(this.events)
      this.send({
        type: 'review',
        round: this.round,
        review: { notCounted, averageSeconds, tips: tips.slice(0, 3) },
      })
    }
  }

  /** Call on every camera frame. */
  frame(out: EngineOutput, now: number, endsAt: number): void {
    if (this.phase === 'position') {
      this.topSince = out.phase === 'top' ? (this.topSince ?? now) : null
      const ready = this.topSince !== null && now - this.topSince >= POSITION_HOLD_MS
      if (ready !== this.reported) this.reportPosition(ready)
    }
    const live = this.phase === 'live' || this.phase === 'live-offline'
    if (!live || now > endsAt || out.events.length === 0) return
    this.events = [...this.events, ...out.events]
    if (out.events.some((e) => e.type === 'rep-completed')) {
      this.send({ type: 'reps', round: this.round, total: this.reps })
    }
  }

  /** The camera stopped, so there is no position any more. */
  cameraOff(): void {
    this.topSince = null
    if (this.reported) this.reportPosition(false)
  }

  private reportPosition(ok: boolean): void {
    this.reported = ok
    this.send({ type: 'position', ok })
  }
}
