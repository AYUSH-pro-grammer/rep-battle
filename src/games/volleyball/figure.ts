/** The opponent, drawn as a solid figure facing the player. */
type Joint = [number, number]

interface Pose {
  head: Joint
  neck: Joint
  hip: Joint
  elbowL: Joint
  handL: Joint
  elbowR: Joint
  handR: Joint
  kneeL: Joint
  footL: Joint
  kneeR: Joint
  footR: Joint
}

// Joints are in body heights: x from the centre, y up from the floor.
const READY: Pose = {
  head: [0, 0.88], neck: [0, 0.76], hip: [0, 0.46],
  elbowL: [-0.17, 0.6], handL: [-0.08, 0.55], elbowR: [0.17, 0.6], handR: [0.08, 0.55],
  kneeL: [-0.1, 0.24], footL: [-0.11, 0], kneeR: [0.1, 0.24], footR: [0.11, 0],
}
const TOSS: Pose = {
  head: [0, 0.89], neck: [0, 0.77], hip: [0.01, 0.46],
  elbowL: [-0.14, 0.9], handL: [-0.1, 1.08], elbowR: [0.2, 0.72], handR: [0.26, 0.86],
  kneeL: [-0.11, 0.24], footL: [-0.14, 0], kneeR: [0.1, 0.24], footR: [0.13, 0],
}
const LOAD: Pose = {
  head: [-0.01, 0.84], neck: [0, 0.72], hip: [0.03, 0.42],
  elbowL: [-0.16, 0.84], handL: [-0.14, 1.02], elbowR: [0.24, 0.78], handR: [0.19, 0.95],
  kneeL: [-0.14, 0.24], footL: [-0.12, 0], kneeR: [0.15, 0.24], footR: [0.15, 0],
}
const HIT: Pose = {
  head: [-0.03, 0.9], neck: [-0.01, 0.78], hip: [0.01, 0.47],
  elbowL: [-0.18, 0.62], handL: [-0.1, 0.5], elbowR: [0.1, 0.97], handR: [0.05, 1.16],
  kneeL: [-0.1, 0.25], footL: [-0.13, 0.02], kneeR: [0.12, 0.26], footR: [0.2, 0.08],
}

function blend(a: Pose, b: Pose, u: number): Pose {
  const out = {} as Pose
  for (const key of Object.keys(a) as (keyof Pose)[]) {
    out[key] = [a[key][0] + (b[key][0] - a[key][0]) * u, a[key][1] + (b[key][1] - a[key][1]) * u]
  }
  return out
}

const ease = (u: number) => u * u * (3 - 2 * u)

/** `swing` runs 0 (waiting) to 1 (the hit) and on to 2 (back on the floor). */
function poseAt(swing: number): Pose {
  if (swing <= 0) return READY
  if (swing < 0.3) return blend(READY, TOSS, ease(swing / 0.3))
  if (swing < 0.8) return blend(TOSS, LOAD, ease((swing - 0.3) / 0.5))
  if (swing < 1) return blend(LOAD, HIT, ease((swing - 0.8) / 0.2))
  return blend(HIT, READY, ease(Math.min(1, swing - 1)))
}

export interface FigureOptions {
  x: number
  /** Screen position of the floor under the figure. */
  floor: number
  height: number
  swing: number
  /** Jump height at the hit, in body heights. */
  jump: number
  color: string
  number: number
  font: string
}

export function drawFigure(ctx: CanvasRenderingContext2D, o: FigureOptions): void {
  const pose = poseAt(o.swing)
  const air = o.swing > 0.65 && o.swing < 1.5 ? Math.sin(((o.swing - 0.65) / 0.85) * Math.PI) : 0
  const lift = o.jump * Math.min(1, air / Math.sin((0.35 / 0.85) * Math.PI))
  const at = ([x, y]: Joint): [number, number] => [o.x + x * o.height, o.floor - (y + lift) * o.height]
  const limb = (width: number, color: string, ...joints: Joint[]) => {
    ctx.strokeStyle = color
    ctx.lineWidth = width * o.height
    ctx.beginPath()
    joints.forEach((j, i) => (i ? ctx.lineTo(...at(j)) : ctx.moveTo(...at(j))))
    ctx.stroke()
  }
  const skin = '#f0c9a4'
  const dark = '#1a2036'
  ctx.save()
  ctx.lineCap = ctx.lineJoin = 'round'

  ctx.fillStyle = 'rgba(10, 20, 40, 0.28)'
  ctx.beginPath()
  ctx.ellipse(o.x, o.floor, o.height * 0.2, o.height * 0.035, 0, 0, Math.PI * 2)
  ctx.fill()

  const hipL: Joint = [pose.hip[0] - 0.05, pose.hip[1]]
  const hipR: Joint = [pose.hip[0] + 0.05, pose.hip[1]]
  const shoulderL: Joint = [pose.neck[0] - 0.095, pose.neck[1] - 0.02]
  const shoulderR: Joint = [pose.neck[0] + 0.095, pose.neck[1] - 0.02]
  for (const [hip, knee, foot] of [[hipL, pose.kneeL, pose.footL], [hipR, pose.kneeR, pose.footR]]) {
    limb(0.07, skin, hip, knee, foot)
    limb(0.085, '#ffffff', [knee[0], knee[1] + 0.015], [knee[0], knee[1] - 0.015])
    limb(0.06, '#ffffff', [foot[0], foot[1] + 0.03], [foot[0] + Math.sign(foot[0]) * 0.02, foot[1] + 0.025])
    limb(0.1, dark, hip, [hip[0] + (knee[0] - hip[0]) * 0.45, hip[1] + (knee[1] - hip[1]) * 0.45])
  }
  limb(0.055, skin, shoulderL, pose.elbowL, pose.handL)
  limb(0.055, skin, shoulderR, pose.elbowR, pose.handR)
  limb(0.06, skin, pose.neck, pose.head)

  ctx.fillStyle = ctx.strokeStyle = o.color
  ctx.lineWidth = 0.07 * o.height
  ctx.beginPath()
  ctx.moveTo(...at(shoulderL))
  ctx.lineTo(...at(shoulderR))
  ctx.lineTo(...at([hipR[0] + 0.01, hipR[1] + 0.03]))
  ctx.lineTo(...at([hipL[0] - 0.01, hipL[1] + 0.03]))
  ctx.closePath()
  ctx.fill()
  ctx.stroke()
  for (const [shoulder, elbow] of [[shoulderL, pose.elbowL], [shoulderR, pose.elbowR]]) {
    limb(0.075, o.color, shoulder, [
      shoulder[0] + (elbow[0] - shoulder[0]) * 0.4,
      shoulder[1] + (elbow[1] - shoulder[1]) * 0.4,
    ])
  }

  const [hx, hy] = at(pose.head)
  ctx.fillStyle = skin
  ctx.beginPath()
  ctx.arc(hx, hy, 0.072 * o.height, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = dark
  ctx.beginPath()
  ctx.arc(hx, hy - 0.008 * o.height, 0.08 * o.height, Math.PI * 1.02, Math.PI * 1.98)
  ctx.fill()

  const [nx, ny] = at([(pose.neck[0] + pose.hip[0]) / 2, (pose.neck[1] + pose.hip[1]) / 2 + 0.01])
  ctx.fillStyle = '#ffffff'
  ctx.font = `800 ${0.15 * o.height}px ${o.font}`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(String(o.number), nx, ny)
  ctx.restore()
}
