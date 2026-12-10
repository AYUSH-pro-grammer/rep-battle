import { describe, expect, it } from 'vitest'
import { describeEvent, reviewSet } from '../src/engine/feedback'
import { angleAt } from '../src/engine/geometry'
import { RepEngine } from '../src/engine/repEngine'
import type { Exercise, Landmark } from '../src/engine/types'
import { ASPECT, frontPushup, Player, pushupJoints, squatJoints, standingArmBend, toLandmarks } from './fixtures'

const BOTTOM: Record<Exercise, number> = { pushup: 75, squat: 85 }
const SHALLOW: Record<Exercise, number> = { pushup: 115, squat: 125 }

function setup(exercise: Exercise, stepMs?: number) {
  const engine = new RepEngine(exercise)
  return { engine, player: new Player(engine, exercise, stepMs) }
}

describe('fixtures', () => {
  it('produce the joint angle they were asked for', () => {
    for (const a of [70, 95, 130, 172]) {
      const p = pushupJoints(a)
      expect(angleAt(p.shoulder, p.elbow, p.wrist)).toBeCloseTo(a, 5)
      const s = squatJoints(a)
      expect(angleAt(s.hip, s.knee, s.ankle)).toBeCloseTo(a, 5)
    }
  })
})

describe.each<Exercise>(['pushup', 'squat'])('%s', (exercise) => {
  const bottom = BOTTOM[exercise]

  it('counts each full top-bottom-top cycle once', () => {
    const { player } = setup(exercise)
    player.hold(172).rep(bottom).rep(bottom).rep(bottom)
    expect(player.last.count).toBe(3)
    expect(player.events.map((e) => e.type)).toEqual(Array(3).fill('rep-completed'))
  })

  it.each([16, 33, 66, 100])('counts the same with a frame every %i ms', (stepMs) => {
    const { player } = setup(exercise, stepMs)
    player.hold(172).rep(bottom).rep(bottom)
    expect(player.last.count).toBe(2)
  })

  it('walks through setup, top, down, up and back to top', () => {
    const { player } = setup(exercise)
    expect(player.last.phase).toBe('setup')
    player.hold(172)
    expect(player.last.phase).toBe('top')
    player.move(172, 120)
    expect(player.last.phase).toBe('down')
    player.move(120, bottom).hold(bottom)
    expect(player.last.phase).toBe('up')
    expect(player.last.count).toBe(0)
    player.move(bottom, 172).hold(172)
    expect(player.last.phase).toBe('top')
    expect(player.last.count).toBe(1)
  })

  it('rejects a shallow rep and says why', () => {
    const { player } = setup(exercise)
    player.hold(172).rep(SHALLOW[exercise])
    expect(player.last.count).toBe(0)
    expect(player.events).toMatchObject([{ type: 'rep-rejected', reason: 'shallow' }])
    expect(describeEvent(player.events[0]).text).toContain('go lower')
  })

  it('does not count the first rise when starting at the bottom', () => {
    const { player } = setup(exercise)
    player.hold(bottom, 800).move(bottom, 172).hold(172)
    expect(player.last.count).toBe(0)
    player.rep(bottom)
    expect(player.last.count).toBe(1)
  })

  it('does not count while holding the top or the bottom', () => {
    const { player } = setup(exercise)
    player.hold(172, 5000)
    expect(player.last.count).toBe(0)
    player.move(172, bottom).hold(bottom, 5000)
    expect(player.last.count).toBe(0)
    player.move(bottom, 172).hold(172, 5000)
    expect(player.last.count).toBe(1)
  })

  it('ignores jitter around both thresholds', () => {
    const { player } = setup(exercise)
    const limit = exercise === 'pushup' ? 95 : 105
    const jitter = (center: number) => {
      for (let i = 0; i < 60; i++) player.hold(center + (i % 2 ? 6 : -6), 33)
    }
    player.hold(172)
    jitter(155)
    expect(player.last.count).toBe(0)
    player.move(155, limit)
    jitter(limit)
    player.hold(bottom).move(bottom, 155)
    jitter(155)
    player.hold(172)
    expect(player.last.count).toBe(1)
    expect(player.events).toHaveLength(1)
  })

  it('drops the rep when tracking is lost, then needs a new start position', () => {
    const { player } = setup(exercise)
    player.hold(172).rep(bottom)
    player.move(172, bottom).hold(bottom).gone(600)
    expect(player.last).toMatchObject({ count: 1, tracking: 'lost', phase: 'setup' })
    player.hold(bottom).move(bottom, 172).hold(172)
    expect(player.last.count).toBe(1)
    expect(player.events.at(-1)).toMatchObject({ type: 'rep-rejected', reason: 'tracking-lost' })
    player.rep(bottom)
    expect(player.last.count).toBe(2)
  })

  it('survives a dropout shorter than the grace period', () => {
    const { player } = setup(exercise)
    player.hold(172).move(172, bottom).hold(bottom).gone(120)
    player.hold(bottom, 100).move(bottom, 172).hold(172)
    expect(player.last.count).toBe(1)
  })

  it('treats a long gap between frames as lost tracking', () => {
    const { player } = setup(exercise)
    player.hold(172).move(172, bottom).hold(bottom)
    player.t += 3000
    player.hold(172)
    expect(player.last.count).toBe(0)
  })

  it('treats low-visibility and off-screen joints as lost', () => {
    const pose = exercise === 'pushup' ? pushupJoints : squatJoints
    const dim = toLandmarks(pose(bottom), 'left', 0.2)
    const offscreen = toLandmarks(pose(bottom))
    const needed = exercise === 'pushup' ? 15 : 27
    offscreen[needed] = { ...offscreen[needed], x: 1.3 }
    for (const bad of [dim, offscreen]) {
      const { player } = setup(exercise)
      player.hold(172).move(172, bottom).hold(bottom)
      for (let i = 0; i < 20; i++) player.send(bad)
      expect(player.last.tracking).toBe('lost')
      player.hold(172)
      expect(player.last.count).toBe(0)
    }
  })

  it('ignores repeated and out-of-order frames', () => {
    const { engine, player } = setup(exercise)
    const pose = exercise === 'pushup' ? pushupJoints : squatJoints
    player.hold(172).rep(bottom)
    const before = engine.snapshot()
    for (const t of [player.t, player.t, player.t - 500]) {
      const out = engine.update({ t, landmarks: toLandmarks(pose(bottom)), aspect: ASPECT })
      expect(out).toEqual(before)
    }
  })

  it('reset clears the count and the partial rep', () => {
    const { engine, player } = setup(exercise)
    player.hold(172).rep(bottom).move(172, bottom).hold(bottom)
    engine.reset()
    expect(engine.snapshot()).toMatchObject({ count: 0, phase: 'setup' })
    player.move(bottom, 172).hold(172)
    expect(player.last.count).toBe(0)
  })

  it('does not switch body side in the middle of a rep', () => {
    const { player } = setup(exercise)
    const pose = exercise === 'pushup' ? pushupJoints : squatJoints
    const both = (leftAngle: number, rightAngle: number) => {
      const marks = toLandmarks(pose(leftAngle), 'left', 0.8)
      const right = toLandmarks(pose(rightAngle), 'right', 0.99)
      for (let i = 12; i <= 28; i += 2) marks[i] = right[i]
      return marks
    }
    player.hold(172)
    expect(player.last.side).toBe('left')
    // The other side now looks clearer and sits at the bottom; it must be ignored.
    for (let i = 0; i < 20; i++) player.send(both(172, bottom))
    expect(player.last).toMatchObject({ side: 'left', phase: 'top', count: 0 })
  })
})

describe('push-ups without the legs in view', () => {
  const legs = [23, 24, 25, 26, 27, 28]
  const hideLegs = (marks: Landmark[]) =>
    marks.map((p, i) => (legs.includes(i) ? { ...p, visibility: 0.1 } : p))

  /** Plays top, down, bottom, up, top for each depth with the given pose. */
  function play(pose: (angle: number) => Landmark[], bottoms: number[]) {
    const { player } = setup('pushup')
    const hold = (a: number, n: number) => {
      for (let i = 0; i < n; i++) player.send(pose(a))
    }
    hold(172, 12)
    for (const b of bottoms) {
      for (let i = 1; i <= 15; i++) player.send(pose(172 + ((b - 172) * i) / 15))
      hold(b, 6)
      for (let i = 1; i <= 15; i++) player.send(pose(b + ((172 - b) * i) / 15))
      hold(172, 8)
    }
    return player
  }

  it('counts side-on with hips, knees and feet hidden', () => {
    const player = play((a) => hideLegs(toLandmarks(pushupJoints(a))), [75, 75, 115, 75])
    expect(player.last.count).toBe(3)
    expect(player.events[0]).toMatchObject({ hipLine: null })
  })

  it.each([
    ['elbows out', 1],
    ['elbows half tucked', 0.5],
    ['elbows tucked, bending away from the camera', 0],
  ])('counts face-on with %s', (_name, flare) => {
    const player = play((a) => frontPushup(a, flare), [80, 80, 80])
    expect(player.last.count).toBe(3)
  })

  it.each([0, 0.5, 1])('rejects a shallow face-on rep (elbow flare %d)', (flare) => {
    const player = play((a) => frontPushup(a, flare), [122])
    expect(player.last.count).toBe(0)
    expect(player.events).toMatchObject([{ type: 'rep-rejected', reason: 'shallow', targetAngle: 105 }])
  })

  it('survives a few pixels of landmark noise face-on', () => {
    let seed = 7
    const noise = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 0.012
    const noisy = (a: number) =>
      frontPushup(a, 0.5).map((p) => ({ ...p, x: p.x + noise(), y: p.y + noise() }))
    const player = play(noisy, [80, 80, 80, 80, 80])
    expect(player.last.count).toBe(5)
  })

  it('does not count arm bends face-on when the shoulders stay put', () => {
    const still = (a: number) => {
      const marks = frontPushup(172, 1)
      const bent = frontPushup(a, 1)
      // Same arm shape, but hanging from fixed shoulders so the hands move instead.
      for (const [s, e, w] of [[11, 13, 15], [12, 14, 16]]) {
        const dy = marks[s].y - bent[s].y
        marks[e] = { ...bent[e], y: bent[e].y + dy }
        marks[w] = { ...bent[w], y: bent[w].y + dy }
      }
      return marks
    }
    const player = play(still, [60, 60])
    expect(player.last.count).toBe(0)
    expect(player.events).toEqual([])
  })

  it('names the joints it cannot see', () => {
    const { player } = setup('pushup')
    const marks = frontPushup(172, 1)
    for (const i of [15, 16]) marks[i] = { ...marks[i], visibility: 0.1 }
    player.send(marks)
    expect(player.last).toMatchObject({ tracking: 'searching', missing: ['wrist'] })
  })
})

describe('exercise-specific checks', () => {
  it('does not count standing arm bends as push-ups', () => {
    const { player } = setup('pushup')
    for (let r = 0; r < 3; r++) {
      for (const a of [175, 175, 175, 175, 140, 100, 60, 60, 60, 60, 100, 140, 175, 175, 175, 175]) {
        player.send(toLandmarks(standingArmBend(a)))
        player.send(toLandmarks(standingArmBend(a)))
      }
    }
    expect(player.last).toMatchObject({ count: 0, phase: 'setup' })
  })

  it('does not count a knee raise as a squat, or report it as a failed one', () => {
    const { player } = setup('squat')
    player.hold(172)
    const raised = squatJoints(172)
    raised.knee = { x: raised.hip.x + 0.2, y: raised.hip.y + 0.02 }
    raised.ankle = { x: raised.knee.x, y: raised.knee.y + 0.2 }
    for (let i = 0; i < 20; i++) player.send(toLandmarks(raised))
    player.hold(172)
    expect(player.last.count).toBe(0)
    expect(player.events).toEqual([])
  })

  it('rejects a one-off tracking glitch that looks like a very fast rep', () => {
    const { player } = setup('pushup')
    player.hold(172).hold(50, 165).hold(179)
    expect(player.last.count).toBe(0)
    expect(player.events).toMatchObject([{ type: 'rep-rejected', reason: 'too-fast' }])
  })

  it('switching exercise clears the count and partial rep', () => {
    const engine = new RepEngine('pushup')
    const pushups = new Player(engine, 'pushup')
    pushups.hold(172).rep(75).move(172, 75).hold(75)
    engine.setExercise('squat')
    expect(engine.snapshot()).toMatchObject({ exercise: 'squat', count: 0, phase: 'setup' })
    const squats = new Player(engine, 'squat')
    squats.t = pushups.t
    squats.move(85, 172).hold(172)
    expect(squats.last.count).toBe(0)
    squats.rep(85)
    expect(squats.last.count).toBe(1)
  })
})

describe('feedback', () => {
  it('notices low and high hips without changing the count', () => {
    for (const [shift, expected] of [[0.12, 'low'], [-0.12, 'high'], [0, 'straight']] as const) {
      const { player } = setup('pushup')
      for (const a of [172, 172, 172, 172, 172, 150, 130, 110, 90, 70, 70, 70, 70, 70, 70, 90, 110, 130, 150, 172, 172, 172, 172, 172, 172, 172]) {
        player.send(toLandmarks(pushupJoints(a, shift)))
      }
      expect(player.events).toMatchObject([{ type: 'rep-completed', hipLine: expected }])
    }
  })

  it('reviews a set', () => {
    const { player } = setup('pushup')
    player.hold(172).rep(75).rep(75).rep(115).rep(75)
    const review = reviewSet(player.events)
    expect(review).toMatchObject({ counted: 3, notCounted: 1 })
    expect(review.tips[0]).toContain('Go lower')
    expect(review.averageSeconds).toBeGreaterThan(0.5)
    expect(reviewSet([])).toEqual({ counted: 0, notCounted: 0, averageSeconds: null, tips: [] })
  })
})
