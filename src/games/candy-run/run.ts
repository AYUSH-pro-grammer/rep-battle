import { MODES, type Mode, type ModeId } from './modes'
import { flip, POSES, type Pose, type PoseId } from './poses'

/** Metres one step takes you. */
export const STRIDE = 1.2
const MAX_SPEED = 7
/** A wall starts coming at you from this far away. */
export const WALL_START = 18
/** Once the shape is held for a perfect, the wall comes faster. */
const WALL_RUSH = 2.5
/** Steps on red that get you caught, however small. One may be the end of the last stride. */
const RED_STEPS = 2
/** A shape may slip this long without counting as broken. */
const SLIP = 0.5
export const SETTLE_TIME = 1
export const COUNTDOWN = 3
export const CAUGHT_TIME = 1.8
export const RESULT_TIME = 1
export const END_TIME = 1.8
/** The game waits when the player is out of the picture this long. */
const LOST_AFTER = 0.8

/**
 * setup – waiting for the player to stand in the picture
 * run   – the light decides whether to run or freeze
 * wall  – a wall is on its way
 * end   – finished, out of lives or out of time, shown for a moment
 */
export type Phase = 'setup' | 'countdown' | 'run' | 'caught' | 'wall' | 'result' | 'end' | 'done'
export type Light = 'green' | 'fake' | 'turning' | 'red'
export type Verdict = 'perfect' | 'good' | 'splat'
export type Ending = 'finish' | 'lives' | 'time'
export type RunEvent =
  | 'count' | 'go' | 'turn' | 'watch' | 'clear' | 'caught' | 'wall' | Verdict | 'finish' | 'over' | 'done'

export interface PlayerInput {
  /** The whole body is in the picture. */
  present: boolean
  /** Steps since the last update. */
  steps: number
  /** Distance moved since the 'watch' event, in torsos. */
  motion: number
  /** The shape in the next wall is being copied. */
  matched: boolean
}

export interface Wall {
  at: number
  id: PoseId
  pose: Pose
  verdict: Verdict | null
}

export class Run {
  readonly mode: Mode
  readonly walls: Wall[] = []
  phase: Phase = 'setup'
  /** Seconds in the current phase. */
  time = 0
  light: Light = 'green'
  /** Seconds the light has been this way. */
  lightTime = 0
  distance = 0
  speed = 0
  clock: number
  lives: number
  score = 0
  steps = 0
  /** How close the player is to being caught, 0 to 1. */
  wobble = 0
  /** Seconds the current shape has been held. */
  held = 0
  /** Red lights survived and times caught. */
  freezes = 0
  caught = 0
  ending: Ending | null = null
  private lightFor = 0
  private pending = 0
  private slipped = 0
  private lostFor = 0
  private redSteps = 0
  private faked = false
  private events: RunEvent[] = []
  private random: () => number

  constructor(modeId: ModeId, random: () => number = Math.random) {
    this.mode = MODES[modeId]
    this.random = random
    this.clock = this.mode.time
    this.lives = this.mode.lives
    this.buildWalls()
    this.setLight('green')
  }

  /** The next wall that has not been reached. */
  get wall(): Wall | null {
    return this.walls.find((w) => !w.verdict) ?? null
  }

  get lastWall(): Wall | null {
    return this.walls.filter((w) => w.verdict).at(-1) ?? null
  }

  /** On red, after the moment of grace. */
  get watching(): boolean {
    return this.phase === 'run' && this.light === 'red' && this.lightTime >= this.mode.grace
  }

  get progress(): number {
    return Math.min(1, this.distance / this.mode.length)
  }

  /** Goes back to the start position without losing anything, after a pause. */
  hold(): void {
    if (this.phase === 'end' || this.phase === 'done') return
    if (this.phase === 'wall') this.distance = this.wall!.at - WALL_START
    this.stopMoving()
    this.setLight('green')
    this.enter('setup')
  }

  update(dt: number, input: PlayerInput): RunEvent[] {
    this.events = []
    this.time += dt
    this.lostFor = input.present ? 0 : this.lostFor + dt
    const playing = this.phase === 'run' || this.phase === 'wall' || this.phase === 'countdown'
    if (playing && this.lostFor > LOST_AFTER) this.hold()

    switch (this.phase) {
      case 'setup':
        if (!input.present) this.time = 0
        else if (this.time >= SETTLE_TIME) {
          this.enter('countdown')
          this.events.push('count')
        }
        break
      case 'countdown':
        if (this.time >= COUNTDOWN) {
          this.enter('run')
          this.events.push('go')
        } else if (Math.floor(this.time) > Math.floor(this.time - dt)) this.events.push('count')
        break
      case 'run':
        this.updateRun(dt, input)
        break
      case 'caught':
        if (this.time >= CAUGHT_TIME) this.carryOn()
        break
      case 'wall':
        this.updateWall(dt, input)
        break
      case 'result':
        if (this.time >= RESULT_TIME) this.carryOn()
        break
      case 'end':
        if (this.time >= END_TIME) {
          this.enter('done')
          this.events.push('done')
        }
        break
      case 'done':
        break
    }
    if (this.phase === 'run' || this.phase === 'wall') {
      this.clock = Math.max(0, this.clock - dt)
      if (this.clock === 0) this.end('time')
    }
    return this.events
  }

  private updateRun(dt: number, input: PlayerInput): void {
    const { mode } = this
    this.lightTime += dt
    if (this.light === 'red') {
      this.stopMoving()
      if (!this.watching) return
      if (this.lightTime - dt < mode.grace) {
        // The input still describes the moment before anybody was watching.
        this.events.push('watch')
        return
      }
      this.redSteps += input.steps
      this.wobble = Math.min(1, Math.max(input.motion / mode.wobble, this.redSteps / RED_STEPS))
      if (this.wobble >= 1) this.catchPlayer()
      else if (this.lightTime >= this.lightFor) {
        this.freezes += 1
        this.award(60)
        this.setLight('green')
        this.events.push('clear')
      }
      return
    }

    this.steps += input.steps
    this.pending = Math.min(this.pending + input.steps * STRIDE, STRIDE * 3)
    this.speed = Math.min(MAX_SPEED, this.pending * 3.5)
    this.pending = Math.max(0, this.pending - this.speed * dt)
    this.distance += this.speed * dt
    if (this.distance >= mode.length) {
      this.distance = mode.length
      this.end('finish')
      return
    }
    const { wall } = this
    if (wall && this.light === 'green' && this.distance >= wall.at - WALL_START) {
      this.distance = wall.at - WALL_START
      this.stopMoving()
      this.held = this.slipped = 0
      this.enter('wall')
      this.events.push('wall')
      return
    }
    if (this.lightTime < this.lightFor) return
    if (this.light === 'turning') this.setLight('red')
    else if (this.light === 'fake') {
      this.setLight('green')
      this.faked = true
    } else {
      // Never two fakes in a row.
      this.setLight(!this.faked && this.random() < mode.fakes ? 'fake' : 'turning')
      this.faked = false
      this.events.push('turn')
    }
  }

  private updateWall(dt: number, input: PlayerInput): void {
    const { mode } = this
    const wall = this.wall!
    if (input.matched) {
      this.held += dt
      this.slipped = 0
    } else {
      this.slipped += dt
      if (this.slipped > SLIP) this.held = 0
    }
    this.speed = (WALL_START / mode.wallTime) * (this.held >= mode.perfect ? WALL_RUSH : 1)
    this.distance += this.speed * dt
    if (this.distance < wall.at) return
    this.distance = wall.at
    this.speed = 0
    wall.verdict = this.held >= mode.perfect ? 'perfect' : this.held >= mode.hold ? 'good' : 'splat'
    if (wall.verdict === 'splat') this.lives -= 1
    else this.award(wall.verdict === 'perfect' ? 200 : 120)
    this.events.push(wall.verdict)
    this.enter('result')
  }

  private catchPlayer(): void {
    this.caught += 1
    this.lives -= 1
    // Never behind a wall that is already done.
    const floor = this.lastWall?.at ?? 0
    this.distance = Math.max(floor, this.distance - this.mode.sentBack)
    this.enter('caught')
    this.events.push('caught')
  }

  private carryOn(): void {
    if (this.lives <= 0) {
      this.end('lives')
      return
    }
    this.setLight('green')
    this.enter('run')
    this.events.push('go')
  }

  private end(ending: Ending): void {
    this.stopMoving()
    this.ending = ending
    if (ending === 'finish') this.award(300 + this.lives * 100 + Math.floor(this.clock) * 10)
    this.events.push(ending === 'finish' ? 'finish' : 'over')
    this.enter('end')
  }

  private award(points: number): void {
    this.score += Math.round(points * this.mode.points)
  }

  private stopMoving(): void {
    this.speed = 0
    this.pending = 0
  }

  private enter(phase: Phase): void {
    this.phase = phase
    this.time = 0
  }

  private setLight(light: Light): void {
    const { green, red, turn, grace } = this.mode
    const between = ([min, max]: [number, number]) => min + this.random() * (max - min)
    this.light = light
    this.lightTime = 0
    this.wobble = 0
    this.redSteps = 0
    this.lightFor =
      light === 'green' ? between(green)
      : light === 'red' ? grace + between(red)
      : light === 'fake' ? turn * 1.4
      : turn
  }

  private buildWalls(): void {
    const { length, walls, poses } = this.mode
    let bag: PoseId[] = []
    for (let i = 0; i < walls; i++) {
      if (!bag.length) bag = [...poses]
      const previous = this.walls[i - 1]?.id
      const choices = bag.filter((id) => id !== previous)
      const id = choices[Math.floor(this.random() * choices.length)]
      bag.splice(bag.indexOf(id), 1)
      const pose: Pose = POSES[id]
      this.walls.push({
        at: (length * (i + 1)) / (walls + 1),
        id,
        pose: this.random() < 0.5 ? flip(pose) : pose,
        verdict: null,
      })
    }
  }
}

export interface Summary {
  title: string
  comment: string
  copied: number
  perfect: number
}

export function summarize(run: Run): Summary {
  const copied = run.walls.filter((w) => w.verdict && w.verdict !== 'splat').length
  const perfect = run.walls.filter((w) => w.verdict === 'perfect').length
  const lost = run.mode.lives - run.lives
  const left = Math.ceil(run.mode.length - run.distance)
  const [title, comment] =
    run.ending === 'finish'
      ? lost === 0 ? ['Flawless run', 'The bear never saw you move and every wall fit.']
        : run.lives === 1 ? ['Made it, just', 'You crossed the line on your last life.']
        : ['You made it', `You crossed the line with ${run.lives} lives left.`]
    : run.ending === 'time' ? ['Out of time', `${left} metres to go. Take more steps while the light is green.`]
    : run.caught > run.walls.filter((w) => w.verdict === 'splat').length
      ? ['Caught', `${left} metres to go. Stop as soon as the bear starts to turn.`]
    : ['Splat', `${left} metres to go. Get into the shape early and hold it.`]
  return { title, comment, copied, perfect }
}
