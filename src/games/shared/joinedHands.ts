import type { Point, TrackedHand } from './handTracker'

/** Both hands as one point, for games played with the hands together. */
export interface JoinedHands extends Point {
  /** Seconds since the camera last saw a hand. */
  lostFor: number
  /** True once two hands have clearly been held apart for a moment. */
  apart: boolean
}

/** Hands count as apart from this many hand lengths, roughly 35 cm... */
const APART_HANDS = 3.5
/** ...and never closer than this share of the picture's height. */
const APART_MIN = 0.2
/** Once apart, the hands must come a bit closer than that to count as together. */
const BACK_TOGETHER = 0.8
/** How long hands must be apart, or together again, before it counts. */
const SETTLE = 0.25
/** How quickly the point glides when the camera gains or loses a hand. */
const GLIDE = 0.1

/**
 * Follows the middle of both hands. When hands are clasped the camera often sees
 * only one of them, then two again. Each time that happens the point glides to its
 * new place instead of jumping, so it stays one steady point.
 * Positions are 0..1 across the mirrored camera picture.
 */
export class HandJoiner {
  private source = ''
  private last: JoinedHands | null = null
  private lastAt = 0
  private offset: Point = { x: 0, y: 0 }
  private handSize = 0
  private wideFor = 0
  private apart = false

  update(hands: TrackedHand[], aspect: number, now: number): JoinedHands | null {
    const dt = Math.max(0, now - this.lastAt)
    this.lastAt = now
    const [a, b] = hands
    if (!a) {
      this.reset()
      return null
    }
    // A second hand only counts if it was in the camera's latest picture too.
    const second = b !== undefined && Math.abs(b.lostFor - a.lostFor) < 0.02 ? b : null

    // The largest recent size, because a hand pointing at the camera looks small.
    this.handSize = Math.max(this.handSize * Math.exp(-dt), a.size ?? 0, second?.size ?? 0)
    const limit = Math.max(APART_MIN, APART_HANDS * this.handSize) * (this.apart ? BACK_TOGETHER : 1)
    const wide = second !== null && Math.hypot((a.x - second.x) * aspect, a.y - second.y) > limit
    this.wideFor = Math.max(0, Math.min(SETTLE, this.wideFor + (wide ? dt : -dt)))
    if (this.wideFor >= SETTLE) this.apart = true
    else if (this.wideFor === 0) this.apart = false

    let raw: Point
    let source: string
    if (second && (!wide || this.apart)) {
      raw = { x: (a.x + second.x) / 2, y: (a.y + second.y) / 2 }
      source = `both-${Math.min(a.id, second.id)}-${Math.max(a.id, second.id)}`
    } else {
      // A far second hand may be a mistake, so until it has settled stay with the
      // hand that is nearest to where the point already is.
      const gap = (p: Point) => (this.last ? Math.hypot(p.x - this.last.x, p.y - this.last.y) : 0)
      const hand = second && gap(second) < gap(a) ? second : a
      raw = { x: hand.x, y: hand.y }
      source = `one-${hand.id}`
    }

    const fade = Math.exp(-dt / GLIDE)
    this.offset = { x: this.offset.x * fade, y: this.offset.y * fade }
    if (source !== this.source) {
      const glide = this.last !== null && this.last.lostFor < 0.3
      this.offset = glide ? { x: this.last!.x - raw.x, y: this.last!.y - raw.y } : { x: 0, y: 0 }
      this.source = source
    }

    this.last = {
      x: raw.x + this.offset.x,
      y: raw.y + this.offset.y,
      lostFor: a.lostFor,
      apart: this.apart,
    }
    return this.last
  }

  reset(): void {
    this.source = ''
    this.last = null
    this.handSize = 0
    this.wideFor = 0
    this.apart = false
  }
}
