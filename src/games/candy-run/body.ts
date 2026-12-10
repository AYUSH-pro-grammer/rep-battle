import type { Landmark } from '../../engine/types'
import { JOINTS, LIMBS, type Joint, type LimbId, type Point, type Pose } from './poses'

/** MediaPipe landmark for each joint. L is the player's left. */
const INDEX: Record<Joint, number> = {
  shoulderL: 11, shoulderR: 12, elbowL: 13, elbowR: 14, handL: 15, handR: 16,
  hipL: 23, hipR: 24, kneeL: 25, kneeR: 26, footL: 27, footR: 28,
}
const NOSE = 0
const MIN_VISIBILITY = 0.5

export interface Body {
  /** Seconds. */
  t: number
  /** Mirrored like the screen, y up, in picture heights. Only joints the camera sees. */
  joints: Partial<Record<Joint, Point>>
  /** Shoulders to hips. Distances are measured in this, so standing further away changes nothing. */
  torso: number
  /** There is space above the head to raise both arms. */
  headroom: boolean
}

/** Null unless shoulders, hips and knees are all in the picture. */
export function readBody(landmarks: Landmark[] | null, aspect: number, t: number): Body | null {
  if (!landmarks) return null
  const joints: Body['joints'] = {}
  for (const name of JOINTS) {
    const p = landmarks[INDEX[name]]
    const inPicture = p.x > 0 && p.x < 1 && p.y > 0 && p.y < 1
    if (inPicture && (p.visibility ?? 0) >= MIN_VISIBILITY) joints[name] = { x: (1 - p.x) * aspect, y: 1 - p.y }
  }
  const { shoulderL, shoulderR, hipL, hipR, kneeL, kneeR } = joints
  if (!shoulderL || !shoulderR || !hipL || !hipR || !kneeL || !kneeR) return null
  const torso = Math.hypot((shoulderL.x + shoulderR.x - hipL.x - hipR.x) / 2, (shoulderL.y + shoulderR.y - hipL.y - hipR.y) / 2)
  if (torso < 0.05) return null
  return { t, joints, torso, headroom: landmarks[NOSE].y > 0.17 }
}

// ---- Running on the spot ----

/** How much higher one leg must be than the other, knee and foot added up, in torsos. */
const LIFT = 0.13
const MIN_STEP_GAP = 0.12
const BASELINE_SECONDS = 1.2

/** Counts steps. Only left and right in turn count, so hopping or waving does nothing. */
export class StepCounter {
  private baseline: number | null = null
  private foot = 0
  private last = 0
  private stepAt = -Infinity

  reset(): void {
    this.baseline = null
    this.foot = 0
  }

  /** Returns 1 on the frame a step is made, otherwise 0. */
  update({ joints, torso, t }: Body): number {
    const knees = joints.kneeL!.y - joints.kneeR!.y
    const feet = joints.footL && joints.footR ? joints.footL.y - joints.footR.y : knees
    const lift = (knees + feet) / torso
    // A tilted camera makes one leg look higher all the time, so measure from the average.
    this.baseline ??= lift
    this.baseline += (lift - this.baseline) * Math.min(1, Math.max(0, t - this.last) / BASELINE_SECONDS)
    this.last = t
    const side = lift - this.baseline
    const foot = side > LIFT ? 1 : side < -LIFT ? -1 : 0
    if (!foot || foot === this.foot || t - this.stepAt < MIN_STEP_GAP) return 0
    this.foot = foot
    this.stepAt = t
    return 1
  }
}

// ---- Standing still ----

const SMOOTH_SECONDS = 0.09
/** Slow swaying and breathing are forgiven, because the reference slowly follows. */
const FOLLOW_SECONDS = 2.5

/** How far the body has moved since reset, in torsos. */
export class MotionMeter {
  private marks = new Map<Joint, { now: Point; from: Point }>()
  private last = 0

  reset(): void {
    this.marks.clear()
  }

  update({ joints, torso, t }: Body): number {
    const dt = Math.max(0, t - this.last)
    this.last = t
    const moved: number[] = []
    for (const name of JOINTS) {
      const p = joints[name]
      if (!p) {
        this.marks.delete(name)
        continue
      }
      const mark = this.marks.get(name)
      if (!mark) {
        this.marks.set(name, { now: { ...p }, from: { ...p } })
        continue
      }
      const pull = (a: Point, b: Point, seconds: number) => {
        const k = 1 - Math.exp(-dt / seconds)
        a.x += (b.x - a.x) * k
        a.y += (b.y - a.y) * k
      }
      pull(mark.now, p, SMOOTH_SECONDS)
      pull(mark.from, mark.now, FOLLOW_SECONDS)
      moved.push(Math.hypot(mark.now.x - mark.from.x, mark.now.y - mark.from.y) / torso)
    }
    // Two joints have to agree, so one badly tracked hand can't get anybody caught.
    return moved.sort((a, b) => b - a)[1] ?? 0
  }
}

// ---- Copying a shape ----

/** Legs are harder to place and to see than arms. */
const LEG_EXTRA = 8

/** The limbs that are in the right place, within `tolerance` degrees. */
export function matchLimbs({ joints }: Body, pose: Pose, tolerance: number): Set<LimbId> {
  const good = new Set<LimbId>()
  for (const { id, from, to, limb, part, side } of LIMBS) {
    const a = joints[from]
    const b = joints[to]
    const leg = limb === 'legL' || limb === 'legR'
    if (!a || !b) {
      // Feet may be out of the picture. The knees still tell the poses apart.
      if (leg) good.add(id)
      continue
    }
    const angle = (Math.atan2(side * (b.x - a.x), a.y - b.y) * 180) / Math.PI
    const off = Math.abs(((angle - pose[limb][part] + 540) % 360) - 180)
    if (off <= tolerance + (leg ? LEG_EXTRA : 0)) good.add(id)
  }
  return good
}
