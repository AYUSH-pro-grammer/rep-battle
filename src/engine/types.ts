import type { JointName } from './geometry'

export type Exercise = 'pushup' | 'squat'
export type Side = 'left' | 'right'

/** Normalized image landmark: x and y in 0..1, y pointing down. */
export interface Landmark {
  x: number
  y: number
  visibility?: number
}

export interface PoseFrame {
  /** Milliseconds, increasing. Frames that don't advance are ignored. */
  t: number
  /** The 33 MediaPipe pose landmarks, or null when nobody was detected. */
  landmarks: Landmark[] | null
  /** Image width / height, used to undo normalization before measuring angles. */
  aspect: number
}

/**
 * setup  – waiting for a confirmed start position
 * top    – start position confirmed
 * down   – left the top, bottom not reached yet
 * up     – bottom confirmed, returning to the top
 */
export type Phase = 'setup' | 'top' | 'down' | 'up'

/**
 * searching – key joints not seen yet
 * tracked   – key joints visible
 * lost      – key joints were visible, then disappeared
 */
export type Tracking = 'searching' | 'tracked' | 'lost'

/** Which way the body faces the camera. Only push-ups use 'front'. */
export type View = 'side' | 'front'

export type HipLine = 'straight' | 'low' | 'high'

export interface RepCompleted {
  type: 'rep-completed'
  exercise: Exercise
  count: number
  t: number
  durationMs: number
  /** Deepest smoothed joint angle in the rep, in degrees. */
  minAngle: number
  /** Side-on push-ups with the legs visible: average hip position. Otherwise null. */
  hipLine: HipLine | null
}

export interface RepRejected {
  type: 'rep-rejected'
  exercise: Exercise
  t: number
  reason: 'shallow' | 'too-fast' | 'tracking-lost' | 'left-position'
  minAngle: number
  /** The bottom angle this attempt had to reach. */
  targetAngle: number
}

export type RepEvent = RepCompleted | RepRejected

export interface EngineOutput {
  exercise: Exercise
  phase: Phase
  tracking: Tracking
  count: number
  side: Side | null
  /** Needed joints that can't be seen clearly right now. */
  missing: JointName[]
  /** Smoothed main joint angle in degrees, or null when not measured. */
  angle: number | null
  /** Events produced by this frame only. */
  events: RepEvent[]
}
