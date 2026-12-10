import { describe, expect, it } from 'vitest'
import { buildChart, COUNT_IN, knownMoves, LEVELS } from '../src/games/boxing/levels'
import { hintFor, MOVE_IDS, MOVES, moveFor, type MoveId } from '../src/games/boxing/moves'
import { classify, gloves, MoveDetector, readBody, type Action, type Body, type Vec3 } from '../src/games/boxing/punches'
import { LEARNED_PAUSE, Round, summarize, TRIES, type Attempt, type RoundEvent } from '../src/games/boxing/round'

// ---- A pretend player in front of the camera ----

/** Elbow and wrist relative to the shoulder, in shoulder widths: out from the body, up, towards the camera. */
interface ArmPose {
  elbow: [number, number, number]
  wrist: [number, number, number]
}

const GUARD: ArmPose = { elbow: [0.1, -0.65, 0.53], wrist: [-0.1, -0.1, 0.95] }
const POSES: Record<string, ArmPose> = {
  guard: GUARD,
  straight: { elbow: [-0.05, -0.1, 0.84], wrist: [-0.1, -0.1, 1.558] },
  hookBack: { elbow: [0.75, -0.2, 0.35], wrist: [0.65, 0.05, 1.01] },
  hook: { elbow: [0.2, -0.1, 0.82], wrist: [-0.5, -0.05, 0.78] },
  dip: { elbow: [0.25, -0.8, 0.2], wrist: [0.1, -0.7, 0.89] },
  uppercut: { elbow: [0.1, -0.55, 0.64], wrist: [-0.05, 0.13, 0.81] },
  down: { elbow: [0.15, -0.85, 0], wrist: [0.18, -1.55, 0.1] },
}

const WIDTH = 0.3
const MIDDLE = 0.67
const SHOULDER_Y = 0.65

interface Key {
  t: number
  left?: string
  right?: string
  drop?: number
}

const ease = (u: number) => u * u * (3 - 2 * u)

function seeded(seed: number) {
  return () => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
}

/** Plays a timeline of poses as camera frames and returns what the detector found. */
function perform(keys: Key[], options: { fps?: number; jitter?: number; until?: number } = {}): Action[] {
  const fps = options.fps ?? 30
  const random = seeded(3)
  const noise = () => (random() * 2 - 1) * (options.jitter ?? 0)
  // Fill in each track so every key has a value for it.
  const track = (name: 'left' | 'right' | 'drop') => {
    let value: string | number = name === 'drop' ? 0 : 'guard'
    return keys.map((k) => (value = k[name] ?? value))
  }
  const lefts = track('left') as string[]
  const rights = track('right') as string[]
  const drops = track('drop') as number[]
  const end = options.until ?? keys[keys.length - 1].t + 0.6
  const detector = new MoveDetector()
  const actions: Action[] = []
  for (let t = 0; t <= end; t += 1 / fps) {
    let i = keys.findIndex((k) => k.t > t)
    if (i === -1) i = keys.length
    const a = Math.max(0, i - 1)
    const b = Math.min(keys.length - 1, i)
    const u = b === a ? 1 : ease(Math.min(1, (t - keys[a].t) / (keys[b].t - keys[a].t)))
    const mix = (from: ArmPose, to: ArmPose, part: 'elbow' | 'wrist') =>
      from[part].map((v, j) => v + (to[part][j] - v) * u) as [number, number, number]
    const drop = drops[a] + (drops[b] - drops[a]) * u
    const joints: Body['joints'] = {}
    const shoulderY = SHOULDER_Y - drop * WIDTH
    for (const [side, poses, sign] of [['L', lefts, -1], ['R', rights, 1]] as const) {
      const from = POSES[poses[a]]
      const to = POSES[poses[b]]
      const shoulder: Vec3 = { x: MIDDLE + sign * WIDTH / 2, y: shoulderY, z: 0 }
      const place = ([out, up, fwd]: [number, number, number]): Vec3 => ({
        x: shoulder.x + sign * out * WIDTH + noise(),
        y: shoulder.y + up * WIDTH + noise(),
        z: shoulder.z + fwd * WIDTH + noise(),
      })
      joints[`shoulder${side}`] = { x: shoulder.x + noise(), y: shoulder.y + noise(), z: noise() }
      joints[`elbow${side}`] = place(mix(from, to, 'elbow'))
      joints[`wrist${side}`] = place(mix(from, to, 'wrist'))
    }
    joints.nose = { x: MIDDLE, y: shoulderY + 0.35 * WIDTH, z: 0.1 }
    actions.push(...detector.update({ t, joints }))
  }
  return actions
}

/** Guard, then a punch from `from` through `to` and back, with one arm. */
function punch(hand: 'left' | 'right', to: string, windup?: string, hold = 0.12): Key[] {
  const keys: Key[] = [{ t: 0 }, { t: 1 }]
  let t = 1
  if (windup) keys.push({ t: (t += 0.25), [hand]: windup })
  if (windup && hold) keys.push({ t: (t += hold), [hand]: windup })
  keys.push({ t: (t += 0.18), [hand]: to }, { t: (t += 0.1), [hand]: to }, { t: (t += 0.3), [hand]: 'guard' }, { t: t + 0.6 })
  return keys
}

const movesOf = (actions: Action[]) => actions.map((a) => a.move)

describe('punch detection', () => {
  it.each([
    ['left', 'straight', undefined, 'jab'],
    ['right', 'straight', undefined, 'cross'],
    ['left', 'hook', 'hookBack', 'leftHook'],
    ['right', 'hook', 'hookBack', 'rightHook'],
    ['left', 'uppercut', 'dip', 'leftUppercut'],
    ['right', 'uppercut', 'dip', 'rightUppercut'],
  ] as const)('finds a %s %s, and nothing when the fist comes back', (hand, to, windup, move) => {
    expect(movesOf(perform(punch(hand, to, windup)))).toEqual([move])
  })

  it('finds a hook swung out and round in one go', () => {
    expect(movesOf(perform(punch('left', 'hook', 'hookBack', 0)))).toEqual(['leftHook'])
    expect(movesOf(perform(punch('right', 'uppercut', 'dip', 0)))).toEqual(['rightUppercut'])
  })

  it('times a punch at its furthest point', () => {
    const [action] = perform(punch('left', 'straight'))
    // The fist arrives at 1.18 s.
    expect(action.t).toBeGreaterThan(1.1)
    expect(action.t).toBeLessThan(1.25)
  })

  it('counts a quick one-two and a double jab', () => {
    const oneTwo: Key[] = [
      { t: 0 }, { t: 1 },
      { t: 1.18, left: 'straight' }, { t: 1.45, left: 'guard', right: 'guard' },
      { t: 1.63, right: 'straight' }, { t: 1.9, right: 'guard' }, { t: 2.5 },
    ]
    expect(movesOf(perform(oneTwo))).toEqual(['jab', 'cross'])
    const doubleJab: Key[] = [
      { t: 0 }, { t: 1 },
      { t: 1.18, left: 'straight' }, { t: 1.45, left: 'guard' },
      { t: 1.63, left: 'straight' }, { t: 1.9, left: 'guard' }, { t: 2.5 },
    ]
    expect(movesOf(perform(doubleJab))).toEqual(['jab', 'jab'])
  })

  it('finds a duck, once, and not slow sinking', () => {
    const duck: Key[] = [{ t: 0 }, { t: 1 }, { t: 1.35, drop: 0.7 }, { t: 1.7, drop: 0.7 }, { t: 2.1, drop: 0 }, { t: 3 }]
    expect(movesOf(perform(duck))).toEqual(['duck'])
    const sink: Key[] = [{ t: 0 }, { t: 1 }, { t: 7, drop: 0.7 }, { t: 8 }]
    expect(perform(sink)).toEqual([])
  })

  it('ignores dropping the hands, raising them again and a shaky camera', () => {
    const rest: Key[] = [
      { t: 0 }, { t: 1 }, { t: 1.5, left: 'down', right: 'down' },
      { t: 2.5, left: 'down', right: 'down' }, { t: 3, left: 'guard', right: 'guard' }, { t: 4 },
    ]
    expect(perform(rest)).toEqual([])
    expect(perform([{ t: 0 }, { t: 6 }], { jitter: 0.006 })).toEqual([])
  })

  it('still works at a slow camera rate', () => {
    expect(movesOf(perform(punch('right', 'straight'), { fps: 20 }))).toEqual(['cross'])
    expect(movesOf(perform(punch('left', 'uppercut', 'dip'), { fps: 20 }))).toEqual(['leftUppercut'])
  })

  it('reads direction the right way round for each hand', () => {
    expect(classify('left', { x: 0.7, y: 0, z: 0 })).toBe('hook')
    expect(classify('right', { x: -0.7, y: 0, z: 0 })).toBe('hook')
    expect(classify('left', { x: -0.7, y: 0, z: 0 })).toBeNull()
    expect(classify('right', { x: 0.2, y: 0.1, z: 0.8 })).toBe('straight')
    expect(classify('right', { x: 0, y: 0.7, z: 0.3 })).toBe('uppercut')
    expect(classify('right', { x: 0, y: -0.2, z: -0.8 })).toBeNull()
    expect(classify('right', { x: 0, y: 0, z: 0.2 })).toBeNull()
  })

  it('mirrors the camera so the player’s left is on the left', () => {
    const landmarks = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 1 }))
    landmarks[11] = { x: 0.6, y: 0.4, z: 0, visibility: 1 }
    landmarks[12] = { x: 0.4, y: 0.4, z: 0, visibility: 1 }
    landmarks[15] = { x: 0.65, y: 0.3, z: -0.2, visibility: 1 }
    landmarks[16] = { x: 0.35, y: 0.7, z: 0, visibility: 0.2 }
    const body = readBody(landmarks, 4 / 3, 0)!
    expect(body.joints.shoulderL!.x).toBeLessThan(body.joints.shoulderR!.x)
    expect(body.joints.wristL!.z).toBeGreaterThan(0)
    expect(body.joints.wristR).toBeUndefined()
    expect(gloves(body)).toEqual({ left: true, right: false })
    landmarks[11].visibility = 0.1
    expect(readBody(landmarks, 4 / 3, 0)).toBeNull()
  })
})

// ---- Levels ----

describe('levels', () => {
  it.each(LEVELS.map((level, i) => [level.name, i] as const))('%s only asks for moves already taught', (_, i) => {
    const known = knownMoves(i)
    for (const cue of buildChart(LEVELS[i])) expect(known.has(cue.move)).toBe(true)
  })

  it.each(LEVELS.map((level) => [level.name, level] as const))('%s can be done by a body', (_, level) => {
    const beat = 60 / level.bpm
    const cues = buildChart(level)
    expect(cues.length).toBeGreaterThan(30)
    expect(cues[0].beat).toBeGreaterThanOrEqual(COUNT_IN)
    for (const [i, cue] of cues.entries()) {
      const next = cues[i + 1]
      if (!next) break
      const gap = (next.beat - cue.beat) * beat
      expect(gap).toBeGreaterThan(0.2)
      // One hand needs time to come back before punching again.
      const hand = MOVES[cue.move].hand
      if (hand && MOVES[next.move].hand === hand) expect(gap).toBeGreaterThan(0.45)
      // Getting down and up again takes a moment.
      if (cue.move === 'duck' || next.move === 'duck') expect(gap).toBeGreaterThan(0.5)
    }
  })

  it('teaches every move exactly once, and the first level teaches left and right punches', () => {
    const taught = LEVELS.flatMap((level) => level.teach)
    expect([...taught].sort()).toEqual([...MOVE_IDS].sort())
    expect(LEVELS[0].teach).toEqual(['jab', 'cross'])
  })

  it('gets faster level by level', () => {
    for (let i = 1; i < LEVELS.length; i++) expect(LEVELS[i].bpm).toBeGreaterThan(LEVELS[i - 1].bpm)
  })
})

describe('moves', () => {
  it('finds a move by hand and kind', () => {
    expect(moveFor('left', 'straight')).toBe('jab')
    expect(moveFor('right', 'uppercut')).toBe('rightUppercut')
    expect(moveFor(null, 'duck')).toBe('duck')
  })

  it('has its own key for every move', () => {
    const keys = MOVE_IDS.map((id) => MOVES[id].key)
    expect(new Set(keys).size).toBe(keys.length)
  })

  it('explains what went wrong', () => {
    expect(hintFor('jab', 'cross')).toContain('right hand')
    expect(hintFor('leftHook', 'jab')).toContain('sideways')
    expect(hintFor('rightUppercut', 'cross')).toContain('upward')
    expect(hintFor('duck', 'jab')).toContain('knees')
  })
})

// ---- Rules ----

const STEP = 1 / 60

/** Runs a round for some seconds. `moves` may hand in moves for the update about to happen. */
function run(round: Round, seconds: number, options: { guard?: boolean; moves?: (dt: number) => Attempt[] } = {}): RoundEvent[] {
  const events: RoundEvent[] = []
  for (let t = 0; t < seconds - 1e-9; t += STEP) {
    events.push(...round.update(STEP, { attempts: options.moves?.(STEP) ?? [], guard: options.guard ?? false }))
  }
  return events
}

/** Throws every cue's move exactly on time, or as `pick` says. */
function onTime(round: Round, pick: (move: MoveId) => MoveId | null = (m) => m, late = 0) {
  const done = new Set<number>()
  return (dt: number): Attempt[] =>
    round.cues.flatMap((cue, i) => {
      const next = round.song + dt
      if (done.has(i) || round.phase !== 'play' || next < cue.at + late) return []
      done.add(i)
      const move = pick(cue.move)
      return move ? [{ move, age: next - cue.at - late }] : []
    })
}

describe('a round', () => {
  it('waits for the gloves to come up, then teaches each new move', () => {
    const round = new Round(0, { lessons: true, guard: true })
    expect(round.phase).toBe('guard')
    run(round, 2)
    expect(round.phase).toBe('guard')
    const events = run(round, 0.7, { guard: true })
    expect(events).toContainEqual({ type: 'guard' })
    expect(events).toContainEqual({ type: 'lesson', move: 'jab' })
    expect(round.lessonMove).toBe('jab')
  })

  it('moves on from a lesson only after the move is done right', () => {
    const round = new Round(1, { lessons: true, guard: false })
    run(round, 0.1)
    expect(round.lessonMove).toBe('leftUppercut')
    run(round, 1)
    // The wrong move gets a hint, and doesn't count.
    let events = run(round, STEP, { moves: () => [{ move: 'jab', age: 0 }] })
    expect(events).toContainEqual({ type: 'try', move: 'jab', ok: false })
    expect(round.hint?.value).toContain('upward')
    expect(round.tries).toBe(0)
    for (let i = 0; i < TRIES; i++) {
      events = run(round, STEP, { moves: () => [{ move: 'leftUppercut', age: 0 }] })
      run(round, 0.3)
    }
    expect(events).toContainEqual({ type: 'learned', move: 'leftUppercut' })
    expect(round.lessonMove).toBe('leftUppercut')
    events = run(round, LEARNED_PAUSE + 0.1)
    expect(events).toContainEqual({ type: 'lesson', move: 'rightUppercut' })
    round.skipLesson()
    expect(round.phase).toBe('play')
  })

  it('ignores a move left over from the lesson before', () => {
    const round = new Round(0, { lessons: true, guard: false })
    run(round, 0.1, { moves: () => [{ move: 'jab', age: 0 }] })
    expect(round.tries).toBe(0)
  })

  it('counts in, then scores a perfect song', () => {
    const round = new Round(0, { lessons: false, guard: false })
    expect(round.phase).toBe('play')
    const events = run(round, round.end + 1, { moves: onTime(round) })
    const counts = events.filter((e) => e.type === 'count').map((e) => (e as { n: number }).n)
    expect(counts).toEqual([3, 2, 1, 0])
    expect(round.phase).toBe('done')
    expect(events.filter((e) => e.type === 'done')).toHaveLength(1)
    expect(round.counts.perfect).toBe(round.cues.length)
    expect(round.bestCombo).toBe(round.cues.length)
    expect(summarize(round)).toMatchObject({ stars: 3, passed: true })
  })

  it('misses every pad when nothing is thrown', () => {
    const round = new Round(2, { lessons: false, guard: false })
    run(round, round.end + 1)
    expect(round.counts.miss).toBe(round.cues.length)
    expect(round.score).toBe(0)
    expect(summarize(round)).toMatchObject({ stars: 0, passed: false })
  })

  it('gives part marks for the right hand with the wrong punch, and none for the wrong hand', () => {
    const swapKind = new Round(2, { lessons: false, guard: false })
    const kindOf: Record<MoveId, MoveId> = {
      jab: 'leftHook', leftHook: 'jab', leftUppercut: 'jab',
      cross: 'rightHook', rightHook: 'cross', rightUppercut: 'cross', duck: 'duck',
    }
    run(swapKind, swapKind.end + 1, { moves: onTime(swapKind, (m) => kindOf[m]) })
    expect(swapKind.counts.close).toBe(swapKind.cues.length)
    expect(swapKind.combo).toBe(0)

    const swapHand = new Round(0, { lessons: false, guard: false })
    const events = run(swapHand, swapHand.end + 1, { moves: onTime(swapHand, (m) => (m === 'jab' ? 'cross' : 'jab')) })
    expect(swapHand.counts.miss).toBe(swapHand.cues.length)
    expect(events).toContainEqual({ type: 'hint', text: 'That was your right hand. Use your left.' })
  })

  it('judges by when a move happened, even when the camera reports it late', () => {
    const round = new Round(0, { lessons: false, guard: false })
    // Every move lands 0.08 s late, and is reported 0.3 s after that.
    const moves = onTime(round, (m) => m, 0.3)
    run(round, round.end + 1, { moves: (dt) => moves(dt).map((a) => ({ ...a, age: a.age + 0.3 - 0.08 })) })
    expect(round.counts.perfect).toBe(round.cues.length)
  })

  it('counts down again after a pause, with the song held still', () => {
    const round = new Round(0, { lessons: false, guard: false })
    run(round, 5)
    const song = round.song
    round.holdFor(3)
    const events = run(round, 2.9)
    expect(round.song).toBe(song)
    expect(events.filter((e) => e.type === 'count')).toEqual([
      { type: 'count', n: 3, resume: true },
      { type: 'count', n: 2, resume: true },
      { type: 'count', n: 1, resume: true },
    ])
    run(round, 0.3)
    expect(round.song).toBeGreaterThan(song)
  })
})
