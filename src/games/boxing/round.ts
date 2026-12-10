import { buildChart, COUNT_IN, LEVELS, type Level } from './levels'
import { hintFor, MOVES, type MoveId } from './moves'

export type Phase = 'guard' | 'lesson' | 'play' | 'done'
export type Verdict = 'perfect' | 'good' | 'close' | 'miss'

/** A move this close to the beat, in seconds, is perfect... */
export const PERFECT = 0.11
/** ...and this close still counts. */
export const GOOD = 0.24
/** A pad waits this much longer for a move the camera reports late. */
const GRACE = 0.15
/** Correct tries needed to finish a lesson. */
export const TRIES = 2
/** Moves just after a lesson opens are left over from the one before. */
const LESSON_SETTLE = 0.6
export const LEARNED_PAUSE = 1.4
const GUARD_HOLD = 0.6
const POINTS: Record<Verdict, number> = { perfect: 100, good: 70, close: 30, miss: 0 }

export interface Cue {
  move: MoveId
  /** Seconds into the song when it must be hit. */
  at: number
  verdict: Verdict | null
  /** The right hand threw the wrong punch. Scores a little if nothing better comes. */
  close: boolean
}

export interface Attempt {
  move: MoveId
  /** How long before the end of this update it happened, in seconds. */
  age: number
}

export interface Input {
  attempts: Attempt[]
  /** Both gloves are up. */
  guard: boolean
}

export type RoundEvent =
  | { type: 'guard' }
  | { type: 'lesson'; move: MoveId }
  | { type: 'try'; move: MoveId; ok: boolean }
  | { type: 'learned'; move: MoveId }
  /** 3, 2, 1, then 0 for go. `resume` is the countdown after a pause. */
  | { type: 'count'; n: number; resume: boolean }
  | { type: 'verdict'; cue: Cue }
  | { type: 'hint'; text: string }
  | { type: 'swing'; move: MoveId }
  | { type: 'done' }

/** Something that happened at a moment, for drawing. Times are `Round.time`. */
export interface Moment<T> {
  at: number
  value: T
}

export interface RoundOptions {
  lessons: boolean
  /** Wait for the gloves to come up before starting. */
  guard: boolean
}

/** One level: the lesson, then the song. Knows nothing about the camera or the screen. */
export class Round {
  readonly level: Level
  readonly index: number
  /** Seconds per beat. */
  readonly beat: number
  /** Seconds a pad is on its way. */
  readonly approach: number
  readonly cues: Cue[]
  /** Song time when the level is over. */
  readonly end: number
  readonly lessons: MoveId[]

  phase: Phase
  /** Seconds since the round began, never paused by a resume countdown. For animation. */
  time = 0
  /** Seconds since the count-in began. */
  song = 0
  /** Seconds left in a countdown after a pause. */
  hold = 0
  lessonIndex = 0
  lessonAt = 0
  tries = 0
  learnedAt: number | null = null
  guardFor = 0
  score = 0
  combo = 0
  bestCombo = 0
  counts: Record<Verdict, number> = { perfect: 0, good: 0, close: 0, miss: 0 }
  /** Judged pads, newest last. */
  flashes: Moment<Cue>[] = []
  /** Every move seen, newest last. */
  swings: Moment<MoveId>[] = []
  hint: Moment<string> | null = null

  private events: RoundEvent[] = []

  constructor(index: number, options: RoundOptions) {
    this.index = index
    this.level = LEVELS[index]
    this.beat = 60 / this.level.bpm
    this.approach = this.level.approachBeats * this.beat
    this.cues = buildChart(this.level).map((cue) => ({ move: cue.move, at: cue.beat * this.beat, verdict: null, close: false }))
    this.end = this.cues[this.cues.length - 1].at + 2 * this.beat
    this.lessons = options.lessons ? [...this.level.teach] : []
    this.phase = options.guard ? 'guard' : this.lessons.length ? 'lesson' : 'play'
  }

  get lessonMove(): MoveId | null {
    return this.phase === 'lesson' ? this.lessons[this.lessonIndex] : null
  }

  /** Share of the song played, 0 to 1. */
  get progress(): number {
    return this.phase === 'done' ? 1 : this.phase === 'play' ? Math.min(1, this.song / this.end) : 0
  }

  /** Counts in again before the song goes on, after a pause. */
  holdFor(seconds: number): void {
    // A hair over, so the first number is announced too.
    if (this.phase === 'play') this.hold = seconds + 0.001
  }

  /** Moves on from the lesson being shown, as if it was learned. */
  skipLesson(): void {
    if (this.phase === 'lesson') this.nextLesson()
  }

  update(dt: number, input: Input): RoundEvent[] {
    this.events = []
    this.time += dt
    for (const attempt of input.attempts) {
      this.swings.push({ at: this.time - attempt.age, value: attempt.move })
      this.events.push({ type: 'swing', move: attempt.move })
    }
    this.swings = this.swings.filter((s) => this.time - s.at < 1.5)
    this.flashes = this.flashes.filter((f) => this.time - f.at < 1.5)

    switch (this.phase) {
      case 'guard':
        this.guardFor = input.guard ? this.guardFor + dt : Math.max(0, this.guardFor - dt)
        if (this.guardFor >= GUARD_HOLD) {
          this.events.push({ type: 'guard' })
          this.startLessons()
        }
        break
      case 'lesson':
        this.lesson(input.attempts)
        break
      case 'play':
        this.play(dt, input.attempts)
        break
      case 'done':
        break
    }
    return this.events
  }

  private startLessons(): void {
    if (!this.lessons.length) {
      this.phase = 'play'
      return
    }
    this.phase = 'lesson'
    this.lessonIndex = -1
    this.nextLesson()
  }

  private nextLesson(): void {
    this.lessonIndex += 1
    this.tries = 0
    this.learnedAt = null
    this.hint = null
    this.lessonAt = this.time
    if (this.lessonIndex >= this.lessons.length) {
      this.phase = 'play'
      return
    }
    this.phase = 'lesson'
    this.events.push({ type: 'lesson', move: this.lessons[this.lessonIndex] })
  }

  private lesson(attempts: Attempt[]): void {
    const want = this.lessons[this.lessonIndex]
    if (this.learnedAt !== null) {
      if (this.time - this.learnedAt >= LEARNED_PAUSE) this.nextLesson()
      return
    }
    for (const attempt of attempts) {
      if (this.time - attempt.age - this.lessonAt < LESSON_SETTLE) continue
      const ok = attempt.move === want
      this.events.push({ type: 'try', move: attempt.move, ok })
      if (!ok) {
        this.hint = { at: this.time, value: hintFor(want, attempt.move) }
        continue
      }
      this.hint = null
      this.tries += 1
      if (this.tries >= TRIES) {
        this.learnedAt = this.time
        this.events.push({ type: 'learned', move: want })
        return
      }
    }
  }

  private play(dt: number, attempts: Attempt[]): void {
    if (this.hold > 0) {
      const before = Math.ceil(this.hold)
      this.hold = Math.max(0, this.hold - dt)
      if (Math.ceil(this.hold) !== before) this.events.push({ type: 'count', n: Math.ceil(this.hold), resume: true })
      return
    }
    const before = this.song
    this.song += dt
    // The count-in: 3, 2, 1, go.
    for (let beat = 0; beat < COUNT_IN; beat++) {
      const at = beat * this.beat
      if (before <= at && this.song > at) this.events.push({ type: 'count', n: COUNT_IN - 1 - beat, resume: false })
    }
    for (const attempt of attempts) this.attempt(attempt.move, this.song - attempt.age)
    for (const cue of this.cues) {
      if (cue.verdict === null && this.song > cue.at + GOOD + GRACE) this.judge(cue, cue.close ? 'close' : 'miss')
    }
    if (this.song >= this.end && this.cues.every((cue) => cue.verdict !== null)) {
      this.phase = 'done'
      this.events.push({ type: 'done' })
    }
  }

  private attempt(move: MoveId, at: number): void {
    const nearest = (cues: Cue[]) => cues.sort((a, b) => Math.abs(a.at - at) - Math.abs(b.at - at))[0]
    const open = this.cues.filter((cue) => cue.verdict === null && Math.abs(cue.at - at) <= GOOD)
    const exact = nearest(open.filter((cue) => cue.move === move))
    if (exact) {
      this.judge(exact, Math.abs(exact.at - at) <= PERFECT ? 'perfect' : 'good')
      return
    }
    const { hand } = MOVES[move]
    const sameHand = nearest(open.filter((cue) => hand !== null && MOVES[cue.move].hand === hand))
    if (sameHand) sameHand.close = true
    const other = sameHand ?? nearest(open)
    if (!other) return
    const text = hintFor(other.move, move)
    this.hint = { at: this.time, value: text }
    this.events.push({ type: 'hint', text })
  }

  private judge(cue: Cue, verdict: Verdict): void {
    cue.verdict = verdict
    if (verdict === 'perfect' || verdict === 'good') {
      this.combo += 1
      this.bestCombo = Math.max(this.bestCombo, this.combo)
    } else {
      this.combo = 0
    }
    this.counts[verdict] += 1
    this.score += Math.round(POINTS[verdict] * (1 + Math.min(this.combo, 20) * 0.05))
    this.flashes.push({ at: this.time, value: cue })
    this.events.push({ type: 'verdict', cue })
  }
}

export interface Summary {
  stars: number
  accuracy: number
  passed: boolean
  title: string
  comment: string
}

/** Hits weighted by how good they were, 0 to 1. */
export function summarize(round: Round): Summary {
  const { perfect, good, close } = round.counts
  const accuracy = (perfect + good * 0.75 + close * 0.35) / round.cues.length
  const stars = accuracy >= 0.85 ? 3 : accuracy >= 0.65 ? 2 : accuracy >= 0.45 ? 1 : 0
  const [title, comment] =
    stars === 3 ? ['Knockout!', 'Sharp, on time, every round.']
    : stars === 2 ? ['Great round', 'Strong work. Chase the perfect hits for three stars.']
    : stars === 1 ? ['Round won', 'You made it through. Watch the pads and punch on the beat.']
    : ['Keep training', 'Win at least one star to unlock the next level. Watch the colour and the side.']
  return { stars, accuracy, passed: stars >= 1, title, comment }
}
