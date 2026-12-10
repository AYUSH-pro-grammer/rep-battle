import { LIMBS, poseJoints, type LimbId, type Point, type Pose } from './poses'

type Ctx = CanvasRenderingContext2D

// ---- Sweets on the walls ----

const SIZE = 256

function sprite(paint: (ctx: Ctx) => void): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = SIZE
  const ctx = canvas.getContext('2d')!
  ctx.translate(SIZE / 2, SIZE / 2)
  ctx.lineCap = ctx.lineJoin = 'round'
  paint(ctx)
  return canvas
}

function disc(ctx: Ctx, x: number, y: number, r: number, color: string): void {
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.arc(x, y, r, 0, Math.PI * 2)
  ctx.fill()
}

const spot = (i: number, spread: number): [number, number] => {
  const angle = i * 2.4
  const r = spread * Math.sqrt((i + 0.5) / 12)
  return [Math.cos(angle) * r, Math.sin(angle) * r]
}

function cookie(ctx: Ctx): void {
  disc(ctx, 5, 9, 108, '#8f5520')
  disc(ctx, 0, 0, 108, '#d8913f')
  disc(ctx, -6, -8, 92, '#e6a654')
  for (let i = 0; i < 12; i++) {
    const [x, y] = spot(i, 88)
    disc(ctx, x + 2, y + 3, 14, '#a8692b')
    disc(ctx, x, y, 12 + (i % 3) * 2, '#4a2413')
    disc(ctx, x - 4, y - 4, 3.5, '#8a4d2e')
  }
}

const donut = (icing: string, edge: string) => (ctx: Ctx): void => {
  const ring = (r: number, width: number, color: string, dy = 0) => {
    ctx.strokeStyle = color
    ctx.lineWidth = width
    ctx.beginPath()
    ctx.arc(0, dy, r, 0, Math.PI * 2)
    ctx.stroke()
  }
  ring(72, 74, '#a5672c', 8)
  ring(72, 72, '#dfa257')
  ring(72, 58, edge, 2)
  ring(72, 54, icing)
  const colors = ['#ffffff', '#ffe14d', '#6fe0ff', '#7d4fe0']
  ctx.lineWidth = 7
  for (let i = 0; i < 22; i++) {
    const a = i * 2.39
    const r = 54 + ((i * 37) % 37)
    const x = Math.cos(a) * r
    const y = Math.sin(a) * r
    ctx.strokeStyle = colors[i % 4]
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(x + Math.cos(i * 1.7) * 11, y + Math.sin(i * 1.7) * 11)
    ctx.stroke()
  }
}

function swirl(ctx: Ctx, y: number, r: number, colors: string[]): void {
  const n = colors.length * 4
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2
    const b = ((i + 1) / n) * Math.PI * 2
    const at = (angle: number, k: number): [number, number] => [Math.cos(angle) * r * k, y + Math.sin(angle) * r * k]
    ctx.fillStyle = colors[i % colors.length]
    ctx.beginPath()
    ctx.moveTo(0, y)
    ctx.quadraticCurveTo(...at(a - 0.9, 0.6), ...at(a, 1))
    ctx.arc(0, y, r, a, b)
    ctx.quadraticCurveTo(...at(b - 0.9, 0.6), 0, y)
    ctx.fill()
  }
}

function lollipop(ctx: Ctx): void {
  ctx.lineWidth = 15
  ctx.strokeStyle = '#fff6ea'
  ctx.beginPath()
  ctx.moveTo(0, 0)
  ctx.lineTo(0, 118)
  ctx.stroke()
  disc(ctx, 4, -36, 82, '#a83a6e')
  swirl(ctx, -42, 82, ['#ff5fa8', '#ffffff', '#57c8ff', '#ffe14d'])
}

function mint(ctx: Ctx): void {
  for (const side of [-1, 1]) {
    ctx.fillStyle = '#ffd0e2'
    ctx.beginPath()
    ctx.moveTo(side * 52, 0)
    ctx.lineTo(side * 122, -44)
    ctx.lineTo(side * 106, 0)
    ctx.lineTo(side * 122, 44)
    ctx.fill()
  }
  disc(ctx, 3, 6, 70, '#a11f3c')
  swirl(ctx, 0, 70, ['#e8304f', '#ffffff'])
}

function cane(ctx: Ctx): void {
  const path = () => {
    ctx.beginPath()
    ctx.moveTo(32, 112)
    ctx.lineTo(32, -46)
    ctx.arc(-8, -46, 40, 0, Math.PI, true)
    ctx.lineTo(-48, -26)
    ctx.stroke()
  }
  ctx.lineWidth = 34
  ctx.strokeStyle = '#c5b6cc'
  path()
  ctx.lineWidth = 29
  ctx.strokeStyle = '#ffffff'
  path()
  ctx.lineCap = 'butt'
  ctx.setLineDash([20, 20])
  ctx.strokeStyle = '#e8304f'
  path()
}

function chocolate(ctx: Ctx): void {
  ctx.rotate(-0.2)
  ctx.fillStyle = '#3d1c10'
  ctx.fillRect(-58, -104, 122, 200)
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 2; col++) {
      ctx.fillStyle = '#6b3820'
      ctx.fillRect(-54 + col * 58, -100 + row * 42, 54, 38)
      ctx.fillStyle = '#86502f'
      ctx.fillRect(-48 + col * 58, -95 + row * 42, 42, 8)
    }
  }
  ctx.fillStyle = '#ffc93d'
  ctx.fillRect(-62, 20, 128, 84)
  ctx.fillStyle = '#e09a14'
  ctx.fillRect(-62, 20, 128, 12)
}

export const makeSweets = (): HTMLCanvasElement[] => [
  sprite(cookie), sprite(donut('#ff8fc9', '#d95a9f')), sprite(lollipop), sprite(mint),
  sprite(cane), sprite(donut('#6b3820', '#40200f')), sprite(chocolate),
]

// ---- The shape in a wall ----

export interface ShapeStyle {
  fill: string
  outline: string
  /** Limbs that are already right are drawn in `goodFill`. */
  good?: ReadonlySet<LimbId>
  goodFill?: string
}

/** `height` is head to toe when standing. */
export function drawShape(ctx: Ctx, pose: Pose, x: number, floor: number, height: number, style: ShapeStyle): void {
  const joints = poseJoints(pose)
  const at = (p: Point): [number, number] => [x + p.x * height, floor - (p.y + 0.045) * height]
  const line = (a: Point, b: Point, width: number) => {
    ctx.lineWidth = width * height
    ctx.beginPath()
    ctx.moveTo(...at(a))
    ctx.lineTo(...at(b))
    ctx.stroke()
  }
  const neck = { x: 0, y: joints.shoulderL.y - 0.01 }
  const pelvis = { x: 0, y: joints.hipL.y + 0.05 }
  const all = LIMBS.every(({ id }) => style.good?.has(id))
  ctx.save()
  ctx.lineCap = ctx.lineJoin = 'round'
  for (const [extra, color] of [[0.035, style.outline], [0, style.fill]] as const) {
    const paint = (good: boolean) => (extra === 0 && good && style.goodFill ? style.goodFill : color)
    // Finished limbs last, so their colour is not cut off at the joints.
    for (const pass of [false, true]) {
      for (const { id, from, to } of LIMBS) {
        const good = style.good?.has(id) ?? false
        if (good !== pass) continue
        ctx.strokeStyle = paint(good)
        line(joints[from], joints[to], 0.09 + extra)
      }
    }
    ctx.strokeStyle = ctx.fillStyle = paint(all)
    line(neck, pelvis, 0.2 + extra)
    const [hx, hy] = at({ x: 0, y: joints.shoulderL.y + 0.195 })
    ctx.beginPath()
    ctx.arc(hx, hy, (0.078 + extra / 2) * height, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.restore()
}

// ---- The bear ----

const GUMMY = '#ffc22e'
const GUMMY_LIGHT = '#ffdc73'
const GUMMY_DARK = '#e08a12'

/** A giant gummy bear on a cake. `turn` runs from 0, its back, to 1, facing the player. */
export function drawBear(ctx: Ctx, x: number, floor: number, height: number, turn: number, watching: boolean): void {
  const s = height
  const angle = Math.PI * (1 - turn)
  const oval = (dx: number, dy: number, rx: number, ry: number, color: string, tilt = 0) => {
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.ellipse(x + dx * s, floor - dy * s, Math.max(0, rx * s), ry * s, tilt, 0, Math.PI * 2)
    ctx.fill()
  }
  /** Something stuck on the round body, hidden while it is on the far side. */
  const stuck = (around: number, dy: number, radius: number, rx: number, ry: number, color: string) => {
    const facing = Math.cos(around + angle)
    if (facing > 0.05) oval(Math.sin(around + angle) * radius, dy, rx * facing ** 0.6, ry, color)
  }
  ctx.save()

  // Cake
  ctx.fillStyle = '#5a2c18'
  ctx.fillRect(x - 0.42 * s, floor - 0.17 * s, 0.84 * s, 0.17 * s)
  ctx.fillStyle = '#fff6fb'
  ctx.fillRect(x - 0.43 * s, floor - 0.2 * s, 0.86 * s, 0.055 * s)
  for (let i = 0; i < 9; i++) oval(-0.385 + i * 0.096, 0.145 - (i % 3) * 0.012, 0.042, 0.035, '#fff6fb')

  // Body, dark edge first
  for (const [grow, color] of [[0.012, GUMMY_DARK], [0, GUMMY]] as const) {
    oval(-0.13, 0.24, 0.095 + grow, 0.075 + grow, color)
    oval(0.13, 0.24, 0.095 + grow, 0.075 + grow, color)
    oval(0, 0.42, 0.2 + grow, 0.22 + grow, color)
    oval(-0.2, 0.47, 0.06 + grow, 0.11 + grow, color, 0.45)
    oval(0.2, 0.47, 0.06 + grow, 0.11 + grow, color, -0.45)
    oval(-0.13, 0.88, 0.065 + grow, 0.065 + grow, color)
    oval(0.13, 0.88, 0.065 + grow, 0.065 + grow, color)
    oval(0, 0.75, 0.185 + grow, 0.165 + grow, color)
  }
  stuck(0, 0.4, 0.06, 0.13, 0.15, GUMMY_LIGHT)
  stuck(Math.PI, 0.3, 0.1, 0.05, 0.05, GUMMY_LIGHT)
  oval(-0.09, 0.84, 0.04, 0.022, '#fff3c9', -0.5)

  // Face
  stuck(0, 0.69, 0.13, 0.08, 0.06, GUMMY_LIGHT)
  stuck(0, 0.72, 0.17, 0.03, 0.02, '#5a2c18')
  for (const side of [-0.55, 0.55]) {
    if (watching) {
      stuck(side, 0.785, 0.165, 0.062, 0.062, '#ffffff')
      stuck(side, 0.785, 0.17, 0.047, 0.047, '#e8203f')
      stuck(side, 0.785, 0.172, 0.018, 0.018, '#4a0512')
    } else {
      stuck(side, 0.785, 0.165, 0.03, 0.034, '#4a2413')
    }
  }
  ctx.restore()
}
