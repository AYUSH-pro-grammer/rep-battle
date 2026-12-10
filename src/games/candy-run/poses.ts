/**
 * Angles of the upper and lower half of a limb, in degrees. 0 hangs straight
 * down, 90 points out to the side, 180 straight up. Negative or above 180 points
 * back in towards the middle of the body.
 */
type Limb = [upper: number, lower: number]

/** Seen as in a mirror: L is on the left of the screen and is the player's left. */
export interface Pose {
  name: string
  armL: Limb
  armR: Limb
  legL: Limb
  legR: Limb
}

const STAND: Limb = [4, 4]
/** Foot resting against the other knee. */
const TUCKED: Limb = [52, -50]

export const POSES = {
  star: { name: 'Star', armL: [135, 135], armR: [135, 135], legL: [26, 26], legR: [26, 26] },
  scarecrow: { name: 'Scarecrow', armL: [90, 90], armR: [90, 90], legL: STAND, legR: STAND },
  reach: { name: 'Reach up', armL: [178, 180], armR: [178, 180], legL: STAND, legR: STAND },
  cactus: { name: 'Cactus', armL: [90, 180], armR: [90, 180], legL: STAND, legR: STAND },
  crown: { name: 'Crown', armL: [128, 228], armR: [128, 228], legL: STAND, legR: STAND },
  disco: { name: 'Disco', armL: [140, 140], armR: [48, 48], legL: [20, 20], legR: [20, 20] },
  teapot: { name: 'Teapot', armL: [50, -48], armR: [135, 135], legL: STAND, legR: STAND },
  joy: { name: 'Jump for joy', armL: [140, 140], armR: [140, 140], legL: TUCKED, legR: STAND },
  flamingo: { name: 'Flamingo', armL: [90, 90], armR: [90, 90], legL: TUCKED, legR: STAND },
  tree: { name: 'Tree', armL: [128, 228], armR: [128, 228], legL: TUCKED, legR: STAND },
} satisfies Record<string, Pose>

export type PoseId = keyof typeof POSES

/** The same pose with left and right swapped. */
export const flip = (pose: Pose): Pose => ({
  name: pose.name, armL: pose.armR, armR: pose.armL, legL: pose.legR, legR: pose.legL,
})

export interface Point {
  x: number
  y: number
}

export const JOINTS = [
  'shoulderL', 'shoulderR', 'elbowL', 'elbowR', 'handL', 'handR',
  'hipL', 'hipR', 'kneeL', 'kneeR', 'footL', 'footR',
] as const
export type Joint = (typeof JOINTS)[number]

export const LIMBS = [
  { id: 'upperArmL', from: 'shoulderL', to: 'elbowL', limb: 'armL', part: 0, side: -1 },
  { id: 'forearmL', from: 'elbowL', to: 'handL', limb: 'armL', part: 1, side: -1 },
  { id: 'upperArmR', from: 'shoulderR', to: 'elbowR', limb: 'armR', part: 0, side: 1 },
  { id: 'forearmR', from: 'elbowR', to: 'handR', limb: 'armR', part: 1, side: 1 },
  { id: 'thighL', from: 'hipL', to: 'kneeL', limb: 'legL', part: 0, side: -1 },
  { id: 'shinL', from: 'kneeL', to: 'footL', limb: 'legL', part: 1, side: -1 },
  { id: 'thighR', from: 'hipR', to: 'kneeR', limb: 'legR', part: 0, side: 1 },
  { id: 'shinR', from: 'kneeR', to: 'footR', limb: 'legR', part: 1, side: 1 },
] as const satisfies readonly {
  id: string; from: Joint; to: Joint; limb: keyof Omit<Pose, 'name'>; part: 0 | 1; side: -1 | 1
}[]
export type LimbId = (typeof LIMBS)[number]['id']

const LENGTH = { armL: 0.17, armR: 0.17, legL: 0.23, legR: 0.23 }
const RAD = Math.PI / 180

/** Joints in body heights: x from the middle, y up from the floor. */
export function poseJoints(pose: Pose): Record<Joint, Point> {
  const joints = {
    shoulderL: { x: -0.1, y: 0.3 }, shoulderR: { x: 0.1, y: 0.3 },
    hipL: { x: -0.05, y: 0 }, hipR: { x: 0.05, y: 0 },
  } as Record<Joint, Point>
  for (const { from, to, limb, part, side } of LIMBS) {
    const angle = pose[limb][part] * RAD
    joints[to] = {
      x: joints[from].x + side * Math.sin(angle) * LENGTH[limb],
      y: joints[from].y - Math.cos(angle) * LENGTH[limb],
    }
  }
  // Stand the lower foot on the floor.
  const floor = Math.min(joints.footL.y, joints.footR.y)
  for (const name of JOINTS) joints[name] = { x: joints[name].x, y: joints[name].y - floor }
  return joints
}
