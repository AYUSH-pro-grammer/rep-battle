import { MOVES, type MoveId } from './moves'

/** A point of the figure: x from the middle, y up from the floor, in body heights. z is towards you. */
type P = [x: number, y: number, z?: number]

interface Pose {
  head: P
  shoulderL: P
  shoulderR: P
  hipL: P
  hipR: P
  kneeL: P
  kneeR: P
  footL: P
  footR: P
  elbowL: P
  gloveL: P
  elbowR: P
  gloveR: P
}

const GUARD: Pose = {
  head: [0, 0.875], shoulderL: [-0.13, 0.76], shoulderR: [0.13, 0.76],
  hipL: [-0.08, 0.46], hipR: [0.08, 0.46], kneeL: [-0.1, 0.24], kneeR: [0.1, 0.24],
  footL: [-0.12, 0], footR: [0.12, 0],
  elbowL: [-0.17, 0.6], gloveL: [-0.075, 0.79], elbowR: [0.17, 0.6], gloveR: [0.075, 0.79],
}

type Side = 'L' | 'R'

/** One arm moved to new places. `x` values are written for the left arm and mirrored for the right. */
function arm(base: Pose, side: Side, elbow: P, glove: P, twist = 0): Pose {
  const m = side === 'L' ? 1 : -1
  const pose = { ...base }
  pose[`elbow${side}` as const] = [elbow[0] * m, elbow[1], elbow[2]]
  pose[`glove${side}` as const] = [glove[0] * m, glove[1], glove[2]]
  // The shoulder of the punching arm turns in a little.
  const s = pose[`shoulder${side}` as const]
  pose[`shoulder${side}` as const] = [s[0] + twist * m, s[1]]
  return pose
}

/** The windup and the hit of each move. */
function keyPoses(move: MoveId): [Pose, Pose] {
  const { kind, hand } = MOVES[move]
  const side: Side = hand === 'right' ? 'R' : 'L'
  switch (kind) {
    case 'straight':
      return [GUARD, arm(GUARD, side, [-0.1, 0.72, 0.4], [-0.02, 0.79, 1], 0.03)]
    case 'hook':
      return [
        arm(GUARD, side, [-0.25, 0.72], [-0.25, 0.8, 0.1]),
        arm(GUARD, side, [-0.17, 0.75, 0.3], [0.07, 0.8, 0.5], 0.03),
      ]
    case 'uppercut':
      return [
        arm(GUARD, side, [-0.19, 0.52], [-0.09, 0.53, 0.2]),
        arm(GUARD, side, [-0.11, 0.66, 0.3], [-0.03, 0.95, 0.4], 0.02),
      ]
    case 'duck': {
      const down = (p: P): P => [p[0], p[1] - 0.17, p[2]]
      const low: Pose = {
        ...GUARD,
        head: down(GUARD.head), shoulderL: down(GUARD.shoulderL), shoulderR: down(GUARD.shoulderR),
        hipL: [-0.09, 0.32], hipR: [0.09, 0.32], kneeL: [-0.17, 0.2], kneeR: [0.17, 0.2],
        elbowL: down(GUARD.elbowL), gloveL: down(GUARD.gloveL), elbowR: down(GUARD.elbowR), gloveR: down(GUARD.gloveR),
      }
      return [GUARD, low]
    }
  }
}

function blend(a: Pose, b: Pose, u: number): Pose {
  const out = {} as Pose
  for (const key of Object.keys(a) as (keyof Pose)[]) {
    const [ax, ay, az = 0] = a[key]
    const [bx, by, bz = 0] = b[key]
    out[key] = [ax + (bx - ax) * u, ay + (by - ay) * u, az + (bz - az) * u]
  }
  return out
}

const ease = (u: number) => {
  const v = Math.max(0, Math.min(1, u))
  return v * v * (3 - 2 * v)
}

/** Seconds for one go of the demonstration. */
export const DEMO_LOOP = 1.7

/** The pose `t` seconds into the demonstration, which repeats. */
function poseAt(move: MoveId | null, t: number): { pose: Pose; strike: number } {
  if (!move) return { pose: GUARD, strike: 0 }
  const [windup, hit] = keyPoses(move)
  const u = (t % DEMO_LOOP) / DEMO_LOOP
  if (u < 0.25) return { pose: GUARD, strike: 0 }
  if (u < 0.42) return { pose: blend(GUARD, windup, ease((u - 0.25) / 0.17)), strike: 0 }
  if (u < 0.54) return { pose: blend(windup, hit, ease((u - 0.42) / 0.12)), strike: ease((u - 0.42) / 0.12) }
  if (u < 0.68) return { pose: hit, strike: 1 }
  if (u < 0.86) return { pose: blend(hit, GUARD, ease((u - 0.68) / 0.18)), strike: 1 - ease((u - 0.68) / 0.18) }
  return { pose: GUARD, strike: 0 }
}

export interface FigureColors {
  left: string
  right: string
  body: string
  outline: string
}

/**
 * A boxer facing you, like a mirror: its red left glove is on your left, so
 * you copy it with the same hand. `x, y` is between its feet; `size` its height.
 */
export function drawFigure(
  ctx: CanvasRenderingContext2D, x: number, y: number, size: number,
  move: MoveId | null, t: number, colors: FigureColors,
): void {
  const { pose, strike } = poseAt(move, t)
  // A small bounce on the feet, like a boxer waiting.
  const bob = Math.sin(t * Math.PI * 2 * 1.2) * 0.006 * size
  const at = ([px, py]: P, lift = true) => ({ x: x + px * size, y: y - py * size + (lift ? bob : 0) })
  ctx.save()
  ctx.lineCap = ctx.lineJoin = 'round'

  // The path of the punching glove, so the direction is clear even when it is still.
  if (move && MOVES[move].hand) {
    const side: Side = MOVES[move].hand === 'left' ? 'L' : 'R'
    const [windup, hit] = keyPoses(move)
    const from = at(windup[`glove${side}` as const])
    const to = at(hit[`glove${side}` as const])
    const color = side === 'L' ? colors.left : colors.right
    drawArrow(ctx, from, to, MOVES[move].kind, size, color)
  }

  const stroke = (a: P, b: P, width: number, color: string, lift = true) => {
    const p = at(a, lift)
    const q = at(b, lift)
    ctx.strokeStyle = color
    ctx.lineWidth = width * size
    ctx.beginPath()
    ctx.moveTo(p.x, p.y)
    ctx.lineTo(q.x, q.y)
    ctx.stroke()
  }
  const limb = (points: P[], width: number, color: string, lift = true) => {
    for (let i = 1; i < points.length; i++) stroke(points[i - 1], points[i], width, color, lift)
  }
  const both = (fn: (color: string, width: number) => void) => {
    fn(colors.outline, 1)
    fn(colors.body, 0.62)
  }

  // Legs, body, head.
  both((color, k) => {
    limb([pose.hipL, pose.kneeL, pose.footL], 0.075 * k, color, false)
    limb([pose.hipR, pose.kneeR, pose.footR], 0.075 * k, color, false)
  })
  const hip = at([(pose.hipL[0] + pose.hipR[0]) / 2, (pose.hipL[1] + pose.hipR[1]) / 2])
  const sL = at(pose.shoulderL)
  const sR = at(pose.shoulderR)
  const hL = at(pose.hipL)
  const hR = at(pose.hipR)
  ctx.fillStyle = colors.body
  ctx.strokeStyle = colors.outline
  ctx.lineWidth = 0.022 * size
  ctx.beginPath()
  ctx.moveTo(sL.x - 0.02 * size, sL.y)
  ctx.lineTo(sR.x + 0.02 * size, sR.y)
  ctx.lineTo(hR.x + 0.02 * size, hR.y)
  ctx.lineTo(hL.x - 0.02 * size, hL.y)
  ctx.closePath()
  ctx.fill()
  ctx.stroke()
  // Shorts.
  ctx.fillStyle = colors.outline
  ctx.fillRect(hL.x - 0.03 * size, hip.y - 0.04 * size, hR.x - hL.x + 0.06 * size, 0.1 * size)
  const head = at(pose.head)
  ctx.fillStyle = colors.body
  ctx.beginPath()
  ctx.arc(head.x, head.y, 0.075 * size, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()

  // Arms, the nearer glove last so it covers the other.
  const arms = [
    { s: pose.shoulderL, e: pose.elbowL, g: pose.gloveL, color: colors.left },
    { s: pose.shoulderR, e: pose.elbowR, g: pose.gloveR, color: colors.right },
  ].sort((a, b) => (a.g[2] ?? 0) - (b.g[2] ?? 0))
  for (const { s, e, g, color } of arms) {
    both((c, k) => limb([s, e, g], 0.06 * k, c))
    const glove = at(g)
    const r = 0.058 * size * (1 + (g[2] ?? 0) * 0.55)
    ctx.fillStyle = color
    ctx.strokeStyle = colors.outline
    ctx.lineWidth = 0.018 * size
    ctx.beginPath()
    ctx.arc(glove.x, glove.y, r, 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()
    ctx.fillStyle = 'rgba(255,255,255,0.35)'
    ctx.beginPath()
    ctx.arc(glove.x - r * 0.3, glove.y - r * 0.3, r * 0.35, 0, Math.PI * 2)
    ctx.fill()
  }

  // A burst where the punch lands.
  if (move && strike > 0.8 && MOVES[move].hand) {
    const side: Side = MOVES[move].hand === 'left' ? 'L' : 'R'
    const g = at(pose[`glove${side}` as const])
    ctx.strokeStyle = '#ffd129'
    ctx.lineWidth = 0.012 * size
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2
      ctx.beginPath()
      ctx.moveTo(g.x + Math.cos(a) * 0.1 * size, g.y + Math.sin(a) * 0.1 * size)
      ctx.lineTo(g.x + Math.cos(a) * 0.14 * size, g.y + Math.sin(a) * 0.14 * size)
      ctx.stroke()
    }
  }
  ctx.restore()
}

/** A wide translucent arrow along the way the glove travels. */
function drawArrow(
  ctx: CanvasRenderingContext2D, from: { x: number; y: number }, to: { x: number; y: number },
  kind: string, size: number, color: string,
): void {
  ctx.save()
  ctx.globalAlpha = 0.4
  ctx.strokeStyle = color
  ctx.fillStyle = color
  ctx.lineWidth = 0.03 * size
  if (kind === 'straight') {
    // Coming at you: rings around the glove.
    for (const r of [0.1, 0.15, 0.2]) {
      ctx.globalAlpha = 0.5 - r
      ctx.beginPath()
      ctx.arc(to.x, to.y, r * size, 0, Math.PI * 2)
      ctx.stroke()
    }
    ctx.restore()
    return
  }
  // Bend the arrow: hooks round the front, uppercuts up from below.
  const bend = kind === 'hook' ? { x: (from.x + to.x) / 2, y: Math.min(from.y, to.y) - 0.1 * size } : { x: from.x - (to.x - from.x) * 0.6, y: (from.y + to.y) / 2 }
  ctx.beginPath()
  ctx.moveTo(from.x, from.y)
  ctx.quadraticCurveTo(bend.x, bend.y, to.x, to.y)
  ctx.stroke()
  const angle = Math.atan2(to.y - bend.y, to.x - bend.x)
  const head = 0.06 * size
  ctx.beginPath()
  ctx.moveTo(to.x + Math.cos(angle) * head, to.y + Math.sin(angle) * head)
  ctx.lineTo(to.x + Math.cos(angle + 2.4) * head, to.y + Math.sin(angle + 2.4) * head)
  ctx.lineTo(to.x + Math.cos(angle - 2.4) * head, to.y + Math.sin(angle - 2.4) * head)
  ctx.closePath()
  ctx.fill()
  ctx.restore()
}
