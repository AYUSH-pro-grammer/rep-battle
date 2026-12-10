import type { Point } from '../shared/handTracker'
import type { JoinedHands } from '../shared/joinedHands'
import { BALLS, SERVE_Z, type BallType, type Serve } from './balls'
import { MODES, OPPONENTS, SERVES_EACH, TOTAL_SERVES, type Mode, type ModeId, type Opponent } from './modes'

/** Half the width and height of the play area. The shorter side is always 1. */
export interface Arena {
  halfW: number
  halfH: number
}

/** The one catching ring, in play-area units. */
export interface Ring extends JoinedHands {
  r: number
}

export type Phase = 'warmup' | 'card' | 'ready' | 'toss' | 'flight' | 'contact' | 'result' | 'done'
export type Verdict = 'perfect' | 'good' | 'miss'

export interface ServeResult {
  type: BallType
  verdict: Verdict
  /** Seconds from the hit until a hand moved towards the ball, if it was measured. */
  reaction: number | null
  points: number
}

export type MatchEvent = 'apart' | 'touch' | 'card' | 'whistle' | 'toss' | 'hit' | 'arrive' | Verdict | 'done'

export const CARD_TIME = 2.3
export const TOSS_TIME = 0.95
export const CONTACT_TIME = 0.38
export const RESULT_TIME = 1.5
/** The catch is judged a moment after the ball arrives, to make up for camera delay. */
const JUDGE_TIME = 0.1
/** A hand the camera lost longer ago than this can't catch. */
const LOST_LIMIT = 0.4
/** Nobody reacts faster than this, so earlier movement is ignored. */
const FASTEST_REACTION = 0.12
const REACTION_MOVE = 0.1
const WARMUP_HOLD = 0.2

export const isLost = (item: { lostFor: number }) => item.lostFor > LOST_LIMIT

/** One match of 12 serves. Knows nothing about the camera or the screen. */
export class Match {
  readonly mode: Mode
  phase: Phase = 'warmup'
  /** Seconds spent in the current phase. */
  time = 0
  index = 0
  serve!: Serve
  results: ServeResult[] = []
  score = 0
  streak = 0
  bestStreak = 0
  ring: Ring | null = null
  warmupTargets: Point[]
  warmupDone = 0

  private arena: Arena
  private random: () => number
  private hold = 0
  private readyFor = 0
  private reaction: number | null = null
  private start: Point | null = null
  private closest = Infinity
  private events: MatchEvent[] = []

  constructor(modeId: ModeId, arena: Arena, random: () => number = Math.random) {
    this.mode = MODES[modeId]
    this.arena = arena
    this.random = random
    this.warmupTargets = this.warmupSpots()
    this.prepareServe()
  }

  get opponent(): Opponent {
    return OPPONENTS[Math.min(OPPONENTS.length - 1, Math.floor(this.index / SERVES_EACH))]
  }

  get result(): ServeResult | undefined {
    return this.phase === 'result' || this.phase === 'contact' ? this.results[this.index] : undefined
  }

  get handVisible(): boolean {
    return this.ring !== null && !isLost(this.ring)
  }

  /** Hands are apart while the player should be ready to receive. */
  get waitingForHands(): boolean {
    return this.ring?.apart === true && (this.phase === 'warmup' || this.phase === 'ready')
  }

  resize(arena: Arena): void {
    this.arena = arena
    this.warmupTargets = this.warmupSpots()
  }

  /** Serves the current ball again, for example after a pause. */
  replay(): void {
    if (this.phase === 'toss' || this.phase === 'flight' || (this.phase === 'contact' && !this.result)) {
      this.enter('ready')
      this.prepareServe()
    }
  }

  update(dt: number, hands: JoinedHands | null): MatchEvent[] {
    this.events = []
    this.time += dt
    const waited = this.waitingForHands
    this.ring = hands && { ...hands, r: this.mode.ring }
    // A ball already on its way is taken back, and served again once you're ready.
    if (this.ring?.apart && this.phase !== 'contact') this.replay()
    if (this.waitingForHands && !waited) this.events.push('apart')

    switch (this.phase) {
      case 'warmup':
        this.warmup(dt)
        break
      case 'card':
        if (this.time >= CARD_TIME) this.enter('ready')
        break
      case 'ready':
        // Nothing is served until the hands have been in position for a moment.
        this.hold = this.handVisible && !this.waitingForHands ? this.hold + dt : 0
        if (this.hold >= this.readyFor) {
          this.enter('toss')
          this.events.push('toss')
        }
        break
      case 'toss':
        if (this.time >= TOSS_TIME) {
          this.aim()
          this.reaction = null
          this.start = null
          this.enter('flight')
          this.events.push('hit')
        }
        break
      case 'flight':
        this.measureReaction()
        if (this.time >= this.serve.duration) {
          this.closest = Infinity
          this.enter('contact')
          this.events.push('arrive')
          this.measureCatch()
        }
        break
      case 'contact':
        if (!this.result) {
          this.measureCatch()
          if (this.time >= JUDGE_TIME) this.judge()
        }
        if (this.time >= CONTACT_TIME && this.result) this.enter('result')
        break
      case 'result':
        if (this.time >= RESULT_TIME) this.next()
        break
      case 'done':
        break
    }
    return this.events
  }

  private enter(phase: Phase): void {
    this.phase = phase
    this.time = 0
    this.hold = 0
    if (phase === 'ready') {
      // A varying wait, so the serve can't be timed by rhythm.
      this.readyFor = 0.7 + this.random() * 0.9
      this.events.push('whistle')
    }
  }

  private warmupSpots(): Point[] {
    const x = Math.min(0.75, this.arena.halfW * 0.6)
    return [{ x: -x, y: -0.2 }, { x, y: -0.2 }]
  }

  private warmup(dt: number): void {
    const spot = this.warmupTargets[this.warmupDone]
    const touching = this.handVisible && !this.waitingForHands && this.ringGap(spot) < this.mode.ring
    this.hold = touching ? this.hold + dt : 0
    if (this.hold < WARMUP_HOLD) return
    this.hold = 0
    this.warmupDone += 1
    this.events.push('touch')
    if (this.warmupDone === this.warmupTargets.length) {
      this.enter('card')
      this.events.push('card')
    }
  }

  private prepareServe(): void {
    const { signature } = this.opponent
    const middle = this.index % SERVES_EACH === 1
    const mix = this.mode.mix.filter((t) => t !== signature)
    const type = middle ? mix[Math.floor(this.random() * mix.length)] : signature
    const spec = BALLS[type]
    this.serve = {
      type,
      from: { x: (this.random() * 2 - 1) * 1.6, y: spec.contactY, z: SERVE_Z },
      target: { x: 0, y: 0 },
      side: 1,
      phase: this.random() * Math.PI * 2,
      duration: spec.flight * this.mode.time,
    }
  }

  /** Picks the target at the moment of the hit, away from the ring. */
  private aim(): void {
    const reach = Math.min(this.arena.halfW - 0.25, 1.4) * this.mode.spread
    const [low, high] = this.mode.band
    let best = { x: 0, y: 0 }
    let bestGap = -1
    for (let i = 0; i < 24 && bestGap < this.mode.minMove; i++) {
      const spot = {
        x: (this.random() * 2 - 1) * reach,
        y: low + this.random() * (high - low),
      }
      const gap = this.ringGap(spot)
      if (gap > bestGap) {
        best = spot
        bestGap = gap
      }
    }
    this.serve.target = best
    // Swing out on the side away from the target, so the first read is wrong.
    this.serve.side = best.x >= 0 ? -1 : 1
  }

  private measureReaction(): void {
    const { ring } = this
    if (this.reaction !== null || !ring) return
    if (!this.start || this.time < FASTEST_REACTION) {
      this.start = { x: ring.x, y: ring.y }
      return
    }
    const dx = this.serve.target.x - this.start.x
    const dy = this.serve.target.y - this.start.y
    const moved = ((ring.x - this.start.x) * dx + (ring.y - this.start.y) * dy) / (Math.hypot(dx, dy) || 1)
    if (moved > REACTION_MOVE) this.reaction = this.time
  }

  /** Remembers the best distance, as a share of the ring's radius. */
  private measureCatch(): void {
    if (!this.ring || isLost(this.ring)) return
    this.closest = Math.min(this.closest, this.ringGap(this.serve.target) / this.ring.r)
  }

  private ringGap(spot: Point): number {
    return this.ring ? Math.hypot(this.ring.x - spot.x, this.ring.y - spot.y) : Infinity
  }

  private judge(): void {
    const verdict: Verdict = this.closest <= 0.45 ? 'perfect' : this.closest <= 1.1 ? 'good' : 'miss'
    let points = 0
    if (verdict === 'miss') {
      this.streak = 0
    } else {
      this.streak += 1
      this.bestStreak = Math.max(this.bestStreak, this.streak)
      const base = (verdict === 'perfect' ? 150 : 100) + BALLS[this.serve.type].bonus
      points = Math.round((base + Math.min(this.streak - 1, 5) * 20) * this.mode.points)
    }
    this.score += points
    this.results.push({ type: this.serve.type, verdict, reaction: this.reaction, points })
    this.events.push(verdict)
  }

  private next(): void {
    this.index += 1
    if (this.index >= TOTAL_SERVES) {
      this.enter('done')
      this.events.push('done')
      return
    }
    this.prepareServe()
    if (this.index % SERVES_EACH === 0) {
      this.enter('card')
      this.events.push('card')
    } else {
      this.enter('ready')
    }
  }
}

export interface Summary {
  received: number
  perfect: number
  averageReaction: number | null
  bestReaction: number | null
  rank: string
  comment: string
}

export function summarize(results: ServeResult[]): Summary {
  const received = results.filter((r) => r.verdict !== 'miss').length
  const reactions = results.flatMap((r) => (r.reaction === null ? [] : [r.reaction]))
  const [rank, comment] =
    received >= 12 ? ['National team', 'Nothing touched the floor.']
    : received >= 10 ? ['Captain', 'The back row is yours.']
    : received >= 7 ? ['Starter', 'You earned your place on court.']
    : received >= 4 ? ['Bench player', 'Getting there. Watch the server, not the ring.']
    : ['First-day rookie', 'Everyone starts here. Go again.']
  return {
    received,
    perfect: results.filter((r) => r.verdict === 'perfect').length,
    averageReaction: reactions.length ? reactions.reduce((a, b) => a + b, 0) / reactions.length : null,
    bestReaction: reactions.length ? Math.min(...reactions) : null,
    rank,
    comment,
  }
}
