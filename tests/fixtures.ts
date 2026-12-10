import { LANDMARK_INDEX, type Joints } from '../src/engine/geometry'
import type { RepEngine } from '../src/engine/repEngine'
import type { EngineOutput, Exercise, Landmark, RepEvent, Side } from '../src/engine/types'

export const ASPECT = 4 / 3
const rad = (d: number) => (d * Math.PI) / 180

/** Elbow position for a given interior elbow angle, with equal arm segments. */
function middleJoint(a: { x: number; y: number }, angle: number, segment: number, dir: number) {
  const half = rad(angle / 2)
  return { x: a.x + dir * segment * Math.cos(half), y: a.y + segment * Math.sin(half) }
}

/** Side-on push-up with hands and feet on the floor and the given elbow angle. */
export function pushupJoints(angle: number, hipShift = 0): Joints {
  const floor = 0.8
  const segment = 0.15
  const wrist = { x: 0.4, y: floor }
  const shoulder = { x: 0.4, y: floor - 2 * segment * Math.sin(rad(angle / 2)) }
  const ankle = { x: 1.15, y: floor - 0.03 }
  const along = (f: number) => ({
    x: shoulder.x + (ankle.x - shoulder.x) * f,
    y: shoulder.y + (ankle.y - shoulder.y) * f,
  })
  const hip = along(0.45)
  return {
    shoulder,
    elbow: middleJoint(shoulder, angle, segment, 1),
    wrist,
    hip: { x: hip.x, y: hip.y + hipShift },
    knee: along(0.72),
    ankle,
  }
}

/** Side-on squat with feet on the floor and the given knee angle. */
export function squatJoints(angle: number): Joints {
  const segment = 0.2
  const ankle = { x: 0.65, y: 0.92 }
  const hip = { x: 0.65, y: ankle.y - 2 * segment * Math.sin(rad(angle / 2)) }
  const shoulder = { x: 0.67, y: hip.y - 0.25 }
  return {
    shoulder,
    elbow: { x: 0.75, y: shoulder.y + 0.05 },
    wrist: { x: 0.85, y: shoulder.y + 0.05 },
    hip,
    knee: middleJoint(hip, angle, segment, 1),
    ankle,
  }
}

/** Upright person bending their arms: elbow moves, body stays vertical. */
export function standingArmBend(angle: number): Joints {
  const body = squatJoints(178)
  const elbow = { x: body.shoulder.x, y: body.shoulder.y + 0.13 }
  const a = rad(180 - angle)
  return {
    ...body,
    elbow,
    wrist: { x: elbow.x + 0.13 * Math.sin(a), y: elbow.y + 0.13 * Math.cos(a) },
  }
}

export function toLandmarks(joints: Joints, side: Side = 'left', visibility = 0.95): Landmark[] {
  const out: Landmark[] = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0.1 }))
  // Side-on, the far side sits right behind the near one and is seen less clearly.
  const far = side === 'left' ? 'right' : 'left'
  for (const name of Object.keys(joints) as (keyof Joints)[]) {
    const p = joints[name]
    out[LANDMARK_INDEX[side][name]] = { x: p.x / ASPECT, y: p.y, visibility }
    out[LANDMARK_INDEX[far][name]] = { x: (p.x + 0.01) / ASPECT, y: p.y, visibility: visibility * 0.4 }
  }
  return out
}

/**
 * Face-on push-up: both arms visible, legs hidden behind the body. flare 1 bends
 * the elbows straight out sideways, 0 bends them directly away from the camera.
 */
export function frontPushup(angle: number, flare: number): Landmark[] {
  const out: Landmark[] = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0.1 }))
  const segment = 0.17
  const floor = 0.85
  for (const [side, dir] of [['left', 1], ['right', -1]] as const) {
    const index = LANDMARK_INDEX[side]
    const x = ASPECT / 2 + dir * 0.11
    const shoulder = { x, y: floor - 2 * segment * Math.sin(rad(angle / 2)) }
    const bend = segment * Math.cos(rad(angle / 2)) * flare
    const elbow = { x: x + dir * bend, y: (shoulder.y + floor) / 2 }
    const put = (i: number, p: { x: number; y: number }) => {
      out[i] = { x: p.x / ASPECT, y: p.y, visibility: 0.95 }
    }
    put(index.shoulder, shoulder)
    put(index.elbow, elbow)
    put(index.wrist, { x, y: floor })
  }
  return out
}

/** Feeds an engine frames at a fixed rate and keeps everything it emits. */
export class Player {
  t = 1000
  events: RepEvent[] = []
  last: EngineOutput
  private engine: RepEngine
  private pose: (angle: number) => Joints
  private stepMs: number

  constructor(engine: RepEngine, exercise: Exercise, stepMs = 33) {
    this.engine = engine
    this.pose = exercise === 'pushup' ? pushupJoints : squatJoints
    this.stepMs = stepMs
    this.last = engine.snapshot()
  }

  send(landmarks: Landmark[] | null): EngineOutput {
    this.t += this.stepMs
    this.last = this.engine.update({ t: this.t, landmarks, aspect: ASPECT })
    this.events.push(...this.last.events)
    return this.last
  }

  hold(angle: number, ms = 400): this {
    for (let e = 0; e < ms; e += this.stepMs) this.send(toLandmarks(this.pose(angle)))
    return this
  }

  move(from: number, to: number, ms = 500): this {
    for (let e = this.stepMs; e <= ms; e += this.stepMs) {
      this.send(toLandmarks(this.pose(from + ((to - from) * e) / ms)))
    }
    return this
  }

  rep(bottom: number, top = 172): this {
    return this.move(top, bottom).hold(bottom, 200).move(bottom, top).hold(top, 250)
  }

  gone(ms: number): this {
    for (let e = 0; e < ms; e += this.stepMs) this.send(null)
    return this
  }
}
