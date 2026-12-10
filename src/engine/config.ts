import type { Exercise } from './types'

/**
 * Every tunable number for counting lives here. These are demo defaults for a
 * side-on camera, not universal form rules.
 */
export interface ExerciseConfig {
  /** Main joint angle (degrees) at or above this is the top. */
  topAngle: number
  /** Below this the body has left the top. Lower than topAngle to stop flicker. */
  leaveTopAngle: number
  /** At or below this is the bottom. */
  bottomAngle: number
  /** A failed attempt is only reported if it got at least this deep. */
  attemptAngle: number
}

/** Push-ups filmed face-on. Looser, because elbows bend partly away from the camera. */
export const FRONT_PUSHUP: ExerciseConfig = {
  topAngle: 150,
  leaveTopAngle: 140,
  bottomAngle: 105,
  attemptAngle: 138,
}

export const EXERCISES: Record<Exercise, ExerciseConfig> = {
  pushup: { topAngle: 155, leaveTopAngle: 145, bottomAngle: 95, attemptAngle: 135 },
  squat: { topAngle: 155, leaveTopAngle: 145, bottomAngle: 105, attemptAngle: 135 },
}

export const TRACKING = {
  /** A key joint below this visibility counts as missing. */
  minVisibility: 0.5,
  /** How far outside the image (fraction) a joint may sit and still count. */
  frameMargin: 0.06,
  /** Missing joints or a broken position are ignored for this long. */
  graceMs: 350,
  /** A longer silence between frames is treated as lost tracking. */
  maxGapMs: 700,
  /** A position must hold this long, over at least two frames. */
  holdMs: 80,
  /** Time constant for angle smoothing. */
  smoothingMs: 50,
  /** Faster than this from leaving the top to returning is a tracking glitch. */
  minRepMs: 350,
  /** A failed attempt is only reported if the body dropped by this fraction. */
  attemptDrop: 0.06,
}

export const PUSHUP_POSTURE = {
  /** Shoulder width over arm length above this means the camera is face-on. */
  frontShoulderRatio: 0.35,
  /** Side-on: largest tilt of the body line from horizontal, in degrees. */
  maxBodyTilt: 35,
  /** Largest tilt of the straight arm from vertical at the start, in degrees. */
  maxArmTilt: 45,
  /** Shoulders must drop by this fraction of arm length at the bottom. */
  minShoulderDrop: 0.15,
  /** Hands must stay within this fraction of arm length of where they started. */
  maxHandShift: 0.3,
  /** Knees this far below the hands (fraction of arm length) means standing. */
  standingKneeDrop: 0.25,
  /** Face-on: slack when comparing arm height with the start position. */
  armHeightSlack: 1.06,
  /** Hip distance from the shoulder–ankle line, as a fraction of its length. */
  hipLineTolerance: 0.1,
}

export const SQUAT_POSTURE = {
  /** Largest tilt of the hip–ankle line from vertical when standing. */
  maxLegTilt: 30,
  /** Hips must drop by this fraction of standing hip height at the bottom. */
  minHipDrop: 0.15,
}
