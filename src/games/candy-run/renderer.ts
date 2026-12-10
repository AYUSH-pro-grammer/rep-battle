import { drawBear, drawShape, makeSweets } from './art'
import type { ModeId } from './modes'
import type { LimbId } from './poses'
import { CAUGHT_TIME, COUNTDOWN, RESULT_TIME, STRIDE, type Run, type Wall } from './run'
import { shade, THEMES, type Theme } from './themes'

// The lane in metres: x from the middle, y up from the top of the keys, z ahead of the player.
const EYE = 2.3
const LANE = 4.5
const WALL_TOP = 4.6
const WALL_FOOT = -0.4
const FAR = 64
const NEAR = 0.7
const ROW = 1.35
const KEY = 1.3
const KEY_DEPTH = 0.42
const COURSE = 0.5
const BRICK = 1.15
const SWEET_GAP = 3.1
const LETTERS = 'QWERTYUIOPASDFGHJKLZXCVBNM1234567890?!&%'

const INK = '#1d1440'
const GREEN = '#5fe878'
const RED = '#ff4d62'
const YELLOW = '#ffe14d'
const CONFETTI = ['#ff5fa8', '#ffe14d', '#57c8ff', '#7dea7a', '#ffffff', '#b98cff']

const clamp = (v: number) => Math.max(0, Math.min(1, v))
const ease = (u: number) => clamp(u) ** 2 * (3 - 2 * clamp(u))
/** A fixed pseudo-random number from 0 to 1 for a place in the world. */
function hash(a: number, b = 0): number {
  const n = Math.sin(a * 127.1 + b * 311.7) * 43758.5453
  return n - Math.floor(n)
}

interface KeyColors {
  top: string
  shine: string
  front: string
  side: string
  letter: string
}

export interface Scene {
  run: Run | null
  modeId: ModeId
  /** Limbs that already copy the next shape. */
  good: ReadonlySet<LimbId>
  /** The player picks the shape with a key, so nothing may give it away. */
  picking: boolean
  /** What the player has to do before the game can start. */
  hint: string
  now: number
}

export class Renderer {
  private canvas: HTMLCanvasElement
  private ctx: CanvasRenderingContext2D
  private sweets = makeSweets()
  private keys = new Map<Theme, KeyColors[]>()
  private w = 1
  private h = 1
  /** Half the short side, the unit for words and figures. */
  private s = 1
  private dpr = 1
  private focal = 1
  private horizon = 1
  private eye = EYE
  private font = 'sans-serif'
  private calm = matchMedia('(prefers-reduced-motion: reduce)')
  private theme: Theme = THEMES.easy
  /** Where the camera is. It slides when the player is sent back. */
  private at = 0
  private turn = 0
  private shownRun: Run | null = null
  private last = 0

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas
    this.ctx = canvas.getContext('2d', { alpha: false })!
    this.resize()
  }

  resize(): void {
    this.dpr = Math.min(2, window.devicePixelRatio || 1)
    this.w = Math.max(1, this.canvas.clientWidth)
    this.h = Math.max(1, this.canvas.clientHeight)
    this.s = Math.min(this.w, this.h) / 2
    this.focal = Math.max(this.w * 0.5, this.h * 0.45)
    this.horizon = this.h * 0.47
    this.font = getComputedStyle(document.body).fontFamily
    this.canvas.width = Math.round(this.w * this.dpr)
    this.canvas.height = Math.round(this.h * this.dpr)
  }

  private sx(x: number, z: number): number {
    return this.w / 2 + (x * this.focal) / z
  }

  private sy(y: number, z: number): number {
    return this.horizon + ((this.eye - y) * this.focal) / z
  }

  /** A filled shape through points given as x, y, z. */
  private face(color: string, ...points: [number, number, number][]): void {
    const { ctx } = this
    ctx.fillStyle = color
    ctx.beginPath()
    for (const [x, y, z] of points) ctx.lineTo(this.sx(x, z), this.sy(y, z))
    ctx.fill()
  }

  draw(scene: Scene): void {
    const { ctx, w, h } = this
    const { run, now } = scene
    const dt = Math.min(0.1, now - this.last)
    this.last = now
    this.theme = THEMES[scene.modeId]
    this.follow(run, dt)

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0)
    const shaking = run?.phase === 'caught' || (run?.phase === 'result' && run.lastWall?.verdict === 'splat')
    if (run && shaking && !this.calm.matches) {
      const k = clamp(1 - run.time / 0.35) * 0.03 * this.s
      ctx.translate(Math.sin(now * 80) * k, Math.cos(now * 67) * k)
    }
    this.drawSky(now)
    this.drawBearAhead(run)
    this.drawFloor()
    this.drawSide(-1)
    this.drawSide(1)
    this.drawFinish(run)
    if (run) {
      for (const wall of [...run.walls].reverse()) if (!wall.verdict) this.drawWall(wall, run, scene.good)
      this.drawEffects(run)
    }
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0)
    if (run) this.drawWords(run, scene)
    else {
      ctx.fillStyle = 'rgba(19, 26, 48, 0.25)'
      ctx.fillRect(0, 0, w, h)
    }
  }

  private follow(run: Run | null, dt: number): void {
    if (run !== this.shownRun) {
      this.shownRun = run
      this.at = run?.distance ?? 0
      this.turn = 0
    }
    if (!run) {
      // The lane drifts by behind the menu.
      if (!this.calm.matches) this.at += dt * 1.2
      this.eye = EYE
      return
    }
    const back = this.at - run.distance
    this.at = back > 0.01 ? run.distance + back * Math.exp(-dt * 5) : run.distance
    const bob = this.calm.matches ? 0 : Math.abs(Math.sin((this.at / STRIDE) * Math.PI)) * Math.min(1, run.speed / 3)
    this.eye = EYE + bob * 0.09

    const { light, lightTime, mode, phase } = run
    const target =
      phase === 'caught' || (phase === 'end' && run.ending !== 'finish') ? 1
      : phase !== 'run' ? 0
      : light === 'red' ? 1
      : light === 'turning' ? ease(lightTime / mode.turn)
      // A fake starts exactly like a real turn.
      : light === 'fake' ? Math.min(ease(lightTime / mode.turn), 0.55) * ease((mode.turn * 1.4 - lightTime) / (mode.turn * 0.5))
      : 0
    this.turn += (target - this.turn) * (1 - Math.exp(-dt * 22))
  }

  private drawSky(now: number): void {
    const { ctx, w, h, horizon, theme, s } = this
    const sky = ctx.createLinearGradient(0, 0, 0, horizon)
    sky.addColorStop(0, theme.sky[0])
    sky.addColorStop(1, theme.sky[1])
    ctx.fillStyle = sky
    ctx.fillRect(-40, -40, w + 80, h + 80)
    ctx.fillStyle = theme.cloud
    ctx.globalAlpha = 0.85
    const drift = this.calm.matches ? 0 : now * 3
    for (let i = 0; i < 6; i++) {
      const size = s * (0.1 + hash(i, 3) * 0.1)
      const x = ((hash(i, 1) * (w + 400) + drift) % (w + 400)) - 200
      const y = horizon - s * (0.14 + hash(i, 2) * 0.75)
      ctx.beginPath()
      for (const [dx, dy, r] of [[-1, 0, 0.45], [-0.35, -0.22, 0.6], [0.4, -0.1, 0.55], [1, 0.05, 0.4]]) {
        ctx.ellipse(x + dx * size, y + dy * size, r * size * 1.4, r * size * 0.62, 0, 0, Math.PI * 2)
      }
      ctx.fill()
    }
    ctx.globalAlpha = 1
  }

  /** The bear is far too big for its distance, so that its face can always be read. */
  private drawBearAhead(run: Run | null): void {
    const { ctx, w, s, horizon } = this
    // It grows on the way, but never so much that the words hide its eyes.
    const { y, size } = this.headline()
    const most = Math.min(s, (horizon - y - size * 0.6) / 0.93)
    const height = most * (0.78 + 0.22 * (run?.progress ?? 0))
    const watching = run !== null && (run.light === 'red' || run.phase === 'caught' || run.phase === 'end') && this.turn > 0.6
    drawBear(ctx, w / 2, horizon + 0.05 * s, height, this.turn, watching && run.ending !== 'finish')
  }

  private keyColors(): KeyColors[] {
    let colors = this.keys.get(this.theme)
    if (!colors) {
      colors = this.theme.keys.map(([key, letter]) => ({
        top: key, shine: shade(key, 1.12), front: shade(key, 0.72), side: shade(key, 0.58), letter,
      }))
      this.keys.set(this.theme, colors)
    }
    return colors
  }

  private drawFloor(): void {
    const { ctx, w, h, theme, at } = this
    ctx.fillStyle = theme.gap
    ctx.fillRect(-40, this.sy(-KEY_DEPTH, FAR), w + 80, h)
    const colors = this.keyColors()
    const first = Math.floor((at + NEAR) / ROW)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = `700 60px ${this.font}`
    for (let row = first + Math.floor(FAR / ROW); row >= first; row--) {
      const near = Math.max(NEAR, row * ROW - at)
      const far = (row + 1) * ROW - at
      if (far <= NEAR + 0.1) continue
      // Every row is shifted a little, like on a keyboard.
      const shift = (hash(row, 9) - 0.5) * KEY
      const columns = Math.ceil(LANE / KEY) + 1
      for (let col = -columns; col <= columns; col++) {
        const x0 = col * KEY + shift + 0.04
        const x1 = x0 + KEY - 0.08
        if (x1 < -LANE || x0 > LANE || this.sx(x1, near) < 0 && this.sx(x1, far) < 0 || this.sx(x0, near) > w && this.sx(x0, far) > w) continue
        const pick = hash(row, col)
        const c = colors[Math.floor(pick * colors.length)]
        const z0 = near + 0.04
        const z1 = far - 0.04
        const [l, r, n, f] = [x0 + 0.13, x1 - 0.13, z0 + 0.12, z1 - 0.1]
        if (near < 30) {
          this.face(c.front, [x0, -KEY_DEPTH, z0], [x1, -KEY_DEPTH, z0], [r, 0, n], [l, 0, n])
          if (l > 0) this.face(c.side, [x0, -KEY_DEPTH, z0], [x0, -KEY_DEPTH, z1], [l, 0, f], [l, 0, n])
          else if (r < 0) this.face(c.side, [x1, -KEY_DEPTH, z0], [x1, -KEY_DEPTH, z1], [r, 0, f], [r, 0, n])
        }
        this.face(c.top, [l, 0, n], [r, 0, n], [r, 0, f], [l, 0, f])
        if (near > 20 || row * ROW - at < NEAR) continue
        this.face(c.shine, [l, 0, f - 0.08], [r, 0, f - 0.08], [r, 0, f], [l, 0, f])
        // The letter lies flat on the key.
        const middle = (l + r) / 2
        const [nx, ny, fx, fy] = [this.sx(middle, n), this.sy(0, n), this.sx(middle, f), this.sy(0, f)]
        const z = (2 * n * f) / (n + f)
        const size = this.focal / z / 100
        ctx.save()
        ctx.transform(size, 0, (nx - fx) / 100, (ny - fy) / 100, this.sx(middle, z), this.sy(0, z))
        ctx.fillStyle = c.letter
        ctx.fillText(LETTERS[Math.floor(hash(col, row) * LETTERS.length)], 0, 2)
        ctx.restore()
      }
    }
  }

  private drawSide(side: -1 | 1): void {
    const { ctx, theme, at } = this
    const x = side * LANE
    this.face(theme.brick, [x, WALL_FOOT, NEAR], [x, WALL_TOP, NEAR], [x, WALL_TOP, FAR], [x, WALL_FOOT, FAR])
    const courses = Math.round((WALL_TOP - WALL_FOOT) / COURSE)
    const start = Math.floor((at + NEAR) / BRICK) - 1

    // A few bricks are darker.
    for (let course = 0; course < courses; course++) {
      const y = WALL_FOOT + course * COURSE
      for (let i = start; i < start + 22; i++) {
        if (hash(i, course * 7 + side) > 0.28) continue
        const z = (i + (course % 2) / 2) * BRICK - at
        if (z + BRICK <= NEAR) continue
        const near = Math.max(NEAR, z)
        this.face(theme.brickDark, [x, y, near], [x, y + COURSE, near], [x, y + COURSE, z + BRICK], [x, y, z + BRICK])
      }
    }

    // Mortar, thinner the further away it is.
    ctx.strokeStyle = theme.mortar
    for (const [from, to, alpha] of [[NEAR, 3, 1], [3, 6, 1], [6, 10, 0.9], [10, 18, 0.7], [18, 28, 0.5], [28, FAR, 0.25]]) {
      ctx.globalAlpha = alpha
      ctx.lineWidth = Math.max(0.6, (0.032 * this.focal) / Math.sqrt(from * to))
      ctx.beginPath()
      for (let course = 1; course < courses; course++) {
        const y = WALL_FOOT + course * COURSE
        ctx.moveTo(this.sx(x, from), this.sy(y, from))
        ctx.lineTo(this.sx(x, to), this.sy(y, to))
      }
      if (from < 28) {
        for (let i = Math.floor((at + from) / BRICK); i * BRICK - at < to; i++) {
          for (let half = 0; half < 2; half++) {
            const z = (i + half / 2) * BRICK - at
            if (z < from || z >= to) continue
            for (let course = half; course < courses; course += 2) {
              const y = WALL_FOOT + course * COURSE
              ctx.moveTo(this.sx(x, z), this.sy(y, z))
              ctx.lineTo(this.sx(x, z), this.sy(y + COURSE, z))
            }
          }
        }
      }
      ctx.stroke()
    }
    ctx.globalAlpha = 1
    this.face(theme.trim, [x, WALL_TOP, NEAR], [x, WALL_TOP + 0.16, NEAR], [x, WALL_TOP + 0.16, FAR], [x, WALL_TOP, FAR])

    const first = Math.floor(at / SWEET_GAP)
    for (let i = first + 15; i >= first; i--) {
      const place = i * 2 + (side > 0 ? 1 : 0)
      const z = (i + 0.3 + hash(place, 4) * 0.5) * SWEET_GAP - at
      const r = 0.62 + hash(place, 5) * 0.42
      const sweet = this.sweets[Math.floor(hash(place, 6) * this.sweets.length)]
      this.drawSweet(sweet, side, z, 1.5 + hash(place, 7) * 2, r)
    }
  }

  /** Draws a flat picture on a side wall in upright strips, which gives it true perspective. */
  private drawSweet(sweet: HTMLCanvasElement, side: -1 | 1, z: number, y: number, r: number): void {
    if (z - r < NEAR) return
    const x = side * (LANE - 0.12)
    const strips = z < 6 ? 28 : z < 14 ? 12 : 5
    const width = sweet.width / strips
    for (let i = 0; i < strips; i++) {
      // On the left wall, the left of the picture is the near end.
      const edge = (k: number) => z + side * r * (1 - (2 * k) / strips)
      const x0 = this.sx(x, edge(i))
      const x1 = this.sx(x, edge(i + 1))
      const middle = edge(i + 0.5)
      const top = this.sy(y + r, middle)
      this.ctx.drawImage(sweet, i * width, 0, width, sweet.height, x0, top, x1 - x0 + 0.6, this.sy(y - r, middle) - top)
    }
  }

  private drawFinish(run: Run | null): void {
    if (!run) return
    const z = run.mode.length + 1 - this.at
    if (z > FAR || z < NEAR) return
    const { ctx } = this
    const scale = this.focal / z
    // Candy cane arch
    for (const [color, dash] of [['#ffffff', []], ['#e8304f', [0.4, 0.4]]] as const) {
      ctx.strokeStyle = color
      ctx.lineWidth = 0.34 * scale
      ctx.setLineDash(dash.map((d) => d * scale))
      ctx.beginPath()
      ctx.moveTo(this.sx(-3.6, z), this.sy(0, z))
      ctx.lineTo(this.sx(-3.6, z), this.sy(3.2, z))
      ctx.bezierCurveTo(this.sx(-3.6, z), this.sy(5.4, z), this.sx(3.6, z), this.sy(5.4, z), this.sx(3.6, z), this.sy(3.2, z))
      ctx.lineTo(this.sx(3.6, z), this.sy(0, z))
      ctx.stroke()
    }
    ctx.setLineDash([])
    this.text('FINISH', this.sx(0, z), this.sy(3.9, z), 0.95 * scale, YELLOW)
  }

  private drawWall(wall: Wall, run: Run, good: ReadonlySet<LimbId>): void {
    const { ctx, theme } = this
    const z = wall.at + 0.9 - this.at
    if (z > FAR || z < 0.5) return
    const scale = this.focal / z
    const [left, right] = [this.sx(-LANE, z), this.sx(LANE, z)]
    const [top, bottom] = [this.sy(4.3, z), this.sy(-0.1, z)]
    const panel = ctx.createLinearGradient(0, top, 0, bottom)
    panel.addColorStop(0, theme.panel[0])
    panel.addColorStop(1, theme.panel[1])
    ctx.fillStyle = panel
    ctx.fillRect(left, top, right - left, bottom - top)
    // Icing runs down from the top edge.
    ctx.fillStyle = '#fff6fb'
    ctx.beginPath()
    ctx.rect(left, top - 0.12 * scale, right - left, 0.3 * scale)
    const drips = 14
    for (let i = 0; i < drips; i++) {
      const x = left + ((i + 0.5) / drips) * (right - left)
      const r = (LANE / drips) * scale
      const length = (0.1 + hash(i, wall.at) * 0.4) * scale
      ctx.rect(x - r, top, r * 2, 0.15 * scale + length)
      ctx.moveTo(x + r, top + 0.15 * scale + length)
      ctx.arc(x, top + 0.15 * scale + length, r, 0, Math.PI)
    }
    ctx.fill()
    const next = run.wall === wall && run.phase === 'wall'
    drawShape(ctx, wall.pose, this.sx(0, z), this.sy(0, z), 3 * scale, {
      fill: INK, outline: '#ffffff', good: next ? good : undefined, goodFill: '#1fa84f',
    })
  }

  private drawEffects(run: Run): void {
    const { ctx, w, h } = this
    const { phase, time } = run
    const verdict = phase === 'result' ? run.lastWall?.verdict : null
    if (verdict === 'splat') {
      ctx.globalAlpha = 1 - ease((time - 0.25) / 0.6)
      ctx.fillStyle = this.theme.panel[1]
      ctx.fillRect(-40, -40, w + 80, h + 80)
      ctx.globalAlpha = 1
    } else if (verdict) {
      this.drawConfetti(time, verdict === 'perfect' ? 90 : 45)
    }
    if (phase === 'end' && run.ending === 'finish') this.drawConfetti(time, 140)

    const red = phase === 'run' && run.light === 'red' ? clamp(run.lightTime / 0.15) : phase === 'caught' ? 1 : 0
    if (red > 0) {
      const edge = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.35, w / 2, h / 2, Math.hypot(w, h) / 2)
      edge.addColorStop(0, 'rgba(214, 16, 48, 0)')
      edge.addColorStop(1, 'rgba(214, 16, 48, 0.62)')
      ctx.globalAlpha = red
      ctx.fillStyle = edge
      ctx.fillRect(-40, -40, w + 80, h + 80)
      ctx.globalAlpha = 1
    }
  }

  private drawConfetti(time: number, count: number): void {
    if (this.calm.matches) return
    const { ctx, w, h, s } = this
    ctx.globalAlpha = clamp((RESULT_TIME + 0.3 - time) / 0.4)
    for (let i = 0; i < count; i++) {
      const angle = hash(i, 11) * Math.PI * 2
      const speed = (0.6 + hash(i, 12) * 2.4) * s
      const k = 1 - Math.exp(-time * 3)
      const x = w / 2 + Math.cos(angle) * speed * k
      const y = h * 0.5 + Math.sin(angle) * speed * k + time * time * s * 0.9
      const size = (0.02 + hash(i, 13) * 0.03) * s
      ctx.save()
      ctx.translate(x, y)
      ctx.rotate(angle + time * (hash(i, 14) - 0.5) * 14)
      ctx.fillStyle = CONFETTI[i % CONFETTI.length]
      ctx.fillRect(-size, -size / 2, size * 2, size)
      ctx.restore()
    }
    ctx.globalAlpha = 1
  }

  // ---- Words ----

  private text(value: string, x: number, y: number, size: number, color: string): void {
    const { ctx } = this
    ctx.font = `800 ${size}px ${this.font}`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.lineJoin = 'round'
    ctx.lineWidth = size * 0.2
    ctx.strokeStyle = INK
    ctx.strokeText(value, x, y)
    ctx.fillStyle = color
    ctx.fillText(value, x, y)
  }

  /** Where the big word goes: between the score and the buttons, or below them on a narrow screen. */
  private headline(): { y: number; size: number; width: number } {
    const { w, s } = this
    const size = 0.26 * s
    return w >= 700 ? { y: 18 + size * 0.5, size, width: w - 470 } : { y: 92 + size * 0.5, size, width: w - 48 }
  }

  private say(title: string, color: string, line = '', pop = 1): void {
    const { ctx, w, s } = this
    const { y, size, width } = this.headline()
    const fit = (value: string, most: number) => {
      ctx.font = `800 ${most}px ${this.font}`
      return Math.min(most, (most * width) / ctx.measureText(value).width)
    }
    this.text(title, w / 2, y, fit(title, size) * (this.calm.matches ? 1 : pop), color)
    if (line) this.text(line, w / 2, y + size * 0.55 + 0.07 * s, fit(line, Math.max(18, 0.088 * s)), '#ffffff')
  }

  private drawWords(run: Run, { good, picking, hint }: Scene): void {
    const { w, h, s } = this
    const { phase, time, light, lightTime, mode } = run
    const pop = (t: number) => 1 + 0.35 * (1 - ease(t / 0.16))
    switch (phase) {
      case 'setup':
        this.say(hint ? 'Get in the picture' : 'Stand ready', '#ffffff', hint || 'Starting in a moment')
        break
      case 'countdown':
        this.say('Run on green, freeze on red', '#ffffff')
        this.text(String(Math.max(1, Math.ceil(COUNTDOWN - time))), w / 2, h * 0.56, 0.6 * s * (this.calm.matches ? 1 : pop(time % 1)), YELLOW)
        break
      case 'run':
        if (light === 'green') this.say('RUN', GREEN, '', pop(lightTime))
        else if (light === 'red') {
          this.say('STOP', RED, '', pop(lightTime))
          this.drawWobble(run)
        } else if (mode.warning) this.say('Get ready to stop', YELLOW)
        break
      case 'caught':
        this.say('It saw you', RED, run.lives > 0 ? `Back ${mode.sentBack} metres` : '', pop(time))
        if (time > CAUGHT_TIME - 0.5 && run.lives > 0) this.text('Get set', w / 2, h * 0.56, 0.2 * s, '#ffffff')
        break
      case 'wall':
        this.drawWallWords(run, good, picking)
        break
      case 'result': {
        const words = { perfect: ['Perfect fit!', YELLOW], good: ['You fit!', GREEN], splat: ['Splat!', '#ffffff'] } as const
        const verdict = run.lastWall!.verdict!
        const [word, color] = words[verdict]
        this.say(word, color, verdict === 'splat' ? 'That shape did not fit. You lost a life.' : '', pop(time))
        break
      }
      case 'end':
        if (run.ending === 'finish') this.say('FINISH!', YELLOW, '', pop(time))
        else this.say(run.ending === 'time' ? 'Time is up' : 'Out of lives', '#ffffff', '', pop(time))
        break
      case 'done':
        break
    }
  }

  private drawWallWords(run: Run, good: ReadonlySet<LimbId>, picking: boolean): void {
    const { ctx, w, h, s } = this
    const wall = run.wall!
    const holding = run.held > 0
    const task = picking ? 'Pick the shape' : 'Copy the shape'
    this.say(holding ? 'Hold it!' : task, holding ? GREEN : '#ffffff', picking ? '' : wall.pose.name)
    if (!run.mode.preview || picking) return
    // Moves out of the way once the wall itself is easy to read.
    const alpha = clamp((wall.at - this.at - 4) / 2)
    if (alpha === 0) return
    const size = Math.min(0.78 * s, w * 0.42)
    const x = w - size / 2 - 16
    const y = Math.min(h * 0.74, h - size / 2 - 24)
    ctx.globalAlpha = alpha
    ctx.fillStyle = '#fffefa'
    ctx.beginPath()
    ctx.roundRect(x - size / 2, y - size / 2, size, size, 18)
    ctx.fill()
    drawShape(ctx, wall.pose, x, y + size * 0.41, size * 0.72, { fill: INK, outline: '#fffefa', good, goodFill: '#1fa84f' })
    ctx.globalAlpha = 1
  }

  /** Fills up as the player moves. Full means caught. */
  private drawWobble(run: Run): void {
    const { ctx, w, h, s } = this
    const width = Math.min(0.9 * s, w * 0.7)
    const height = Math.max(14, 0.06 * s)
    const x = w / 2 - width / 2
    const y = h * 0.66
    ctx.fillStyle = INK
    ctx.beginPath()
    ctx.roundRect(x - 4, y - 4, width + 8, height + 8, height)
    ctx.fill()
    ctx.fillStyle = run.wobble > 0.65 ? RED : run.wobble > 0.35 ? YELLOW : GREEN
    ctx.beginPath()
    ctx.roundRect(x, y, Math.max(height, width * run.wobble), height, height)
    ctx.fill()
    this.text(run.wobble > 0.65 ? 'Too much movement' : 'Hold still', w / 2, y + height + Math.max(20, 0.075 * s), Math.max(16, 0.065 * s), '#ffffff')
  }
}
