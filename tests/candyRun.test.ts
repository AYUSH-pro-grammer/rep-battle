import { describe, expect, it } from 'vitest'
import type { Landmark } from '../src/engine/types'
import { matchLimbs, MotionMeter, readBody, StepCounter, type Body } from '../src/games/candy-run/body'
import { MODES, type ModeId } from '../src/games/candy-run/modes'
import { flip, LIMBS, poseJoints, POSES, type Joint, type Point, type Pose } from '../src/games/candy-run/poses'
import { COUNTDOWN, Run, summarize, WALL_START, type PlayerInput, type RunEvent } from '../src/games/candy-run/run'

const modeIds = Object.keys(MODES) as ModeId[]
const DT = 1 / 60
const NEUTRAL: Pose = { name: 'Standing', armL: [10, 5], armR: [10, 5], legL: [4, 4], legR: [4, 4] }

function seeded(seed: number) {
  return () => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
}

const body = (joints: Record<Joint, Point>, t = 0): Body => ({ t, joints, torso: 0.3, headroom: true })
const copies = (player: Pose, target: Pose, tolerance: number) =>
  matchLimbs(body(poseJoints(player)), target, tolerance).size === LIMBS.length

describe('shapes', () => {
  it.each(modeIds)('%s: every shape matches itself and nothing else', (id) => {
    const { poses, tolerance } = MODES[id]
    const all = poses.flatMap((p) => [POSES[p], flip(POSES[p])])
    for (const target of all) {
      expect(copies(target, target, tolerance)).toBe(true)
      expect(copies(NEUTRAL, target, tolerance), target.name).toBe(false)
      for (const other of all) {
        if (other.name !== target.name) expect(copies(other, target, tolerance), `${other.name} as ${target.name}`).toBe(false)
      }
    }
  })

  it('tells left from right', () => {
    for (const pose of [POSES.disco, POSES.teapot, POSES.joy, POSES.flamingo, POSES.tree]) {
      expect(copies(flip(pose), pose, MODES.normal.tolerance), pose.name).toBe(false)
    }
  })

  it('forgives a missing foot but not a missing hand', () => {
    const { footL: _foot, ...noFoot } = poseJoints(POSES.tree)
    const { handL: _hand, ...noHand } = poseJoints(POSES.tree)
    expect(matchLimbs({ ...body(poseJoints(POSES.tree)), joints: noFoot }, POSES.tree, 26).size).toBe(LIMBS.length)
    expect(matchLimbs({ ...body(poseJoints(POSES.tree)), joints: noHand }, POSES.tree, 26).size).toBeLessThan(LIMBS.length)
  })
})

describe('reading the camera', () => {
  const INDEX: Record<Joint, number> = {
    shoulderL: 11, shoulderR: 12, elbowL: 13, elbowR: 14, handL: 15, handR: 16,
    hipL: 23, hipR: 24, kneeL: 25, kneeR: 26, footL: 27, footR: 28,
  }
  /** What the camera sees: not mirrored, y down, x squeezed by the aspect ratio. */
  function film(pose: Pose, aspect: number): Landmark[] {
    const landmarks = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.25, visibility: 1 }))
    for (const [name, p] of Object.entries(poseJoints(pose)) as [Joint, Point][]) {
      landmarks[INDEX[name]] = { x: 0.5 - (p.x * 0.6) / aspect, y: 0.9 - p.y * 0.6, visibility: 1 }
    }
    return landmarks
  }

  it('works like a mirror, at any picture shape', () => {
    for (const aspect of [4 / 3, 16 / 9, 9 / 16]) {
      const seen = readBody(film(POSES.teapot, aspect), aspect, 0)!
      expect(matchLimbs(seen, POSES.teapot, 5).size).toBe(LIMBS.length)
      expect(matchLimbs(seen, flip(POSES.teapot), 26).size).toBeLessThan(LIMBS.length)
    }
  })

  it('needs shoulders, hips and knees', () => {
    const landmarks = film(NEUTRAL, 4 / 3)
    landmarks[INDEX.kneeL].visibility = 0.1
    expect(readBody(landmarks, 4 / 3, 0)).toBeNull()
    expect(readBody(null, 4 / 3, 0)).toBeNull()
  })
})

/** Running on the spot: each knee and foot goes up in turn. */
function running(t: number, stepsPerSecond: number, lift = 0.1, tilt = 0): Body {
  const joints = poseJoints(NEUTRAL)
  const swing = Math.sin(t * stepsPerSecond * Math.PI)
  const raise = (name: Joint, by: number) => (joints[name] = { x: joints[name].x, y: joints[name].y + by })
  raise('kneeL', Math.max(0, swing) * lift * 0.5 + tilt)
  raise('footL', Math.max(0, swing) * lift + tilt)
  raise('kneeR', Math.max(0, -swing) * lift * 0.5)
  raise('footR', Math.max(0, -swing) * lift)
  return body(joints, t)
}

describe('steps', () => {
  const count = (fps: number, pace: number, lift?: number, tilt?: number) => {
    const counter = new StepCounter()
    let steps = 0
    for (let i = 0; i < fps * 10; i++) steps += counter.update(running(i / fps, pace, lift, tilt))
    return steps
  }

  it.each([[30, 2], [30, 3], [30, 4], [15, 3]])('at %i pictures a second counts %i steps a second', (fps, pace) => {
    expect(count(fps, pace)).toBeGreaterThanOrEqual(pace * 10 - 2)
    expect(count(fps, pace)).toBeLessThanOrEqual(pace * 10 + 1)
  })

  it('still counts with a tilted camera', () => expect(count(30, 3, 0.1, 0.08)).toBeGreaterThanOrEqual(26))
  it('ignores small shuffles', () => expect(count(30, 3, 0.02)).toBe(0))
})

describe('standing still', () => {
  const noise = seeded(5)
  const still = (t: number, jitter: number) => {
    const joints = poseJoints(NEUTRAL)
    for (const p of Object.values(joints)) {
      p.x += (noise() - 0.5) * jitter
      p.y += (noise() - 0.5) * jitter
    }
    return body(joints, t)
  }

  it('camera noise never gets anybody caught, even on hard', () => {
    const meter = new MotionMeter()
    for (let i = 0; i < 300; i++) expect(meter.update(still(i / 30, 0.02))).toBeLessThan(MODES.hard.wobble * 0.5)
  })

  it('one jumping joint is not enough', () => {
    const meter = new MotionMeter()
    for (let i = 0; i < 60; i++) {
      const b = still(i / 30, 0)
      if (i > 20) b.joints.handL!.x -= 0.5
      expect(meter.update(b)).toBeLessThan(0.05)
    }
  })

  it('a swinging arm is too much on every mode', () => {
    const meter = new MotionMeter()
    let most = 0
    for (let t = 0; t < 0.6; t += 1 / 30) {
      const u = Math.min(1, t / 0.3)
      const pose: Pose = { ...NEUTRAL, armL: [10 + 80 * u, 5 + 85 * u] }
      most = Math.max(most, meter.update(body(poseJoints(pose), t)))
    }
    expect(most).toBeGreaterThan(MODES.easy.wobble)
  })
})

interface Player {
  /** Steps per second while running. */
  pace: number
  /** Seconds to notice that the bear turns. */
  reaction: number
  poses: boolean
}

function simulate(id: ModeId, player: Player, seed: number) {
  const run = new Run(id, seeded(seed))
  const events: RunEvent[] = []
  let seconds = 0
  let stepIn = 0
  let turning = 0
  while (run.phase !== 'done' && seconds < 600) {
    turning = run.light === 'green' ? 0 : turning + DT
    const moving = run.phase === 'run' && turning < player.reaction
    stepIn -= DT
    const step = moving && stepIn <= 0
    if (step) stepIn = 1 / player.pace
    const input: PlayerInput = {
      present: true, steps: step ? 1 : 0, motion: 0.02,
      matched: player.poses && run.phase === 'wall' && run.time > 1.5,
    }
    events.push(...run.update(DT, input))
    seconds += DT
  }
  return { run, events, seconds }
}

describe('the run', () => {
  it.each(modeIds)('%s: a steady player finishes with time left', (id) => {
    for (let seed = 1; seed <= 25; seed++) {
      const { run } = simulate(id, { pace: 2.3, reaction: 0.6, poses: true }, seed * 101)
      expect(run.ending).toBe('finish')
      expect(run.lives).toBe(run.mode.lives)
      expect(run.clock).toBeGreaterThan(10)
      expect(summarize(run)).toMatchObject({ title: 'Flawless run', copied: run.mode.walls })
    }
  })

  it.each(modeIds)('%s: never stopping loses', (id) => {
    const { run, events } = simulate(id, { pace: 3, reaction: Infinity, poses: false }, 7)
    expect(run.ending).toBe('lives')
    expect(events).toContain('caught')
  })

  it.each(modeIds)('%s: even a sprinter meets more red lights than walls', (id) => {
    for (let seed = 1; seed <= 25; seed++) {
      const { run } = simulate(id, { pace: 4, reaction: 0.4, poses: true }, seed * 37)
      expect(run.freezes).toBeGreaterThan(run.mode.walls)
    }
  })

  it.each(modeIds)('%s: standing around runs out of time', (id) => {
    const { run } = simulate(id, { pace: 0.2, reaction: 0, poses: true }, 7)
    expect(run.ending).toBe('time')
  })

  it('missing every wall on easy costs a life each but can still finish', () => {
    const { run, events } = simulate('easy', { pace: 2.5, reaction: 0.5, poses: false }, 3)
    expect(events.filter((e) => e === 'splat')).toHaveLength(3)
    expect(run.ending).toBe('finish')
    expect(run.lives).toBe(2)
  })

  const idle: PlayerInput = { present: true, steps: 0, motion: 0, matched: false }
  const start = (id: ModeId, seed = 3) => {
    const run = new Run(id, seeded(seed))
    while (run.phase !== 'run') run.update(DT, idle)
    return run
  }

  it('waits to start until the player is in the picture', () => {
    const run = new Run('easy', seeded(1))
    for (let i = 0; i < 600; i++) run.update(DT, { ...idle, present: false })
    expect(run.phase).toBe('setup')
    for (let i = 0; i < 60 * (COUNTDOWN + 1.2); i++) run.update(DT, idle)
    expect(run.phase).toBe('run')
  })

  it('allows one last footfall on red, not two', () => {
    const run = start('easy')
    while (!run.watching) run.update(DT, idle)
    run.update(DT, { ...idle, steps: 1 })
    expect(run.phase).toBe('run')
    run.update(DT, { ...idle, steps: 1 })
    expect(run.phase).toBe('caught')
  })

  it('ignores movement from before the bear was watching', () => {
    const run = start('hard')
    while (!run.watching) run.update(DT, { ...idle, motion: 5 })
    expect(run.phase).toBe('run')
    run.update(DT, idle)
    expect(run.caught).toBe(0)
  })

  it('a fake turn never catches anybody', () => {
    const run = new Run('hard', seeded(9))
    let fakes = 0
    for (let i = 0; i < 60 * 120 && run.phase !== 'done'; i++) {
      const fake = run.phase === 'run' && run.light === 'fake'
      const events = run.update(DT, { ...idle, motion: fake ? 5 : 0 })
      if (fake) fakes += 1
      expect(events).not.toContain('caught')
    }
    expect(fakes).toBeGreaterThan(0)
  })

  it('stops the clock and sends the same wall again when the player leaves', () => {
    const run = start('easy')
    while (run.phase !== 'wall' && run.phase !== 'done') {
      run.update(DT, { ...idle, steps: run.light === 'green' && Math.random() < 0.05 ? 1 : 0 })
    }
    const { wall } = run
    for (let i = 0; i < 60; i++) run.update(DT, { ...idle, present: false })
    expect(run.phase).toBe('setup')
    expect(run.distance).toBeCloseTo(wall!.at - WALL_START)
    const { clock } = run
    for (let i = 0; i < 600; i++) run.update(DT, { ...idle, present: false })
    expect(run.clock).toBe(clock)
    expect(run.wall).toBe(wall)
    expect(run.lives).toBe(5)
  })

  it.each(modeIds)('%s: walls leave room to run between them and before the finish', (id) => {
    const { walls, mode } = new Run(id, seeded(4))
    expect(walls).toHaveLength(mode.walls)
    const gaps = walls.map((w, i) => w.at - WALL_START - (walls[i - 1]?.at ?? 0))
    expect(Math.min(...gaps)).toBeGreaterThan(10)
    expect(mode.length - walls.at(-1)!.at).toBeGreaterThan(10)
    walls.forEach((w, i) => expect(w.id).not.toBe(walls[i - 1]?.id))
  })
})
