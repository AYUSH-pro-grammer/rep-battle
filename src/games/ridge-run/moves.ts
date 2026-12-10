import type { NormalizedLandmark } from '@mediapipe/tasks-vision'

export type Lane = -1 | 0 | 1

/** What the body is doing, read from one camera frame. */
export interface Moves {
  /** Both shoulders are in the picture. */
  seen: boolean
  /** The lane the player is standing in. */
  lane: Lane
  /** How far the body is from where it stood at the start, in shoulder widths. Right is positive. */
  side: number
  /** How far the hips have risen since the start, in torsos. Down is negative. */
  rise: number
  /** Squatting now. */
  low: boolean
  /** True only on the frame a jump is first seen. */
  jumped: boolean
}

export type CalibrationHint = 'nobody' | 'hips' | 'close' | 'hold' | 'done'

export interface Calibration {
  progress: number
  hint: CalibrationHint
}

interface Point {
  x: number
  y: number
}

/** Mirrored like the screen, y up, in picture heights. */
interface Body {
  shoulder: Point
  hip: Point | null
  shoulderWidth: number
}

interface Baseline {
  shoulder: Point
  hip: Point
  torso: number
  shoulderWidth: number
}

// MediaPipe landmark numbers. L is the player's left.
const SHOULDER_L = 11
const SHOULDER_R = 12
const HIP_L = 23
const HIP_R = 24
const MIN_VISIBILITY = 0.5

/** Seconds of standing still that set where the middle is. */
export const CALIBRATE_SECONDS = 1.2
/** Further than this from where standing still started, in torsos, and it starts over. */
const CALIBRATE_DRIFT = 0.18

/** Sideways step that moves you into a side lane, in shoulder widths, and the step back. */
const SIDE_IN = 0.75
const SIDE_OUT = 0.45
/** Hip rise that counts as a jump, in torsos, and how low they must come again before the next. */
const JUMP_RISE = 0.16
const JUMP_REARM = 0.08
/** Hip drop that counts as a squat, in torsos, and the height you stand back up to. */
const SQUAT_DROP = 0.28
const SQUAT_UP = 0.16
/** A landing bends the knees, so a squat cannot start straight after a jump. */
const AFTER_JUMP = 0.45
/** Seconds of smoothing. Short, so moves still feel instant. */
const SMOOTH = 0.04
/** Standing height slowly follows the player, so a camera that slips a little does not matter. */
const FOLLOW = 4

function point(l: NormalizedLandmark | undefined, aspect: number): Point | null {
  if (!l || (l.visibility ?? 1) < MIN_VISIBILITY) return null
  if (l.x < 0 || l.x > 1 || l.y < 0 || l.y > 1) return null
  return { x: (1 - l.x) * aspect, y: 1 - l.y }
}

const mid = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })

function readBody(landmarks: NormalizedLandmark[] | null, aspect: number): Body | null {
  if (!landmarks) return null
  const sl = point(landmarks[SHOULDER_L], aspect)
  const sr = point(landmarks[SHOULDER_R], aspect)
  if (!sl || !sr) return null
  const hl = point(landmarks[HIP_L], aspect)
  const hr = point(landmarks[HIP_R], aspect)
  return {
    shoulder: mid(sl, sr),
    hip: hl && hr ? mid(hl, hr) : null,
    shoulderWidth: Math.hypot(sl.x - sr.x, sl.y - sr.y),
  }
}

/**
 * Turns body points into the three moves of the game: which lane you stand
 * in, jumps and squats. Everything is measured against how you stood while
 * calibrating, in your own body sizes, so distance from the camera matters little.
 */
export class MoveReader {
  private base: Baseline | null = null
  private hold: { since: number; anchor: Point; samples: Body[] } | null = null
  private last = 0
  private side = 0
  private rise = 0
  private lane: Lane = 0
  private low = false
  private armed = true
  private jumpAt = -Infinity

  get calibrated(): boolean {
    return this.base !== null
  }

  reset(): void {
    this.base = null
    this.hold = null
    this.side = 0
    this.rise = 0
    this.lane = 0
    this.low = false
    this.armed = true
    this.jumpAt = -Infinity
  }

  /** Call with every frame until it reports done. */
  calibrate(landmarks: NormalizedLandmark[] | null, aspect: number, t: number): Calibration {
    const body = readBody(landmarks, aspect)
    if (!body) {
      this.hold = null
      return { progress: 0, hint: 'nobody' }
    }
    if (!body.hip) {
      this.hold = null
      return { progress: 0, hint: 'hips' }
    }
    const torso = Math.hypot(body.shoulder.x - body.hip.x, body.shoulder.y - body.hip.y)
    // Shoulders to hips over half the picture: too close to jump or squat in view.
    if (torso > 0.5) {
      this.hold = null
      return { progress: 0, hint: 'close' }
    }
    const moved = this.hold ? Math.hypot(body.hip.x - this.hold.anchor.x, body.hip.y - this.hold.anchor.y) / torso : Infinity
    if (!this.hold || moved > CALIBRATE_DRIFT) this.hold = { since: t, anchor: body.hip, samples: [] }
    this.hold.samples.push(body)
    const progress = Math.min(1, (t - this.hold.since) / CALIBRATE_SECONDS)
    if (progress < 1) return { progress, hint: 'hold' }

    const n = this.hold.samples.length
    const sum = (f: (b: Body) => number) => this.hold!.samples.reduce((s, b) => s + f(b), 0) / n
    const shoulder = { x: sum((b) => b.shoulder.x), y: sum((b) => b.shoulder.y) }
    const hip = { x: sum((b) => b.hip!.x), y: sum((b) => b.hip!.y) }
    this.base = {
      shoulder,
      hip,
      torso: Math.hypot(shoulder.x - hip.x, shoulder.y - hip.y),
      shoulderWidth: Math.max(sum((b) => b.shoulderWidth), 0.02),
    }
    this.hold = null
    this.last = t
    this.side = 0
    this.rise = 0
    this.lane = 0
    this.low = false
    this.armed = true
    return { progress: 1, hint: 'done' }
  }

  read(landmarks: NormalizedLandmark[] | null, aspect: number, t: number): Moves {
    const body = readBody(landmarks, aspect)
    const base = this.base
    if (!body || !base) {
      this.last = t
      return { seen: false, lane: this.lane, side: this.side, rise: this.rise, low: this.low, jumped: false }
    }
    const dt = Math.min(Math.max(t - this.last, 0), 0.25)
    this.last = t

    // With the hips out of the picture, the shoulders stand in for them.
    const dx = body.hip
      ? (body.shoulder.x - base.shoulder.x + body.hip.x - base.hip.x) / 2
      : body.shoulder.x - base.shoulder.x
    const dy = body.hip ? body.hip.y - base.hip.y : body.shoulder.y - base.shoulder.y
    const k = 1 - Math.exp(-dt / SMOOTH)
    this.side += (dx / base.shoulderWidth - this.side) * k
    this.rise += (dy / base.torso - this.rise) * k

    const s = this.side
    if (this.lane === 0) this.lane = s > SIDE_IN ? 1 : s < -SIDE_IN ? -1 : 0
    else if (this.lane === 1) this.lane = s < -SIDE_IN ? -1 : s < SIDE_OUT ? 0 : 1
    else this.lane = s > SIDE_IN ? 1 : s > -SIDE_OUT ? 0 : -1

    let jumped = false
    if (this.armed && !this.low && this.rise > JUMP_RISE) {
      jumped = true
      this.armed = false
      this.jumpAt = t
    } else if (!this.armed && this.rise < JUMP_REARM) {
      this.armed = true
    }

    if (!this.low && this.rise < -SQUAT_DROP && t - this.jumpAt > AFTER_JUMP) this.low = true
    else if (this.low && this.rise > -SQUAT_UP) this.low = false

    // Standing quietly: let the standing height follow slowly.
    if (!this.low && this.armed && Math.abs(this.rise) < JUMP_REARM) {
      const f = 1 - Math.exp(-dt / FOLLOW)
      if (body.hip) base.hip.y += (body.hip.y - base.hip.y) * f
      base.shoulder.y += (body.shoulder.y - base.shoulder.y) * f
    }

    return { seen: true, lane: this.lane, side: this.side, rise: this.rise, low: this.low, jumped }
  }
}
