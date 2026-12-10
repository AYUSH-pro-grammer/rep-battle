import { drawFigure } from './demo'
import { COUNT_IN } from './levels'
import { MOVES, type Kind, type MoveId } from './moves'
import { GOOD, type Cue, type Round, type Verdict } from './round'

export const COLORS = { left: '#ff4b4b', right: '#3d8bff', duck: '#ffd129', ink: '#131a30' }
const VERDICT_COLOR: Record<Verdict, string> = { perfect: '#ffd129', good: '#ffffff', close: '#9fd8ff', miss: '#8d98b8' }
const VERDICT_TEXT: Record<Verdict, string> = { perfect: 'PERFECT', good: 'GOOD', close: 'CLOSE', miss: 'MISS' }
const FIGURE = { left: COLORS.left, right: COLORS.right, body: '#e9ecf5', outline: COLORS.ink }
/** Far pads are 1 / (1 + PERSPECTIVE) of their size at the strike line. */
const PERSPECTIVE = 4
const RING_X = 2.7
const FAR = 1.25
/** The duck bar swings this high, in lanes. */
const BAR_HEIGHT = 0.9

const clamp = (v: number) => Math.max(0, Math.min(1, v))
const laneOf = (move: MoveId) => (MOVES[move].hand === 'left' ? -1 : MOVES[move].hand === 'right' ? 1 : 0)
const colorOf = (move: MoveId) => (MOVES[move].hand === 'left' ? COLORS.left : MOVES[move].hand === 'right' ? COLORS.right : COLORS.duck)

export interface View {
  /** The camera sees the player, or there is no camera. */
  seen: boolean
  /** Playing with the keyboard, so keys are shown on the pads. */
  keys: boolean
}

export class Renderer {
  private canvas: HTMLCanvasElement
  private ctx: CanvasRenderingContext2D
  private back = document.createElement('canvas')
  private w = 1
  private h = 1
  private dpr = 1
  private font = 'sans-serif'
  /** Pixels from the middle to a lane, at the strike line. */
  private lane = 1
  /** Pad radius at the strike line. */
  private pad = 1
  private horizon = 0
  private strike = 0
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
    for (const c of [this.canvas, this.back]) {
      c.width = Math.round(this.w * this.dpr)
      c.height = Math.round(this.h * this.dpr)
    }
    this.lane = Math.min(this.w * 0.21, this.h * 0.32)
    this.pad = Math.min(this.lane * 0.52, this.h * 0.1)
    this.horizon = this.h * 0.3
    this.strike = this.h * 0.72
    this.font = getComputedStyle(document.body).fontFamily
    this.paintBack()
  }

  /** Screen place of a point on the ring. `X` is in lanes, `d` runs 1 (far) to 0 (strike line), `Y` is height in lanes. */
  private at(X: number, d: number, Y = 0): { x: number; y: number; p: number } {
    const p = 1 / (1 + Math.max(-0.22, d) * PERSPECTIVE)
    return { x: this.w / 2 + X * this.lane * p, y: this.horizon + (this.strike - this.horizon) * p - Y * this.lane * p, p }
  }

  private quad(X0: number, X1: number, d0: number, d1: number): void {
    const { ctx } = this
    ctx.beginPath()
    for (const [i, [X, d]] of [[X0, d0], [X1, d0], [X1, d1], [X0, d1]].entries()) {
      const q = this.at(X, d)
      if (i) ctx.lineTo(q.x, q.y)
      else ctx.moveTo(q.x, q.y)
    }
    ctx.closePath()
    ctx.fill()
  }

  /** The arena never changes, so it is painted once per screen size. */
  private paintBack(): void {
    const main = this.ctx
    const ctx = this.back.getContext('2d')!
    this.ctx = ctx
    const { w, h } = this
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0)

    const sky = ctx.createLinearGradient(0, 0, 0, this.horizon + this.lane * 0.3)
    sky.addColorStop(0, '#080c1c')
    sky.addColorStop(1, '#1a2252')
    ctx.fillStyle = sky
    ctx.fillRect(0, 0, w, h)

    // Crowd in the dark, with fixed pseudo-random numbers so it doesn't change on resize.
    let seed = 7
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    const back = this.at(0, FAR).y
    const gap = Math.max(10, this.lane * 0.12)
    for (let row = 0; row < 9; row++) {
      const y = back - gap * (row + 0.8)
      ctx.globalAlpha = 0.5 - row * 0.045
      for (let x = -random() * gap; x < w + gap; x += gap * (0.8 + random() * 0.4)) {
        if (random() < 0.15) continue
        ctx.fillStyle = ['#2d3766', '#3b4579', '#272f58', '#4a3f6a'][Math.floor(random() * 4)]
        ctx.beginPath()
        ctx.arc(x, y, gap * 0.45, Math.PI, 0)
        ctx.fill()
        ctx.beginPath()
        ctx.arc(x, y - gap * 0.55, gap * 0.22, 0, Math.PI * 2)
        ctx.fill()
      }
    }
    ctx.globalAlpha = 1

    // Lights over the ring.
    for (const fx of [0.2, 0.5, 0.8]) {
      const x = w * fx
      const glow = ctx.createRadialGradient(x, 0, 0, x, 0, h * 0.7)
      glow.addColorStop(0, 'rgba(255, 244, 214, 0.16)')
      glow.addColorStop(1, 'rgba(255, 244, 214, 0)')
      ctx.fillStyle = glow
      ctx.fillRect(0, 0, w, h)
    }

    // Apron and canvas.
    ctx.fillStyle = '#0f1736'
    this.quad(-RING_X - 0.5, RING_X + 0.5, -0.22, FAR + 0.08)
    ctx.fillStyle = '#25358a'
    this.quad(-RING_X, RING_X, -0.22, FAR)
    const shine = ctx.createRadialGradient(w / 2, this.strike, 0, w / 2, this.strike, this.lane * 3)
    shine.addColorStop(0, 'rgba(255, 255, 255, 0.12)')
    shine.addColorStop(1, 'rgba(255, 255, 255, 0)')
    ctx.fillStyle = shine
    ctx.fillRect(0, this.horizon, w, h - this.horizon)

    // The track the pads come down.
    ctx.fillStyle = 'rgba(6, 10, 30, 0.35)'
    this.quad(-1.65, 1.65, -0.22, 1.02)
    ctx.fillStyle = 'rgba(255, 255, 255, 0.08)'
    for (const X of [-1.65, 1.65]) this.quad(X - 0.02, X + 0.02, -0.22, 1.02)
    for (const X of [-1, 1]) {
      ctx.fillStyle = X < 0 ? 'rgba(255, 75, 75, 0.1)' : 'rgba(61, 139, 255, 0.12)'
      this.quad(X - 0.55, X + 0.55, -0.22, 1.02)
    }

    // Corner posts: red on your left, blue on your right. Then the ropes.
    const ropes = [0.4, 0.75, 1.1]
    for (const [X, color] of [[-RING_X, COLORS.left], [RING_X, COLORS.right]] as const) {
      const base = this.at(X, FAR)
      const top = this.at(X, FAR, 1.3)
      ctx.fillStyle = '#c9cfdd'
      ctx.fillRect(base.x - 3, top.y, 6, base.y - top.y)
      ctx.fillStyle = color
      ctx.fillRect(base.x - 6, top.y, 12, base.y - top.y)
    }
    ctx.lineCap = 'round'
    for (const [i, Y] of ropes.entries()) {
      ctx.strokeStyle = ['#e64545', '#f4f5fa', '#3478e5'][i]
      const back0 = this.at(-RING_X, FAR, Y)
      const back1 = this.at(RING_X, FAR, Y)
      ctx.lineWidth = Math.max(2, this.lane * 0.025)
      ctx.beginPath()
      ctx.moveTo(back0.x, back0.y)
      ctx.lineTo(back1.x, back1.y)
      ctx.stroke()
      for (const X of [-RING_X, RING_X]) {
        const far = this.at(X, FAR, Y)
        const near = this.at(X, -0.22, Y)
        ctx.lineWidth = Math.max(3, this.lane * 0.05)
        ctx.beginPath()
        ctx.moveTo(far.x, far.y)
        ctx.lineTo(near.x, near.y)
        ctx.stroke()
      }
    }
    this.ctx = main
  }

  draw(round: Round | null, view: View, now: number): void {
    const { ctx } = this
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.drawImage(this.back, 0, 0)
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0)
    if (!round) {
      this.drawTargets(null, now)
      this.drawGloves(null)
      return
    }
    switch (round.phase) {
      case 'guard':
      case 'lesson':
        this.drawCoach(round, view)
        break
      case 'play':
      case 'done':
        this.drawBeatLines(round)
        this.drawTargets(round, round.song)
        this.drawCues(round, view)
        this.drawFlashes(round)
        this.drawGloves(round)
        this.drawCount(round)
        this.drawHint(round)
        break
    }
    if (!view.seen) this.banner('Step back so the camera sees your head, shoulders and both hands')
  }

  // ---- Lessons ----

  private drawCoach(round: Round, view: View): void {
    const { w, h } = this
    const move = round.lessonMove
    const size = Math.min(h * 0.52, w * 0.7)
    // Keep the figure above the lesson card at the bottom.
    const feet = Math.min(h * 0.64, h - 230)
    const t = move ? round.time - round.lessonAt : round.time
    const learned = round.learnedAt !== null
    drawFigure(this.ctx, w / 2, Math.max(size * 1.02, feet), size, learned ? null : move, t, FIGURE)
    if (round.phase === 'guard') {
      this.text('GLOVES UP', w / 2, Math.max(36, h * 0.07), Math.min(52, w * 0.1), '#ffd129')
      return
    }
    if (!move) return
    // The pad the move belongs to, next to the figure, on the side of the hand.
    const side = laneOf(move) || 1
    const r = Math.min(size * 0.16, w * 0.12)
    const x = w / 2 + side * Math.min(size * 0.55, w * 0.36)
    const y = Math.max(size * 1.02, feet) - size * 0.72
    this.drawPad(move, x, y, r, 1, view.keys)
    this.text('THIS PAD', x, y - r * 1.45, Math.max(13, r * 0.32), '#c3cadd')
    if (learned) this.text('GOT IT!', w / 2, Math.max(36, h * 0.07), Math.min(52, w * 0.1), '#ffd129')
  }

  // ---- The song ----

  private progressOf(cueAt: number, song: number, approach: number): number {
    return (cueAt - song) / approach
  }

  private drawBeatLines(round: Round): void {
    const { ctx } = this
    const first = Math.ceil(round.song / round.beat)
    for (let k = first; k * round.beat <= round.song + round.approach; k++) {
      const d = this.progressOf(k * round.beat, round.song, round.approach)
      const a = this.at(-1.65, d)
      const b = this.at(1.65, d)
      const bar = k >= COUNT_IN && (k - COUNT_IN) % 4 === 0
      ctx.strokeStyle = bar ? 'rgba(255, 255, 255, 0.32)' : 'rgba(255, 255, 255, 0.12)'
      ctx.lineWidth = Math.max(1, (bar ? 4 : 2) * a.p)
      ctx.beginPath()
      ctx.moveTo(a.x, a.y)
      ctx.lineTo(b.x, b.y)
      ctx.stroke()
    }
  }

  private pulse(song: number, beat: number): number {
    if (this.calm.matches || song < 0) return 0
    return Math.exp(-(song % beat) / 0.12)
  }

  private drawTargets(round: Round | null, song: number): void {
    const { ctx } = this
    const pulse = round ? this.pulse(song, round.beat) : 0
    for (const X of [-1, 1]) {
      const q = this.at(X, 0)
      const r = this.pad * (1 + pulse * 0.08)
      ctx.lineWidth = Math.max(3, this.pad * 0.1)
      ctx.strokeStyle = 'rgba(8, 12, 30, 0.6)'
      ctx.beginPath()
      ctx.arc(q.x, q.y, r + ctx.lineWidth * 0.5, 0, Math.PI * 2)
      ctx.stroke()
      ctx.strokeStyle = X < 0 ? COLORS.left : COLORS.right
      ctx.globalAlpha = 0.55 + pulse * 0.45
      ctx.beginPath()
      ctx.arc(q.x, q.y, r, 0, Math.PI * 2)
      ctx.stroke()
      ctx.globalAlpha = 1
    }
    // A line to get under when a duck is coming.
    const duck = round?.cues.find((c) => c.move === 'duck' && c.verdict === null && c.at - song < round.approach)
    if (duck) {
      const a = this.at(-1.6, 0, BAR_HEIGHT)
      const b = this.at(1.6, 0, BAR_HEIGHT)
      ctx.save()
      ctx.setLineDash([12, 10])
      ctx.strokeStyle = COLORS.duck
      ctx.lineWidth = 3
      ctx.beginPath()
      ctx.moveTo(a.x, a.y)
      ctx.lineTo(b.x, b.y)
      ctx.stroke()
      ctx.restore()
    }
  }

  private drawCues(round: Round, view: View): void {
    // Far pads first, so near ones cover them.
    const visible = round.cues
      .filter((cue) => cue.verdict === null && cue.at - round.song <= round.approach && round.song - cue.at <= GOOD + 0.15)
      .sort((a, b) => b.at - a.at)
    for (const cue of visible) {
      const d = this.progressOf(cue.at, round.song, round.approach)
      const fadeIn = clamp((1 - d) / 0.12)
      const fadeOut = d < 0 ? clamp(1 + d / 0.12) : 1
      if (cue.move === 'duck') this.drawBar(d, fadeIn * fadeOut, view.keys)
      else {
        const q = this.at(laneOf(cue.move), d)
        this.drawPad(cue.move, q.x, q.y, this.pad * q.p, fadeIn * fadeOut, view.keys, cue)
      }
    }
  }

  /** A focus pad with the sign of its punch. */
  private drawPad(move: MoveId, x: number, y: number, r: number, alpha: number, keys: boolean, cue?: Cue): void {
    const { ctx } = this
    const { kind, label, keyName } = MOVES[move]
    const color = colorOf(move)
    ctx.save()
    ctx.globalAlpha = alpha
    ctx.fillStyle = 'rgba(8, 12, 30, 0.45)'
    ctx.beginPath()
    ctx.ellipse(x, y + r * 0.95, r * 0.9, r * 0.22, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#ffffff'
    ctx.beginPath()
    ctx.arc(x, y, r * 0.72, 0, Math.PI * 2)
    ctx.fill()
    if (cue?.close) {
      ctx.strokeStyle = '#9fd8ff'
      ctx.lineWidth = r * 0.12
      ctx.stroke()
    }
    this.drawSign(kind, x, y, r * 0.62, color, move)
    ctx.restore()
    if (r > 18) {
      ctx.save()
      ctx.globalAlpha = alpha
      this.text(keys ? `${label} · ${keyName}` : label, x, y + r * 1.25 + Math.max(7, r * 0.2), Math.max(11, r * 0.34), color)
      ctx.restore()
    }
  }

  /** The sign inside a pad: a target for straight, a sideways arrow for a hook, an upward one for an uppercut. */
  private drawSign(kind: Kind, x: number, y: number, r: number, color: string, move: MoveId): void {
    const { ctx } = this
    ctx.strokeStyle = color
    ctx.fillStyle = color
    ctx.lineWidth = r * 0.22
    ctx.lineCap = ctx.lineJoin = 'round'
    const head = (tx: number, ty: number, angle: number) => {
      const s = r * 0.42
      ctx.beginPath()
      ctx.moveTo(tx + Math.cos(angle) * s * 0.6, ty + Math.sin(angle) * s * 0.6)
      ctx.lineTo(tx + Math.cos(angle + 2.3) * s, ty + Math.sin(angle + 2.3) * s)
      ctx.lineTo(tx + Math.cos(angle - 2.3) * s, ty + Math.sin(angle - 2.3) * s)
      ctx.closePath()
      ctx.fill()
    }
    switch (kind) {
      case 'straight':
        ctx.beginPath()
        ctx.arc(x, y, r * 0.62, 0, Math.PI * 2)
        ctx.stroke()
        ctx.beginPath()
        ctx.arc(x, y, r * 0.22, 0, Math.PI * 2)
        ctx.fill()
        break
      case 'hook': {
        // Swings in from the hand's own side.
        const dir = MOVES[move].hand === 'left' ? 1 : -1
        ctx.beginPath()
        ctx.ellipse(x, y + r * 0.25, r * 0.7, r * 0.5, 0, dir > 0 ? Math.PI * 1.05 : Math.PI * 1.95, dir > 0 ? Math.PI * 1.75 : Math.PI * 1.25, dir < 0)
        ctx.stroke()
        head(x + dir * r * 0.36, y - r * 0.18, dir > 0 ? 0.55 : Math.PI - 0.55)
        break
      }
      case 'uppercut':
        ctx.beginPath()
        ctx.moveTo(x - r * 0.35, y + r * 0.7)
        ctx.quadraticCurveTo(x - r * 0.1, y + r * 0.1, x + r * 0.05, y - r * 0.35)
        ctx.stroke()
        head(x + r * 0.1, y - r * 0.5, -Math.PI / 2 + 0.2)
        break
      case 'duck':
        ctx.beginPath()
        ctx.moveTo(x - r * 0.6, y - r * 0.45)
        ctx.lineTo(x + r * 0.6, y - r * 0.45)
        ctx.stroke()
        ctx.beginPath()
        ctx.moveTo(x - r * 0.4, y)
        ctx.lineTo(x, y + r * 0.42)
        ctx.lineTo(x + r * 0.4, y)
        ctx.stroke()
        break
    }
  }

  /** The bar to duck under. It swings in at head height across both lanes. */
  private drawBar(d: number, alpha: number, keys: boolean): void {
    const { ctx } = this
    const a = this.at(-1.55, d, BAR_HEIGHT)
    const b = this.at(1.55, d, BAR_HEIGHT)
    const thick = this.pad * 0.55 * a.p
    ctx.save()
    ctx.globalAlpha = alpha
    ctx.fillStyle = 'rgba(8, 12, 30, 0.6)'
    ctx.fillRect(a.x, a.y - thick / 2 + thick * 0.25, b.x - a.x, thick)
    ctx.fillStyle = COLORS.duck
    ctx.beginPath()
    ctx.roundRect(a.x, a.y - thick / 2, b.x - a.x, thick, thick / 2)
    ctx.fill()
    ctx.fillStyle = COLORS.ink
    for (let i = 1; i < 6; i++) {
      const x = a.x + ((b.x - a.x) * i) / 6
      ctx.beginPath()
      ctx.moveTo(x - thick * 0.25, a.y - thick * 0.15)
      ctx.lineTo(x, a.y + thick * 0.15)
      ctx.lineTo(x + thick * 0.25, a.y - thick * 0.15)
      ctx.lineWidth = thick * 0.12
      ctx.strokeStyle = COLORS.ink
      ctx.stroke()
    }
    ctx.restore()
    if (thick > 10) {
      ctx.save()
      ctx.globalAlpha = alpha
      this.text(keys ? 'DUCK · SPACE' : 'DUCK', (a.x + b.x) / 2, a.y - thick * 1.1, Math.max(12, thick * 0.6), COLORS.duck)
      ctx.restore()
    }
  }

  private drawFlashes(round: Round): void {
    const { ctx } = this
    for (const { at, value: cue } of round.flashes) {
      const u = clamp((round.time - at) / 0.8)
      if (u >= 1 || cue.verdict === null) continue
      const verdict = cue.verdict
      const X = laneOf(cue.move)
      const q = this.at(X, 0, cue.move === 'duck' ? BAR_HEIGHT : 0)
      const color = VERDICT_COLOR[verdict]
      if (verdict !== 'miss') {
        ctx.save()
        ctx.globalAlpha = 1 - u
        ctx.strokeStyle = verdict === 'perfect' ? '#ffd129' : colorOf(cue.move)
        ctx.lineWidth = this.pad * 0.18 * (1 - u)
        ctx.beginPath()
        ctx.arc(q.x, q.y, this.pad * (1 + u * 0.9), 0, Math.PI * 2)
        ctx.stroke()
        if (verdict === 'perfect' && !this.calm.matches) {
          ctx.fillStyle = '#ffd129'
          for (let i = 0; i < 10; i++) {
            const a = (i / 10) * Math.PI * 2 + cue.at
            const dist = this.pad * (1.1 + u * 1.4)
            ctx.beginPath()
            ctx.arc(q.x + Math.cos(a) * dist, q.y + Math.sin(a) * dist, this.pad * 0.08 * (1 - u), 0, Math.PI * 2)
            ctx.fill()
          }
        }
        ctx.restore()
      }
      ctx.save()
      ctx.globalAlpha = 1 - u * u
      this.text(VERDICT_TEXT[verdict], q.x, q.y - this.pad * (1.5 + u * 0.6), Math.max(16, this.pad * 0.42), color)
      ctx.restore()
    }
  }

  /** The player's gloves at the bottom. They punch when the player does. */
  private drawGloves(round: Round | null): void {
    const { ctx } = this
    const r = this.pad * 0.85
    for (const hand of ['left', 'right'] as const) {
      const X = hand === 'left' ? -1 : 1
      // Just below the strike rings, always on screen.
      const home = { x: this.w / 2 + X * this.lane * 1.02, y: Math.min(this.h - r * 0.75, this.strike + this.pad * 1.95) }
      let dx = 0
      let dy = 0
      let scale = 1
      const swing = round && [...round.swings].reverse().find((s) => s.value === 'duck' || MOVES[s.value].hand === hand)
      if (swing && round) {
        const u = clamp((round.time - swing.at) / 0.3)
        const out = Math.sin(Math.PI * u)
        switch (MOVES[swing.value].kind) {
          case 'straight':
            dy = -this.pad * 1.7 * out
            scale = 1 - 0.3 * out
            break
          case 'hook':
            dx = -X * this.lane * 0.75 * out
            dy = -this.pad * 1.3 * out
            scale = 1 - 0.2 * out
            break
          case 'uppercut':
            dy = -this.pad * 2.1 * out
            break
          case 'duck':
            dy = this.pad * 0.8 * out
            break
        }
      }
      const x = home.x + dx
      const y = home.y + dy
      const rr = r * scale
      ctx.fillStyle = 'rgba(8, 12, 30, 0.5)'
      ctx.beginPath()
      ctx.arc(x + rr * 0.08, y + rr * 0.12, rr * 1.04, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = hand === 'left' ? COLORS.left : COLORS.right
      ctx.beginPath()
      ctx.ellipse(x, y, rr, rr * 1.08, 0, 0, Math.PI * 2)
      ctx.fill()
      // Thumb and cuff.
      ctx.fillStyle = 'rgba(0, 0, 0, 0.18)'
      ctx.beginPath()
      ctx.ellipse(x - X * rr * 0.55, y + rr * 0.1, rr * 0.32, rr * 0.5, X * 0.4, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = '#f4f5fa'
      ctx.fillRect(x - rr * 0.62, y + rr * 0.72, rr * 1.24, rr * 0.42)
      ctx.fillStyle = 'rgba(255, 255, 255, 0.35)'
      ctx.beginPath()
      ctx.ellipse(x - rr * 0.3, y - rr * 0.45, rr * 0.32, rr * 0.2, -0.5, 0, Math.PI * 2)
      ctx.fill()
    }
  }

  private drawCount(round: Round): void {
    const { w } = this
    const y = this.horizon + (this.strike - this.horizon) * 0.35
    const size = Math.min(140, w * 0.22)
    if (round.hold > 0) {
      this.text(String(Math.ceil(round.hold)), w / 2, y, size, '#ffffff')
      return
    }
    const beat = Math.floor(round.song / round.beat)
    if (beat >= COUNT_IN || round.phase !== 'play') return
    const u = (round.song % round.beat) / round.beat
    const n = COUNT_IN - 1 - beat
    this.text(n === 0 ? 'GO!' : String(n), w / 2, y, size * (1.15 - u * 0.25), n === 0 ? '#ffd129' : '#ffffff')
  }

  private drawHint(round: Round): void {
    if (!round.hint) return
    const u = (round.time - round.hint.at) / 1.6
    if (u >= 1) return
    this.ctx.save()
    this.ctx.globalAlpha = 1 - u * u
    this.text(round.hint.value, this.w / 2, this.strike - this.pad * 2.6, Math.max(14, Math.min(22, this.w * 0.04)), '#ffffff')
    this.ctx.restore()
  }

  private banner(message: string): void {
    const { ctx, w, h } = this
    const size = Math.max(14, Math.min(22, w * 0.04))
    ctx.font = `700 ${size}px ${this.font}`
    const width = Math.min(w - 32, ctx.measureText(message).width + 40)
    const y = h * 0.42
    ctx.fillStyle = 'rgba(140, 20, 32, 0.92)'
    ctx.beginPath()
    ctx.roundRect(w / 2 - width / 2, y - size * 1.2, width, size * 2.4, 8)
    ctx.fill()
    this.text(message, w / 2, y, size, '#ffffff', w - 64)
  }

  private text(value: string, x: number, y: number, size: number, color: string, maxWidth?: number): void {
    const { ctx } = this
    ctx.save()
    ctx.font = `800 ${size}px ${this.font}`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.lineJoin = 'round'
    ctx.lineWidth = size * 0.18
    ctx.strokeStyle = COLORS.ink
    ctx.strokeText(value, x, y, maxWidth)
    ctx.fillStyle = color
    ctx.fillText(value, x, y, maxWidth)
    ctx.restore()
  }
}
