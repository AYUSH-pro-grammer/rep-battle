import {
  EXERCISES,
  FRONT_PUSHUP,
  PUSHUP_POSTURE,
  SQUAT_POSTURE,
  TRACKING,
  type ExerciseConfig,
} from './config'
import {
  angleAt,
  distance,
  hipOffset,
  LANDMARK_INDEX,
  readJoints,
  tiltFromHorizontal,
  type JointName,
  type Joints,
} from './geometry'
import type {
  EngineOutput,
  Exercise,
  HipLine,
  Landmark,
  Phase,
  PoseFrame,
  RepEvent,
  RepRejected,
  Side,
  Tracking,
  View,
} from './types'

/** Push-ups need one arm only, so the legs can be out of frame or hidden. */
const REQUIRED: Record<Exercise, JointName[]> = {
  pushup: ['shoulder', 'elbow', 'wrist'],
  squat: ['shoulder', 'hip', 'knee', 'ankle'],
}

/** One frame seen from the chosen side. */
interface Body {
  joints: Joints
  sees(joint: JointName): boolean
  view: View
}

interface Attempt {
  startedAt: number
  minAngle: number
  /** Furthest drop of the hips (squats) or shoulders (push-ups). */
  maxDrop: number
  hipOffsetSum: number
  hipSamples: number
}

/**
 * Counts reps from timestamped landmarks. No DOM, camera or clock access, so
 * the same frames always give the same result.
 */
export class RepEngine {
  private exercise: Exercise
  private count = 0
  private phase: Phase = 'setup'
  private tracking: Tracking = 'searching'
  private side: Side | null = null
  private view: View | null = null
  private angle: number | null = null
  private missing: JointName[] = []
  private lastT = -Infinity
  private lastGoodT = -Infinity
  private hold: { zone: 'top' | 'bottom'; since: number } | null = null
  private attempt: Attempt | null = null
  /** The body at the last confirmed top; drops are measured from here. */
  private start: Joints | null = null

  constructor(exercise: Exercise) {
    this.exercise = exercise
  }

  /** Clears the count and any partial rep. */
  reset(): void {
    this.count = 0
    this.interrupt()
  }

  setExercise(exercise: Exercise): void {
    this.exercise = exercise
    this.reset()
  }

  /** Drops any partial rep but keeps the count, e.g. when the camera restarts. */
  interrupt(): void {
    this.tracking = 'searching'
    this.missing = []
    this.clearRep()
  }

  snapshot(events: RepEvent[] = []): EngineOutput {
    return {
      exercise: this.exercise,
      phase: this.phase,
      tracking: this.tracking,
      count: this.count,
      side: this.side,
      missing: this.missing,
      angle: this.angle,
      events,
    }
  }

  update(frame: PoseFrame): EngineOutput {
    if (!(frame.t > this.lastT)) return this.snapshot()
    const events: RepEvent[] = []
    const dt = frame.t - this.lastT
    this.lastT = frame.t

    if (this.tracking === 'tracked' && dt > TRACKING.maxGapMs) this.lose(frame.t, events)

    const required = REQUIRED[this.exercise]
    const side = frame.landmarks && (this.side ?? clearestSide(frame.landmarks, required))
    this.missing =
      frame.landmarks && side
        ? required.filter((name) => visibility(frame.landmarks!, side, name) < TRACKING.minVisibility)
        : []
    if (!frame.landmarks || !side || this.missing.length > 0) {
      this.hold = null
      if (this.tracking === 'tracked' && frame.t - this.lastGoodT > TRACKING.graceMs) {
        this.lose(frame.t, events)
      }
      return this.snapshot(events)
    }

    this.tracking = 'tracked'
    const body = this.readBody(frame.landmarks, side, frame.aspect)

    if (!this.inPosition(body)) {
      this.hold = null
      if (this.phase === 'setup') {
        this.clearRep()
        this.lastGoodT = frame.t
      } else if (frame.t - this.lastGoodT > TRACKING.graceMs) {
        this.reject(frame.t, 'left-position', events)
        this.clearRep()
        this.lastGoodT = frame.t
      }
      return this.snapshot(events)
    }

    this.side = side
    this.view = body.view
    this.lastGoodT = frame.t
    const raw = this.measure(body)
    this.angle =
      this.angle === null
        ? raw
        : this.angle + (raw - this.angle) * (1 - Math.exp(-dt / TRACKING.smoothingMs))
    this.advance(frame.t, this.angle, body, events)
    return this.snapshot(events)
  }

  private get config(): ExerciseConfig {
    return this.exercise === 'pushup' && this.view === 'front'
      ? FRONT_PUSHUP
      : EXERCISES[this.exercise]
  }

  private readBody(landmarks: Landmark[], side: Side, aspect: number): Body {
    const joints = readJoints(landmarks, side, aspect)
    const sees = (name: JointName) => visibility(landmarks, side, name) >= TRACKING.minVisibility
    // The view is fixed together with the side, so it can't change mid-rep.
    if (this.view) return { joints, sees, view: this.view }
    const other = readJoints(landmarks, side === 'left' ? 'right' : 'left', aspect)
    const faceOn =
      this.exercise === 'pushup' &&
      distance(joints.shoulder, other.shoulder) >=
        PUSHUP_POSTURE.frontShoulderRatio * armLength(joints)
    return { joints, sees, view: faceOn ? 'front' : 'side' }
  }

  /** Must hold for the whole rep. */
  private inPosition({ joints: j, sees, view }: Body): boolean {
    if (this.exercise === 'squat') return true
    if (this.handsMoved(j)) return false
    // Hands are on the floor in a push-up, so knees can't be well below them.
    const kneeDrop = j.knee.y - j.wrist.y
    if (sees('knee') && kneeDrop > PUSHUP_POSTURE.standingKneeDrop * armLength(j)) return false
    if (view === 'front') return true
    const end = (['ankle', 'knee', 'hip'] as const).find(sees)
    return !end || tiltFromHorizontal(j.shoulder, j[end]) <= PUSHUP_POSTURE.maxBodyTilt
  }

  private handsMoved(j: Joints): boolean {
    if (!this.start) return false
    const limit = PUSHUP_POSTURE.maxHandShift * armLength(this.start)
    return distance(j.wrist, this.start.wrist) > limit
  }

  /**
   * A push-up start only moves up to the tallest arm position seen. Otherwise it
   * would follow the body down at the beginning of a rep and hide the movement.
   */
  private isBetterStart(j: Joints): boolean {
    if (this.exercise === 'squat' || !this.start) return true
    return (
      distance(j.shoulder, j.wrist) >= distance(this.start.shoulder, this.start.wrist)
    )
  }

  /** Extra check for the start position. */
  private atStart(j: Joints): boolean {
    if (this.exercise === 'pushup') {
      return (
        j.wrist.y > j.shoulder.y &&
        90 - tiltFromHorizontal(j.shoulder, j.wrist) <= PUSHUP_POSTURE.maxArmTilt
      )
    }
    return (
      j.shoulder.y < j.hip.y &&
      j.hip.y < j.knee.y &&
      j.knee.y < j.ankle.y &&
      90 - tiltFromHorizontal(j.hip, j.ankle) <= SQUAT_POSTURE.maxLegTilt
    )
  }

  private measure({ joints: j, view }: Body): number {
    if (this.exercise === 'squat') return angleAt(j.hip, j.knee, j.ankle)
    const seen = angleAt(j.shoulder, j.elbow, j.wrist)
    if (view === 'side' || !this.start) return seen
    // Face-on, tucked elbows bend away from the camera and still look straight.
    // The shoulder-to-hand distance shrinks either way, so turn that into the
    // elbow angle it implies and use whichever shows the deeper bend.
    const ratio = distance(j.shoulder, j.wrist) / distance(this.start.shoulder, this.start.wrist)
    const implied =
      (2 * Math.asin(Math.min(1, ratio * PUSHUP_POSTURE.armHeightSlack)) * 180) / Math.PI
    return Math.min(seen, implied)
  }

  /** How far the body has come down from the start position, as a fraction. */
  private drop(j: Joints): number {
    if (!this.start) return 0
    return this.exercise === 'squat'
      ? (j.hip.y - this.start.hip.y) / Math.max(this.start.ankle.y - this.start.hip.y, 1e-6)
      : (j.shoulder.y - this.start.shoulder.y) / armLength(this.start)
  }

  /** The body itself has to come down; bending an arm or a leg is not enough. */
  private loweredEnough(drop: number): boolean {
    if (this.exercise === 'squat') return drop >= SQUAT_POSTURE.minHipDrop
    return drop >= PUSHUP_POSTURE.minShoulderDrop
  }

  private advance(t: number, angle: number, body: Body, events: RepEvent[]): void {
    const { joints, sees, view } = body
    const cfg = this.config
    const drop = this.drop(joints)
    const atTop = angle >= cfg.topAngle && this.atStart(joints)
    const atBottom = angle <= cfg.bottomAngle && this.loweredEnough(drop)
    const confirmed = this.confirm(t, atTop ? 'top' : atBottom ? 'bottom' : null)

    if (this.phase === 'top' && angle < cfg.leaveTopAngle) {
      this.phase = 'down'
      this.attempt = { startedAt: t, minAngle: angle, maxDrop: 0, hipOffsetSum: 0, hipSamples: 0 }
    }
    if (this.attempt) {
      this.attempt.minAngle = Math.min(this.attempt.minAngle, angle)
      this.attempt.maxDrop = Math.max(this.attempt.maxDrop, drop)
      if (this.exercise === 'pushup' && view === 'side' && sees('hip') && sees('ankle')) {
        this.attempt.hipOffsetSum += hipOffset(joints)
        this.attempt.hipSamples += 1
      }
    }

    switch (this.phase) {
      case 'setup':
        if (confirmed === 'top') this.enterTop(joints)
        // Until a start position is being held, keep choosing the clearest side.
        else if (this.hold?.zone !== 'top') this.releaseSide()
        break
      case 'top':
        if (atTop && this.isBetterStart(joints)) this.start = joints
        break
      case 'down':
        if (confirmed === 'bottom') this.phase = 'up'
        else if (confirmed === 'top') {
          this.reject(t, 'shallow', events)
          this.enterTop(joints)
        }
        break
      case 'up':
        if (confirmed === 'top') {
          this.finish(t, events)
          this.enterTop(joints)
        }
        break
    }
  }

  private finish(t: number, events: RepEvent[]): void {
    const attempt = this.attempt
    if (!attempt) return
    const durationMs = t - attempt.startedAt
    if (durationMs < TRACKING.minRepMs) {
      this.reject(t, 'too-fast', events)
      return
    }
    this.count += 1
    events.push({
      type: 'rep-completed',
      exercise: this.exercise,
      count: this.count,
      t,
      durationMs,
      minAngle: attempt.minAngle,
      hipLine: attempt.hipSamples ? classifyHips(attempt.hipOffsetSum / attempt.hipSamples) : null,
    })
  }

  private reject(t: number, reason: RepRejected['reason'], events: RepEvent[]): void {
    const attempt = this.attempt
    if (!attempt || attempt.minAngle > this.config.attemptAngle) return
    // Stepping, waving or lifting a knee bends a joint without lowering the body.
    if (attempt.maxDrop < TRACKING.attemptDrop) return
    events.push({
      type: 'rep-rejected',
      exercise: this.exercise,
      t,
      reason,
      minAngle: attempt.minAngle,
      targetAngle: this.config.bottomAngle,
    })
  }

  private lose(t: number, events: RepEvent[]): void {
    this.reject(t, 'tracking-lost', events)
    this.clearRep()
    this.tracking = 'lost'
  }

  private clearRep(): void {
    this.phase = 'setup'
    this.hold = null
    this.attempt = null
    this.start = null
    this.releaseSide()
  }

  /** View and smoothed angle belong to one side, so they are dropped together. */
  private releaseSide(): void {
    this.side = null
    this.view = null
    this.angle = null
  }

  private enterTop(joints: Joints): void {
    this.phase = 'top'
    this.attempt = null
    this.start = joints
  }

  /** Returns the zone once it has been held long enough. */
  private confirm(t: number, zone: 'top' | 'bottom' | null): 'top' | 'bottom' | null {
    if (!zone) {
      this.hold = null
      return null
    }
    if (this.hold?.zone !== zone) {
      this.hold = { zone, since: t }
      return null
    }
    return t - this.hold.since >= TRACKING.holdMs ? zone : null
  }
}

/** Upper arm plus forearm, so it barely changes while the elbow bends. */
function armLength(j: Joints): number {
  return Math.max(distance(j.shoulder, j.elbow) + distance(j.elbow, j.wrist), 1e-6)
}

function classifyHips(offset: number): HipLine {
  if (offset > PUSHUP_POSTURE.hipLineTolerance) return 'low'
  if (offset < -PUSHUP_POSTURE.hipLineTolerance) return 'high'
  return 'straight'
}

/** 0 when the joint is missing or off-screen. */
function visibility(landmarks: Landmark[], side: Side, name: JointName): number {
  const m = TRACKING.frameMargin
  const p = landmarks[LANDMARK_INDEX[side][name]]
  if (!p || p.x < -m || p.x > 1 + m || p.y < -m || p.y > 1 + m) return 0
  return p.visibility ?? 0
}

function clearestSide(landmarks: Landmark[], required: JointName[]): Side {
  const weakest = (side: Side) =>
    Math.min(...required.map((name) => visibility(landmarks, side, name)))
  return weakest('left') >= weakest('right') ? 'left' : 'right'
}
