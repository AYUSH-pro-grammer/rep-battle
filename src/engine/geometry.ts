import type { Landmark, Side } from './types'

export interface Point {
  x: number
  y: number
}

export interface Joints {
  shoulder: Point
  elbow: Point
  wrist: Point
  hip: Point
  knee: Point
  ankle: Point
}

export type JointName = keyof Joints

/** MediaPipe pose landmark indices. */
export const LANDMARK_INDEX: Record<Side, Record<JointName, number>> = {
  left: { shoulder: 11, elbow: 13, wrist: 15, hip: 23, knee: 25, ankle: 27 },
  right: { shoulder: 12, elbow: 14, wrist: 16, hip: 24, knee: 26, ankle: 28 },
}

/** Scales x by the aspect ratio so that distances and angles are true. */
export function readJoints(landmarks: Landmark[], side: Side, aspect: number): Joints {
  const at = (name: JointName): Point => {
    const p = landmarks[LANDMARK_INDEX[side][name]]
    return { x: p.x * aspect, y: p.y }
  }
  return {
    shoulder: at('shoulder'),
    elbow: at('elbow'),
    wrist: at('wrist'),
    hip: at('hip'),
    knee: at('knee'),
    ankle: at('ankle'),
  }
}

const DEG = 180 / Math.PI

/** Interior angle at b, 0..180 degrees. */
export function angleAt(a: Point, b: Point, c: Point): number {
  const abx = a.x - b.x
  const aby = a.y - b.y
  const cbx = c.x - b.x
  const cby = c.y - b.y
  return Math.abs(Math.atan2(abx * cby - aby * cbx, abx * cbx + aby * cby)) * DEG
}

export function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y)
}

/** Tilt of a line from horizontal, 0..90 degrees. */
export function tiltFromHorizontal(a: Point, b: Point): number {
  return Math.atan2(Math.abs(b.y - a.y), Math.abs(b.x - a.x)) * DEG
}

/** How far the hip sits below (+) or above (-) the shoulder–ankle line, over its length. */
export function hipOffset(j: Joints): number {
  const dx = j.ankle.x - j.shoulder.x
  const dy = j.ankle.y - j.shoulder.y
  const length = Math.hypot(dx, dy)
  if (length === 0 || dx === 0) return 0
  const lineY = j.shoulder.y + ((j.hip.x - j.shoulder.x) / dx) * dy
  return (j.hip.y - lineY) / length
}
