import type { Point, TrackedHand } from '../shared/handTracker'
import { BALL_RADIUS, BALLS, ballAt, FLOOR_Y, NET_TOP, NET_Z, SERVE_Z, type Vec3 } from './balls'
import { BallSprite } from './ballSprite'
import { drawFigure } from './figure'
import { CARD_TIME, CONTACT_TIME, isLost, RESULT_TIME, TOSS_TIME, type Arena, type Match, type Ring } from './match'

/** Distance from the player's eye to the plane the hands move on. */
const EYE = 1.6
/** Height of the vanishing point. */
const HORIZON = 0.15
const WALL_Z = 14
const COURT_X = 4.5
const BODY_HEIGHT = 2.5
/** Pairs of hand points joined by a line. */
const BONES = [
  [0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [0, 17], [17, 18], [18, 19], [19, 20],
]
const RED = '#ff3b3b'
const COLORS = { perfect: '#ffe14d', good: '#ffffff', miss: '#7fd4ff' }

const clamp = (v: number) => Math.max(0, Math.min(1, v))
const easeOut = (u: number) => 1 - (1 - clamp(u)) ** 3

export class Renderer {
  arena: Arena = { halfW: 1, halfH: 1 }
  private canvas: HTMLCanvasElement
  private ctx: CanvasRenderingContext2D
  private hall = document.createElement('canvas')
  private ball = new BallSprite()
  private w = 1
  private h = 1
  private s = 1
  private dpr = 1
  private font = 'sans-serif'
  private calm = matchMedia('(prefers-reduced-motion: reduce)')

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas
    this.ctx = canvas.getContext('2d')!
    this.resize()
  }

  resize(): void {
    this.dpr = Math.min(2, window.devicePixelRatio || 1)
    this.w = Math.max(1, this.canvas.clientWidth)
    this.h = Math.max(1, this.canvas.clientHeight)
    this.s = Math.min(this.w, this.h) / 2
    this.arena = { halfW: this.w / 2 / this.s, halfH: this.h / 2 / this.s }
    for (const c of [this.canvas, this.hall]) {
      c.width = Math.round(this.w * this.dpr)
      c.height = Math.round(this.h * this.dpr)
    }
    this.font = getComputedStyle(document.body).fontFamily
    this.paintHall()
  }

  /** Screen position in CSS pixels, and pixels per world unit at that depth. */
  private project(x: number, y: number, z: number): { x: number; y: number; scale: number } {
    const p = EYE / (EYE + z)
    return {
      x: this.w / 2 + x * p * this.s,
      y: this.h / 2 - (HORIZON + (y - HORIZON) * p) * this.s,
      scale: p * this.s,
    }
  }

  private quad(ctx: CanvasRenderingContext2D, x0: number, x1: number, z0: number, z1: number): void {
    ctx.beginPath()
    for (const [i, [x, z]] of [[x0, z0], [x1, z0], [x1, z1], [x0, z1]].entries()) {
      const p = this.project(x, FLOOR_Y, z)
      if (i) ctx.lineTo(p.x, p.y)
      else ctx.moveTo(p.x, p.y)
    }
    ctx.fill()
  }

  /** The hall never changes, so it is painted once per screen size. */
  private paintHall(): void {
    const ctx = this.hall.getContext('2d')!
    const { w, h, s } = this
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0)
    const floorTop = this.project(0, FLOOR_Y, WALL_Z).y

    ctx.fillStyle = '#131a30'
    ctx.fillRect(0, 0, w, floorTop)
    // Crowd, with fixed pseudo-random numbers so it doesn't change on resize.
    let seed = 11
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    const shirts = ['#3d4a78', '#56639a', '#2c3763', '#6d5a7d', '#41698a', '#7a6a66']
    const boards = 0.1 * s
    const rowGap = 0.052 * s
    for (let row = 0; row < 13; row++) {
      const y = floorTop - boards - rowGap * (row + 0.7)
      ctx.globalAlpha = 0.75 - row * 0.045
      for (let x = -random() * rowGap; x < w + rowGap; x += rowGap * (0.85 + random() * 0.35)) {
        if (random() < 0.12) continue
        ctx.fillStyle = shirts[Math.floor(random() * shirts.length)]
        ctx.beginPath()
        ctx.arc(x, y, rowGap * 0.46, Math.PI, 0)
        ctx.fill()
        ctx.fillStyle = '#a58a7c'
        ctx.beginPath()
        ctx.arc(x, y - rowGap * 0.55, rowGap * 0.21, 0, Math.PI * 2)
        ctx.fill()
      }
    }
    ctx.globalAlpha = 1

    const lampY = Math.max(84, h / 2 - 0.72 * s)
    for (let i = 0; i < 6; i++) {
      const x = (w * (i + 0.5)) / 6
      const glow = ctx.createRadialGradient(x, lampY, 0, x, lampY, 0.3 * s)
      glow.addColorStop(0, 'rgba(235, 243, 255, 0.5)')
      glow.addColorStop(1, 'rgba(235, 243, 255, 0)')
      ctx.fillStyle = glow
      ctx.fillRect(x - 0.3 * s, lampY - 0.3 * s, 0.6 * s, 0.6 * s)
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(x - 0.06 * s, lampY - 0.012 * s, 0.12 * s, 0.024 * s)
    }

    ctx.fillStyle = '#20409f'
    ctx.fillRect(0, floorTop - boards, w, boards)
    ctx.fillStyle = '#ffd129'
    ctx.fillRect(0, floorTop - boards, w, boards * 0.12)

    ctx.fillStyle = '#19716b'
    ctx.fillRect(0, floorTop, w, h - floorTop)
    const near = -EYE * 0.75
    ctx.fillStyle = '#e07a41'
    this.quad(ctx, -COURT_X, COURT_X, near, SERVE_Z)
    ctx.fillStyle = '#e98d55'
    this.quad(ctx, -COURT_X, COURT_X, NET_Z - 1.5, NET_Z + 1.5)
    ctx.fillStyle = '#ffffff'
    const t = 0.05
    this.quad(ctx, -COURT_X - t, -COURT_X + t, near, SERVE_Z)
    this.quad(ctx, COURT_X - t, COURT_X + t, near, SERVE_Z)
    for (const z of [NET_Z - 1.5, NET_Z, NET_Z + 1.5, SERVE_Z]) {
      this.quad(ctx, -COURT_X, COURT_X, z - t, z + t)
    }
  }

  private drawNet(): void {
    const { ctx } = this
    const top = this.project(-COURT_X - 0.3, NET_TOP, NET_Z)
    const right = this.project(COURT_X + 0.3, NET_TOP, NET_Z).x
    const bottom = this.project(0, NET_TOP - 1, NET_Z).y
    const floor = this.project(0, FLOOR_Y, NET_Z).y
    const cell = top.scale * 0.125
    ctx.strokeStyle = 'rgba(240, 244, 255, 0.4)'
    ctx.lineWidth = 1
    ctx.beginPath()
    for (let x = top.x; x <= right; x += cell) {
      ctx.moveTo(x, top.y)
      ctx.lineTo(x, bottom)
    }
    for (let y = top.y; y <= bottom; y += cell) {
      ctx.moveTo(top.x, y)
      ctx.lineTo(right, y)
    }
    ctx.stroke()
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(top.x, top.y - top.scale * 0.04, right - top.x, top.scale * 0.1)
    ctx.fillRect(top.x, bottom - top.scale * 0.02, right - top.x, top.scale * 0.04)
    ctx.fillStyle = '#ffd129'
    for (const x of [top.x, right]) ctx.fillRect(x - top.scale * 0.05, top.y - top.scale * 0.1, top.scale * 0.1, floor - top.y + top.scale * 0.1)
  }

  private drawBall(at: Vec3, turns: [number, number], alpha = 1): void {
    const { ctx } = this
    const p = this.project(at.x, at.y, at.z)
    const r = BALL_RADIUS * p.scale
    ctx.globalAlpha = alpha
    const sprite = this.ball.render(turns[0] * Math.PI * 2 + 0.5, turns[1] * Math.PI * 2 + 0.6)
    ctx.drawImage(sprite, p.x - r, p.y - r, r * 2, r * 2)
    ctx.globalAlpha = 1
  }

  private drawBallShadow(at: Vec3): void {
    const { ctx } = this
    const p = this.project(at.x, FLOOR_Y, at.z)
    ctx.fillStyle = 'rgba(20, 20, 40, 0.3)'
    ctx.beginPath()
    ctx.ellipse(p.x, p.y, BALL_RADIUS * p.scale, BALL_RADIUS * p.scale * 0.25, 0, 0, Math.PI * 2)
    ctx.fill()
  }

  private drawTrail(match: Match, u: number): void {
    const { ctx } = this
    const { serve } = match
    const length = serve.type === 'smash' || serve.type === 'cut' ? 0.22 : 0.12
    ctx.fillStyle = BALLS[serve.type].trail
    for (let i = 14; i > 0; i--) {
      const back = u - (length * i) / 14
      if (back < 0) continue
      const at = ballAt(serve, back)
      const p = this.project(at.x, at.y, at.z)
      ctx.globalAlpha = 0.28 * (1 - i / 15)
      ctx.beginPath()
      ctx.arc(p.x, p.y, BALL_RADIUS * p.scale * (1 - i / 18), 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.globalAlpha = 1
  }

  private text(value: string, x: number, y: number, size: number, color: string, align: CanvasTextAlign = 'center', tilt = 0): void {
    const { ctx } = this
    ctx.save()
    ctx.translate(x, y)
    ctx.transform(1, 0, tilt, 1, 0, 0)
    ctx.font = `800 ${size}px ${this.font}`
    ctx.textAlign = align
    ctx.textBaseline = 'middle'
    ctx.lineJoin = 'round'
    ctx.lineWidth = size * 0.16
    ctx.strokeStyle = '#131a30'
    ctx.strokeText(value, 0, 0)
    ctx.fillStyle = color
    ctx.fillText(value, 0, 0)
    ctx.restore()
  }

  private drawRing(ring: Ring, color: string, grow = 0): void {
    const { ctx, s } = this
    const { x, y } = this.project(ring.x, ring.y, 0)
    const r = ring.r * s
    const lost = isLost(ring)
    ctx.save()
    if (lost) ctx.setLineDash([r * 0.22, r * 0.16])
    for (const [width, stroke] of [[0.05, 'rgba(19, 26, 48, 0.75)'], [0.03, lost ? '#c9cfdd' : color]] as const) {
      ctx.lineWidth = width * s
      ctx.strokeStyle = stroke
      ctx.beginPath()
      ctx.arc(x, y, r, 0, Math.PI * 2)
      ctx.stroke()
    }
    if (grow > 0 && grow < 1) {
      ctx.globalAlpha = 1 - grow
      ctx.beginPath()
      ctx.arc(x, y, r * (1 + grow * 0.7), 0, Math.PI * 2)
      ctx.stroke()
    }
    ctx.restore()
    if (lost) this.text('Show your hand', x, y + r + 0.09 * s, 0.075 * s, '#ffffff')
  }

  /** Lines from each hand to the ring, to show where the hands should meet. */
  private drawPull(ring: Ring, hands: TrackedHand[]): void {
    const { ctx, s } = this
    const middle = this.project(ring.x, ring.y, 0)
    ctx.save()
    ctx.strokeStyle = RED
    ctx.lineWidth = 0.02 * s
    ctx.setLineDash([0.05 * s, 0.04 * s])
    for (const hand of hands) {
      const { x, y } = this.project(hand.x, hand.y, 0)
      ctx.beginPath()
      ctx.moveTo(x, y)
      ctx.lineTo(middle.x, middle.y)
      ctx.stroke()
    }
    ctx.restore()
  }

  private drawHand(hand: TrackedHand, ringSize: number): void {
    const { ctx, s } = this
    const { x, y } = this.project(hand.x, hand.y, 0)
    ctx.save()
    ctx.lineCap = ctx.lineJoin = 'round'
    ctx.globalAlpha = isLost(hand) ? 0.5 : 1
    const size = ringSize * 0.72 * s
    const at = (p: Point): [number, number] => [x + p.x * size, y + p.y * size]
    for (const [width, color] of [[0.04, '#131a30'], [0.02, '#ffffff']] as const) {
      ctx.lineWidth = width * s
      ctx.strokeStyle = ctx.fillStyle = color
      ctx.beginPath()
      if (hand.shape) {
        for (const [a, b] of BONES) {
          ctx.moveTo(...at(hand.shape[a]))
          ctx.lineTo(...at(hand.shape[b]))
        }
        ctx.stroke()
      } else {
        ctx.arc(x, y, width * s, 0, Math.PI * 2)
        ctx.fill()
      }
    }
    ctx.restore()
  }

  private drawMarker(target: Point, u: number): void {
    const { ctx, s } = this
    const { x, y } = this.project(target.x, target.y, 0)
    const r = BALL_RADIUS * s
    ctx.save()
    ctx.fillStyle = 'rgba(255, 225, 77, 0.22)'
    ctx.strokeStyle = '#ffe14d'
    ctx.lineWidth = 0.014 * s
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()
    // Closes in on the landing spot as the ball arrives.
    ctx.globalAlpha = 0.7
    ctx.beginPath()
    ctx.arc(x, y, r * (1 + 1.6 * (1 - u)), 0, Math.PI * 2)
    ctx.stroke()
    ctx.restore()
  }

  private drawCard(match: Match): void {
    const { ctx, w, h, s } = this
    const { opponent } = match
    const slide = this.calm.matches ? 1 : easeOut(match.time / 0.35)
    const leave = this.calm.matches ? 0 : clamp((match.time - CARD_TIME + 0.25) / 0.25) ** 2
    const shift = (1 - slide) * -w + leave * w
    ctx.save()
    ctx.translate(shift, 0)
    ctx.fillStyle = opponent.color
    ctx.beginPath()
    ctx.moveTo(-w * 0.1, h * 0.46)
    ctx.lineTo(w * 1.1, h * 0.12)
    ctx.lineTo(w * 1.1, h * 0.86)
    ctx.lineTo(-w * 0.1, h * 0.95)
    ctx.closePath()
    ctx.fill()
    const height = Math.min(h * 0.72, w * 0.85)
    drawFigure(ctx, {
      x: w * 0.8, floor: h * 0.87, height, swing: 0, jump: 0, color: '#131a30', number: opponent.number, font: this.font,
    })
    const left = Math.max(24, w * 0.07)
    const size = Math.min(0.42 * s, w * 0.15)
    this.text('VS', left, h * 0.56, size * 0.5, '#ffffff', 'left', -0.18)
    this.text(opponent.name.toUpperCase(), left, h * 0.56 + size * 0.85, size, '#ffffff', 'left', -0.18)
    const spec = BALLS[opponent.signature]
    this.text(`${spec.name}: ${spec.hint.toLowerCase()}`, left, h * 0.56 + size * 1.65, Math.min(size * 0.28, w * 0.042), '#ffffff', 'left')
    ctx.restore()
  }

  draw(match: Match | null, hands: TrackedHand[], now: number): void {
    const { ctx, w, h, s } = this
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.drawImage(this.hall, 0, 0)
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0)
    if (!match) {
      this.drawNet()
      return
    }
    const { phase, time, serve, opponent, result, mode } = match
    const spec = BALLS[serve.type]
    const u = phase === 'flight' ? clamp(time / serve.duration) : 1
    const shaking = phase === 'contact' && !this.calm.matches ? (1 - time / CONTACT_TIME) * 0.02 * s : 0
    if (shaking > 0) ctx.translate(Math.sin(now * 90) * shaking, Math.cos(now * 77) * shaking)

    const serving = phase === 'ready' || phase === 'toss' || phase === 'flight' || phase === 'contact' || phase === 'result'
    if (serving) {
      const spot = this.project(serve.from.x, FLOOR_Y, SERVE_Z)
      const swing =
        phase === 'ready' ? 0
        : phase === 'toss' ? time / TOSS_TIME
        : phase === 'flight' ? 1 + time / 0.6
        : 2
      const reach = (serve.from.y - FLOOR_Y) / BODY_HEIGHT
      // The hitting hand is 1.16 body heights up, so the jump makes up the rest.
      drawFigure(ctx, {
        x: spot.x - 0.05 * BODY_HEIGHT * spot.scale, floor: spot.y, height: BODY_HEIGHT * spot.scale,
        swing, jump: Math.max(0, reach - 1.16), color: opponent.color, number: opponent.number, font: this.font,
      })
    }

    let ball: Vec3 | null = null
    let turns: [number, number] = [0, 0]
    let alpha = 1
    if (phase === 'ready') {
      ball = { x: serve.from.x, y: FLOOR_Y + 0.58 * BODY_HEIGHT, z: SERVE_Z }
    } else if (phase === 'toss') {
      // Carried up by the hand first, then thrown.
      const carry = clamp(time / TOSS_TIME / 0.3)
      const k = clamp((time / TOSS_TIME - 0.3) / 0.7)
      const low = FLOOR_Y + (0.58 + 0.5 * carry * carry * (3 - 2 * carry)) * BODY_HEIGHT
      ball = { x: serve.from.x, y: low + (serve.from.y - low) * k + 4 * k * (1 - k) * 1.3, z: SERVE_Z }
    } else if (phase === 'flight') {
      ball = ballAt(serve, u)
      turns = [time * spec.spin[0], time * spec.spin[1]]
    } else if (phase === 'contact') {
      ball = { ...serve.target, z: 0 }
      turns = [serve.duration * spec.spin[0], serve.duration * spec.spin[1]]
    } else if (phase === 'result' && result) {
      const k = clamp(time / 0.9)
      if (result.verdict === 'miss') {
        ball = { x: serve.target.x * (1 + k * 0.3), y: serve.target.y - k * 0.5, z: -EYE * 0.6 * clamp(k * 3) }
        alpha = 1 - clamp(k * 3)
      } else {
        ball = { x: serve.target.x * (1 - k), y: serve.target.y + 4 * k * (1 - k) * 1.6 + k * 1.2, z: k * 3.6 }
        alpha = 1 - clamp((time - 0.8) / 0.3)
      }
      turns = [-time * 1.5, 0]
    } else if (phase === 'warmup') {
      const spot = match.warmupTargets[match.warmupDone]
      ball = { x: spot.x, y: spot.y, z: 0 }
      turns = [now * 0.15, now * 0.1]
    }

    const behindNet = ball !== null && ball.z > NET_Z
    if (ball && phase !== 'warmup' && alpha > 0) this.drawBallShadow(ball)
    const drawBall = () => {
      if (!ball || alpha <= 0) return
      if (phase === 'flight') this.drawTrail(match, u)
      this.drawBall(ball, turns, alpha)
    }
    if (behindNet) drawBall()
    this.drawNet()
    if (phase === 'flight' && u >= mode.markerFrom) this.drawMarker(serve.target, u)
    if (!behindNet) drawBall()

    if (phase !== 'card' && phase !== 'done') {
      const color = result ? COLORS[result.verdict] : '#ffffff'
      const grow = phase === 'result' && result?.verdict !== 'miss' ? clamp(time / 0.5) : 0
      const { ring, waitingForHands } = match
      if (ring && waitingForHands) this.drawPull(ring, hands)
      if (ring) this.drawRing(ring, waitingForHands ? RED : color, grow)
      for (const hand of hands) {
        // Only hands that move the ring are shown, not one that is gone or a mistake.
        const inRing = ring !== null && Math.hypot(hand.x - ring.x, hand.y - ring.y) < ring.r
        if (inRing || waitingForHands) this.drawHand(hand, mode.ring)
      }
    }

    if (phase === 'contact' && !this.calm.matches) {
      ctx.fillStyle = `rgba(255, 255, 255, ${0.55 * (1 - clamp(time / 0.14))})`
      ctx.fillRect(-w, -h, w * 3, h * 3)
    }
    this.drawWords(match)
    if (phase === 'card') this.drawCard(match)
  }

  private drawWords(match: Match): void {
    const { w, h, s } = this
    const { phase, time, serve, result, mode } = match
    const spec = BALLS[serve.type]
    const line = h / 2 - 0.62 * s
    if (match.waitingForHands) {
      this.text('Get in receive position', w / 2, line, Math.min(0.15 * s, w * 0.07), RED)
      this.text('Bring your hands together to continue', w / 2, line + 0.16 * s, Math.min(0.09 * s, w * 0.045), '#ffffff')
    } else if (phase === 'warmup') {
      this.text('Put your ring on the ball', w / 2, line, Math.min(0.14 * s, w * 0.065), '#ffffff')
      if (!match.ring) this.text('Show your hand to the camera', w / 2, line + 0.16 * s, Math.min(0.09 * s, w * 0.045), '#ffe14d')
    } else if (phase === 'ready' && !match.ring) {
      this.text('Show your hand to the camera', w / 2, line, Math.min(0.12 * s, w * 0.055), '#ffe14d')
    } else if (
      ((phase === 'ready' || phase === 'toss') && mode.callout === 'before') ||
      (phase === 'flight' && mode.callout !== 'never')
    ) {
      this.text(spec.name, w / 2, line, 0.14 * s, spec.trail, 'center', -0.18)
    } else if (phase === 'result' && result) {
      const pop = this.calm.matches ? 1 : 1.5 - 0.5 * easeOut(time / 0.18)
      const word = { perfect: 'PERFECT!', good: 'GOOD!', miss: 'MISS' }[result.verdict]
      const fade = clamp((RESULT_TIME - time) / 0.2)
      this.ctx.globalAlpha = fade
      this.text(word, w / 2, h / 2 - 0.42 * s, 0.3 * s * pop, COLORS[result.verdict], 'center', -0.18)
      const detail = [
        mode.callout === 'before' ? '' : spec.name,
        result.reaction === null ? '' : `Reaction ${Math.round(result.reaction * 1000)} ms`,
        result.points ? `+${result.points}` : '',
      ].filter(Boolean)
      this.text(detail.join('   '), w / 2, h / 2 - 0.2 * s, 0.085 * s, '#ffffff')
      this.ctx.globalAlpha = 1
    }
  }
}
