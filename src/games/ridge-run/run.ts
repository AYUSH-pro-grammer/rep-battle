import type { Lane } from './moves'

export type Kind = 'hurdle' | 'beam' | 'block'
/** One cell per lane, left to right. Null is a free lane. */
export type Cells = [Kind | null, Kind | null, Kind | null]

export interface Row {
  id: number
  /** Metres from the start. */
  at: number
  cells: Cells
  /** The player has reached it. */
  done: boolean
  hit: boolean
}

export interface Orb {
  id: number
  at: number
  lane: Lane
  taken: boolean
}

export interface Input {
  lane: Lane
  jump: boolean
  low: boolean
}

export type RunEvent = 'lane' | 'jump' | 'squat' | 'land' | 'orb' | 'clear' | 'hit' | 'over'

export type Cue = { move: 'jump' | 'squat' | 'left' | 'right'; soon: number } | null

export const LIVES = 3
/** Metres per second. */
const START_SPEED = 7
const TOP_SPEED = 13
const SPEED_UP = 0.045
/** Seconds of air, and the height reached, in metres. A long, high jump forgives a late body. */
export const JUMP_TIME = 0.9
export const JUMP_HEIGHT = 1.25
/** Feet must be this high when a hurdle reaches you. The bar itself is at 0.7. */
const HURDLE_CLEAR = 0.42
/** Even a short squat keeps you low this long. */
const MIN_LOW = 0.65
/** Seconds you can't be hit again after a hit. */
const SAFE = 1.4
/** How far ahead rows are made, in metres. */
export const AHEAD = 110
/** Quiet start, in metres. */
const FIRST_ROW = 30
/** Half the width of a lane that the player takes up, in lanes. */
const BODY = 0.55

const SCORE_PER_ORB = 10

/** A small seeded random generator, so runs can be tested. */
function random(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const LANES: Lane[] = [-1, 0, 1]
const cell = (cells: Cells, lane: Lane) => cells[lane + 1]

/** The first rows teach one move each. */
const INTRO: Cells[] = [
  [null, 'block', null],
  ['hurdle', 'hurdle', 'hurdle'],
  ['beam', 'beam', 'beam'],
  ['block', null, 'block'],
]

export class Run {
  t = 0
  /** Metres run. */
  d = 0
  speed = START_SPEED
  lives = LIVES
  orbs = 0
  jumps = 0
  squats = 0
  moves = 0
  cleared = 0
  over = false

  lane: Lane
  /** Where the player is between lanes, in lanes. */
  x: number
  jumpAt = -Infinity
  hitAt = -Infinity
  rows: Row[] = []
  orbList: Orb[] = []

  private lowHeld = false
  private lowUntil = -Infinity
  private nextAt = FIRST_ROW
  private made = 0
  private ids = 0
  private rand: () => number

  constructor(lane: Lane = 0, seed = Date.now()) {
    this.lane = lane
    this.x = lane
    this.rand = random(seed)
    this.fill()
  }

  get score(): number {
    return Math.floor(this.d) + this.orbs * SCORE_PER_ORB
  }

  /** How high the feet are, in metres. */
  get air(): number {
    const p = (this.t - this.jumpAt) / JUMP_TIME
    return p > 0 && p < 1 ? 4 * JUMP_HEIGHT * p * (1 - p) : 0
  }

  get low(): boolean {
    return this.lowHeld || this.t < this.lowUntil
  }

  /** 0 to 1, how hard the run has become. */
  get level(): number {
    return Math.min(1, this.t / 150)
  }

  step(dt: number, input: Input): RunEvent[] {
    if (this.over) return []
    const events: RunEvent[] = []
    const wasAir = this.air > 0
    this.t += dt
    // A hit slows you down for a moment.
    const stumble = Math.min(1, (this.t - this.hitAt) / 1.2)
    this.speed = Math.min(TOP_SPEED, START_SPEED + SPEED_UP * this.t) * (0.55 + 0.45 * stumble)
    this.d += this.speed * dt

    if (input.lane !== this.lane) {
      this.lane = input.lane
      this.moves += 1
      events.push('lane')
    }
    this.x += (this.lane - this.x) * (1 - Math.exp(-dt / 0.085))

    if (wasAir && this.air === 0) events.push('land')
    if (input.jump && this.air === 0) {
      this.jumpAt = this.t - 1e-6
      this.lowUntil = -Infinity
      this.jumps += 1
      events.push('jump')
    }
    if (input.low && !this.lowHeld && this.air === 0) {
      this.lowUntil = this.t + MIN_LOW
      this.squats += 1
      events.push('squat')
    }
    this.lowHeld = input.low && this.air === 0 && (this.lowHeld || events.includes('squat'))

    for (const row of this.rows) {
      if (row.done || row.at > this.d) continue
      row.done = true
      let hit = false
      for (const lane of LANES) {
        const kind = cell(row.cells, lane)
        if (!kind || Math.abs(this.x - lane) >= BODY) continue
        if (kind === 'block' || (kind === 'hurdle' && this.air < HURDLE_CLEAR) || (kind === 'beam' && !this.low)) hit = true
      }
      if (hit && this.t - this.hitAt >= SAFE) {
        row.hit = true
        this.hitAt = this.t
        this.lives -= 1
        events.push('hit')
        if (this.lives <= 0) {
          this.over = true
          events.push('over')
          return events
        }
      } else if (!hit) {
        this.cleared += 1
        events.push('clear')
      }
    }

    for (const orb of this.orbList) {
      if (orb.taken || orb.at > this.d + 0.3 || orb.at < this.d - 0.6) continue
      if (Math.abs(this.x - orb.lane) < 0.45 && this.air < 1) {
        orb.taken = true
        this.orbs += 1
        events.push('orb')
      }
    }

    this.rows = this.rows.filter((r) => r.at > this.d - 12)
    this.orbList = this.orbList.filter((o) => o.at > this.d - 6)
    this.fill()
    return events
  }

  /** What to do about the next row in your lane, if anything. */
  cue(): Cue {
    const row = this.rows.find((r) => !r.done)
    if (!row) return null
    const seconds = (row.at - this.d) / this.speed
    if (seconds > 1.8) return null
    const soon = 1 - seconds / 1.8
    const here = cell(row.cells, this.lane)
    if (here === 'hurdle') return { move: 'jump', soon }
    if (here === 'beam') return { move: 'squat', soon }
    if (here !== 'block') return null
    // Go to the nearest lane that is not blocked.
    const free = LANES.filter((l) => cell(row.cells, l) !== 'block').sort(
      (a, b) => Math.abs(a - this.lane) - Math.abs(b - this.lane) || a - b,
    )
    if (!free.length) return null
    return { move: free[0] < this.lane ? 'left' : 'right', soon }
  }

  private fill(): void {
    while (this.nextAt < this.d + AHEAD) {
      const cells = this.made < INTRO.length ? INTRO[this.made] : this.pattern()
      const gapStart = this.rows.at(-1)?.at ?? this.d
      this.addOrbs(gapStart, this.nextAt, cells)
      this.rows.push({ id: this.ids++, at: this.nextAt, cells, done: false, hit: false })
      this.made += 1
      // Time to get ready for the next row, shorter as the run goes on.
      const level = Math.min(1, this.nextAt / 1400)
      let seconds = 2.4 - 1.0 * level + this.rand() * 0.5
      if (cells.includes('hurdle') || cells.includes('beam')) seconds += 0.35
      if (this.made <= INTRO.length) seconds += 0.8
      const speed = Math.min(TOP_SPEED, START_SPEED + SPEED_UP * (this.nextAt / ((START_SPEED + TOP_SPEED) / 2)))
      this.nextAt += seconds * speed
    }
  }

  private pattern(): Cells {
    const level = Math.min(1, this.nextAt / 1400)
    const options: [number, () => Cells][] = [
      [3, () => this.blocks(1)],
      [level > 0.1 ? 2.5 : 1, () => this.blocks(2)],
      [2, () => ['hurdle', 'hurdle', 'hurdle']],
      [2, () => ['beam', 'beam', 'beam']],
      [level > 0.25 ? 2 : 0, () => this.mixed('hurdle')],
      [level > 0.25 ? 2 : 0, () => this.mixed('beam')],
      [level > 0.5 ? 1.5 : 0, () => this.shuffle(['hurdle', 'beam', 'block'])],
    ]
    const total = options.reduce((s, [w]) => s + w, 0)
    let pick = this.rand() * total
    for (const [w, make] of options) {
      pick -= w
      if (pick < 0) return make()
    }
    return this.blocks(1)
  }

  private blocks(count: 1 | 2): Cells {
    const free = Math.floor(this.rand() * 3)
    if (count === 2) return [0, 1, 2].map((i) => (i === free ? null : 'block')) as Cells
    return [0, 1, 2].map((i) => (i === free ? 'block' : null)) as Cells
  }

  private mixed(kind: 'hurdle' | 'beam'): Cells {
    const wall = Math.floor(this.rand() * 3)
    return [0, 1, 2].map((i) => (i === wall ? 'block' : kind)) as Cells
  }

  private shuffle(cells: Kind[]): Cells {
    const out = [...cells]
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(this.rand() * (i + 1))
      ;[out[i], out[j]] = [out[j], out[i]]
    }
    return out as Cells
  }

  /** A line of orbs before a row, in a lane that gets you through it. */
  private addOrbs(from: number, to: number, cells: Cells): void {
    if (to - from < 14 || this.rand() < 0.3) return
    const open = LANES.filter((l) => cell(cells, l) !== 'block')
    const lane = open[Math.floor(this.rand() * open.length)]
    const count = 4
    const start = from + (to - from) * 0.25
    const step = Math.min(2.6, ((to - from) * 0.5) / count)
    for (let i = 0; i < count; i++) this.orbList.push({ id: this.ids++, at: start + i * step, lane, taken: false })
  }
}
