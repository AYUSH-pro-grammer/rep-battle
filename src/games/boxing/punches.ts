import { moveFor, type Hand, type Kind, type MoveId } from './moves'

export interface Vec3 {
  x: number
  y: number
  z: number
}

/** MediaPipe body points used here. L is the player's own left. */
export const JOINTS = {
  nose: 0, shoulderL: 11, shoulderR: 12, elbowL: 13, elbowR: 14, wristL: 15, wristR: 16,
} as const
export type Joint = keyof typeof JOINTS

export interface Body {
  /** Seconds. */
  t: number
  /**
   * Mirrored like the screen, so the player's left is on the left. x to the right,
   * y up, z towards the camera, all in picture heights. Only points the camera sees.
   */
  joints: Partial<Record<Joint, Vec3>>
}

interface Landmark {
  x: number
  y: number
  z: number
  visibility?: number
}

const MIN_VISIBILITY = 0.5

/** Null unless both shoulders are seen. */
export function readBody(landmarks: Landmark[] | null, aspect: number, t: number): Body | null {
  if (!landmarks) return null
  const joints: Body['joints'] = {}
  for (const [name, index] of Object.entries(JOINTS) as [Joint, number][]) {
    const p = landmarks[index]
    if (!p) continue
    const inPicture = p.x > -0.02 && p.x < 1.02 && p.y > -0.02 && p.y < 1.02
    // The model gives z on the same scale as x, which is a share of the width.
    if (inPicture && (p.visibility ?? 1) >= MIN_VISIBILITY) joints[name] = { x: (1 - p.x) * aspect, y: 1 - p.y, z: -p.z * aspect }
  }
  return joints.shoulderL && joints.shoulderR ? { t, joints } : null
}

export const shoulderWidth = ({ joints: { shoulderL, shoulderR } }: Body) =>
  shoulderL && shoulderR ? Math.hypot(shoulderL.x - shoulderR.x, shoulderL.y - shoulderR.y) : 0

/** Both fists are up near the face, as in a boxing guard. */
export function gloves(body: Body | null): { left: boolean; right: boolean } {
  if (!body) return { left: false, right: false }
  const width = shoulderWidth(body)
  const { joints } = body
  const up = (wrist?: Vec3, shoulder?: Vec3) => !!wrist && !!shoulder && wrist.y > shoulder.y - 0.3 * width
  return { left: up(joints.wristL, joints.shoulderL), right: up(joints.wristR, joints.shoulderR) }
}

/**
 * Everything that decides what counts as a punch. Distances are in shoulder
 * widths, so it works near or far from the camera, and times are in seconds.
 */
export const TUNING = {
  /** A fist moving faster than this has started a move. */
  startSpeed: 2.2,
  /** Slower than this, a fist is at rest. */
  restSpeed: 0.8,
  /** A punch must reach this speed somewhere. */
  minPeak: 3,
  /** How far a fist must travel to count. */
  minTravel: 0.42,
  /** The main direction must cover at least this much. */
  minMain: 0.3,
  /** Turning back by this much ends a move. */
  reverse: 0.12,
  maxTime: 0.6,
  /** Two punches with one hand can't be closer than this. */
  gap: 0.16,
  /** A move this soon after a punch that ends where the punch began is the fist coming home. */
  recovery: 0.8,
  home: 0.35,
  /** An uppercut can't start lower than this below the shoulder. Lower is raising the hands. */
  lowestUppercut: -1.2,
  /** How much the camera's depth guess adds to the arm's own foreshortening. */
  zWeight: 0.5,
  /** Shoulders dropping this far is a duck... */
  duckDrop: 0.42,
  /** ...and rising back within this ends it. */
  duckRise: 0.18,
}

/** Typical arm parts, in shoulder widths. The longest seen are learned as you play. */
const UPPER_ARM = 0.85
const FOREARM = 0.72
const LEARN_LIMIT = 1.35

const sub = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z })
const length = (v: Vec3) => Math.hypot(v.x, v.y, v.z)
const flat = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.y - b.y)

/**
 * The kind of punch a fist's path is, or null if it isn't one. `d` is how far
 * the fist moved relative to its shoulder: x to the right, y up, z towards the
 * camera. Moving back, down or outwards is never a punch, so pulling a fist back
 * to the guard does nothing. `from` is where the fist started, relative to the shoulder.
 */
export function classify(hand: Hand, d: Vec3, from?: Vec3): Exclude<Kind, 'duck'> | null {
  const across = hand === 'left' ? d.x : -d.x
  if (length(d) < TUNING.minTravel) return null
  const scores = [
    ['straight', d.z],
    ['uppercut', d.y],
    ['hook', across * 0.9],
  ] as const
  const [kind, main] = [...scores].sort((a, b) => b[1] - a[1])[0]
  const backwards = Math.max(-d.z, -d.y, -across)
  if (main < TUNING.minMain || backwards > main) return null
  if (kind === 'uppercut' && from && from.y < TUNING.lowestUppercut) return null
  return kind
}

interface Sample {
  t: number
  at: Vec3
  speed: number
}

/** Watches one arm and finds its punches. */
class Arm {
  readonly hand: Hand
  last = ''
  private history: Sample[] = []
  private vel: Vec3 = { x: 0, y: 0, z: 0 }
  private moving = false
  private start: Sample | null = null
  private best: Sample | null = null
  private peak = 0
  /** When the last punch reached its furthest point. */
  landedAt = -Infinity
  /** Where the last punch started from. */
  private home: Vec3 | null = null
  private upper = UPPER_ARM
  private fore = FOREARM

  constructor(hand: Hand) {
    this.hand = hand
  }

  lose(): void {
    this.history = []
    this.moving = false
    this.vel = { x: 0, y: 0, z: 0 }
  }

  /** Where the fist is relative to the shoulder. Depth comes from how short the arm looks, and the camera's own guess. */
  private place(shoulder: Vec3, elbow: Vec3, wrist: Vec3, width: number, dt: number): Vec3 {
    const u = flat(elbow, shoulder) / width
    const f = flat(wrist, elbow) / width
    // Slowly forget a long arm, in case it was a tracking mistake.
    const forget = Math.min(1, dt / 20)
    this.upper = Math.min(UPPER_ARM * LEARN_LIMIT, Math.max(u, this.upper - (this.upper - UPPER_ARM) * forget))
    this.fore = Math.min(FOREARM * LEARN_LIMIT, Math.max(f, this.fore - (this.fore - FOREARM) * forget))
    const depth = Math.sqrt(Math.max(0, this.upper ** 2 - u ** 2)) + Math.sqrt(Math.max(0, this.fore ** 2 - f ** 2))
    return {
      x: (wrist.x - shoulder.x) / width,
      y: (wrist.y - shoulder.y) / width,
      z: depth + (TUNING.zWeight * (wrist.z - shoulder.z)) / width,
    }
  }

  update(shoulder: Vec3, elbow: Vec3, wrist: Vec3, width: number, t: number): MoveId | null {
    const previous = this.history[this.history.length - 1]
    const dt = previous ? t - previous.t : 0
    if (previous && (dt <= 0 || dt > 0.25)) this.lose()
    const at = this.place(shoulder, elbow, wrist, width, Math.max(0, dt))
    const before = this.history[this.history.length - 1]
    if (!before) {
      this.history.push({ t, at, speed: 0 })
      return null
    }
    const raw = sub(at, before.at)
    const k = 1 - Math.exp(-dt / 0.035)
    this.vel = {
      x: this.vel.x + (raw.x / dt - this.vel.x) * k,
      y: this.vel.y + (raw.y / dt - this.vel.y) * k,
      z: this.vel.z + (raw.z / dt - this.vel.z) * k,
    }
    const now: Sample = { t, at, speed: length(this.vel) }
    this.history.push(now)
    while (this.history.length > 2 && this.history[0].t < t - 0.5) this.history.shift()

    if (!this.moving) {
      if (now.speed >= TUNING.startSpeed) this.begin(this.restingBefore(t), now)
      return null
    }
    this.peak = Math.max(this.peak, now.speed)
    const travelled = length(sub(now.at, this.start!.at))
    if (travelled > length(sub(this.best!.at, this.start!.at))) this.best = now
    const turned = length(sub(this.best!.at, this.start!.at)) - travelled > TUNING.reverse
    const stopped = now.speed < Math.max(TUNING.restSpeed, this.peak * 0.3)
    if (!turned && !stopped && t - this.start!.t < TUNING.maxTime) return null

    const move = this.finish()
    // A fist that turns round is already making its next move, from the turning point.
    if (turned && now.speed >= TUNING.restSpeed) this.begin(this.best!, now)
    return move
  }

  /** The last moment the fist was still, not long ago. */
  private restingBefore(t: number): Sample {
    for (let i = this.history.length - 2; i >= 0; i--) {
      const sample = this.history[i]
      if (sample.speed <= TUNING.restSpeed || sample.t < t - 0.3) return sample
    }
    return this.history[0]
  }

  private begin(start: Sample, now: Sample): void {
    this.moving = true
    this.start = start
    this.best = now
    this.peak = now.speed
  }

  private finish(): MoveId | null {
    this.moving = false
    const start = this.start!
    const best = this.best!
    const d = sub(best.at, start.at)
    const comingHome = this.home !== null && start.t - this.landedAt < TUNING.recovery && length(sub(best.at, this.home)) < TUNING.home
    if (comingHome) this.home = null
    const kind = this.peak >= TUNING.minPeak && !comingHome ? classify(this.hand, d, start.at) : null
    this.last = `${this.hand} ${kind ?? (comingHome ? 'home' : '-')} x${d.x.toFixed(2)} y${d.y.toFixed(2)} z${d.z.toFixed(2)} v${this.peak.toFixed(1)}`
    if (!kind || best.t - this.landedAt < TUNING.gap) return null
    this.landedAt = best.t
    this.home = start.at
    return moveFor(this.hand, kind)
  }
}

/** Watches the shoulders and finds a duck. */
class DuckWatch {
  private base: number | null = null
  private down = false
  private downAt = 0
  private last = 0

  reset(): void {
    this.base = null
    this.down = false
  }

  update(y: number, width: number, t: number): boolean {
    const dt = t - this.last
    this.last = t
    if (this.base === null || dt <= 0 || dt > 1) {
      this.base = y
      this.down = false
      return false
    }
    const drop = (this.base - y) / width
    if (this.down) {
      // Standing up again, or staying down so long it is the new normal.
      if (drop < TUNING.duckRise || t - this.downAt > 3) {
        this.down = false
        this.base = y
      }
      return false
    }
    // Standing taller is taken at once; sinking slowly is forgiven.
    const follow = y > this.base ? 0.3 : 1.5
    this.base += (y - this.base) * (1 - Math.exp(-dt / follow))
    if (drop < TUNING.duckDrop) return false
    this.down = true
    this.downAt = t
    return true
  }
}

export interface Action {
  move: MoveId
  /** When it landed, in the body's seconds. */
  t: number
}

/** Turns body positions, one camera picture at a time, into punches and ducks. */
export class MoveDetector {
  private arms = { left: new Arm('left'), right: new Arm('right') }
  private duck = new DuckWatch()
  private width = 0
  private last = 0

  reset(): void {
    this.arms.left.lose()
    this.arms.right.lose()
    this.duck.reset()
    this.width = 0
  }

  /** Recent moves of each arm, for tuning. */
  get debug(): string {
    return `${this.arms.left.last}\n${this.arms.right.last}`
  }

  update(body: Body | null): Action[] {
    if (!body) {
      this.arms.left.lose()
      this.arms.right.lose()
      return []
    }
    const dt = Math.max(0, body.t - this.last)
    this.last = body.t
    // Turning sideways makes the shoulders look narrow, so keep the widest seen lately.
    this.width = Math.max(shoulderWidth(body), this.width * Math.exp(-dt / 5))
    const width = Math.max(this.width, 0.03)
    const { joints, t } = body
    const actions: Action[] = []
    for (const [arm, s, e, w] of [
      [this.arms.left, joints.shoulderL, joints.elbowL, joints.wristL],
      [this.arms.right, joints.shoulderR, joints.elbowR, joints.wristR],
    ] as const) {
      if (!s || !e || !w) {
        arm.lose()
        continue
      }
      const move = arm.update(s, e, w, width, t)
      if (move) actions.push({ move, t: arm.landedAt })
    }
    const { shoulderL, shoulderR } = joints
    if (shoulderL && shoulderR && this.duck.update((shoulderL.y + shoulderR.y) / 2, width, t)) {
      actions.push({ move: 'duck', t })
    }
    return actions
  }
}
