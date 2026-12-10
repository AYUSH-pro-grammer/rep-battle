import { describe, expect, it } from 'vitest'
import { HandTracker, type TrackedHand } from '../src/games/shared/handTracker'
import { HandJoiner, type JoinedHands } from '../src/games/shared/joinedHands'
import { BALL_RADIUS, BALLS, ballAt, NET_TOP, NET_Z, SERVE_Z, type BallType, type Serve } from '../src/games/volleyball/balls'
import { Match, summarize, type MatchEvent } from '../src/games/volleyball/match'
import { MODES, TOTAL_SERVES, type ModeId } from '../src/games/volleyball/modes'

const types = Object.keys(BALLS) as BallType[]
const modeIds = Object.keys(MODES) as ModeId[]
const arena = { halfW: 1.6, halfH: 1 }

function seeded(seed: number) {
  return () => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
}

const at = (x: number, y: number, lostFor = 0, apart = false): JoinedHands => ({ x, y, lostFor, apart })

describe('ball flights', () => {
  it.each(types)('%s starts at the server, clears the net and ends on target', (type) => {
    for (const x of [-1.4, 0, 1.4]) {
      for (const y of [-0.7, 0.4]) {
        for (const phase of [0, 1, 2, 3, 4, 5, 6]) {
          const serve: Serve = {
            type, from: { x: 1, y: BALLS[type].contactY, z: SERVE_Z }, target: { x, y },
            side: x >= 0 ? -1 : 1, phase, duration: 1,
          }
          const start = ballAt(serve, 0)
          const end = ballAt(serve, 1)
          expect(start.x).toBeCloseTo(1)
          expect(start.y).toBeCloseTo(BALLS[type].contactY)
          expect(end.x).toBeCloseTo(x)
          expect(end.y).toBeCloseTo(y)
          expect(end.z).toBe(0)
          expect(ballAt(serve, 1 - NET_Z / SERVE_Z).y).toBeGreaterThan(NET_TOP + BALL_RADIUS)
        }
      }
    }
  })
})

describe('joined hands', () => {
  const dt = 1 / 60
  const seen = (x: number, id: number, lostFor = 0) => ({ id, x, y: 0.5, lostFor, size: 0.1 })

  it('stays one steady point while the camera keeps losing one of two clasped hands', () => {
    const joiner = new HandJoiner()
    let before: number | null = null
    for (let i = 0; i < 240; i++) {
      const flicker = Math.floor(i / 7) % 2 === 1
      const point = joiner.update(flicker ? [seen(0.46, 1)] : [seen(0.46, 1), seen(0.54, 2)], 4 / 3, i * dt)!
      if (before !== null) expect(Math.abs(point.x - before)).toBeLessThan(0.01)
      expect(point.apart).toBe(false)
      before = point.x
    }
  })

  it('ignores the old position of a hand the camera no longer sees', () => {
    const joiner = new HandJoiner()
    for (let i = 0; i < 30; i++) joiner.update([seen(0.46, 1), seen(0.54, 2)], 4 / 3, i * dt)
    // Hand 1 runs to the side; hand 2 stays frozen where it was last seen.
    let point
    for (let i = 30; i < 48; i++) point = joiner.update([seen(0.9, 1), seen(0.54, 2, (i - 28) * dt)], 4 / 3, i * dt)!
    expect(point!.apart).toBe(false)
    expect(point!.x).toBeGreaterThan(0.85)
  })

  it('is not pulled away by a second hand that only appears for a moment', () => {
    const joiner = new HandJoiner()
    for (let i = 0; i < 120; i++) {
      const phantom = i % 30 > 22
      const point = joiner.update(phantom ? [seen(0.1, 2), seen(0.6, 1)] : [seen(0.6, 1)], 4 / 3, i * dt)!
      expect(point.x).toBeCloseTo(0.6)
      expect(point.apart).toBe(false)
    }
  })

  it('reports hands held apart, but not a short glitch', () => {
    const joiner = new HandJoiner()
    const wide = [seen(0.2, 1), seen(0.8, 2)]
    const close = [seen(0.45, 1), seen(0.55, 2)]
    let i = 0
    const run = (hands: TrackedHand[], frames: number) => {
      let point
      for (let n = 0; n < frames; n++) point = joiner.update(hands, 4 / 3, i++ * dt)!
      return point!
    }
    expect(run(close, 30).apart).toBe(false)
    expect(run(wide, 8).apart).toBe(false)
    expect(run(close, 30).apart).toBe(false)
    const apart = run(wide, 30)
    expect(apart.apart).toBe(true)
    expect(apart.x).toBeCloseTo(0.5, 1)
    expect(run(close, 30).apart).toBe(false)
  })

  it('allows more room between the hands when they are close to the camera', () => {
    const big = (x: number, id: number) => ({ ...seen(x, id), size: 0.3 })
    const joiner = new HandJoiner()
    let point
    for (let i = 0; i < 60; i++) point = joiner.update([big(0.3, 1), big(0.7, 2)], 4 / 3, i * dt)!
    expect(point!.apart).toBe(false)
  })
})

describe('hand tracker', () => {
  it('keeps showing the last hand after the camera loses it', () => {
    const tracker = new HandTracker()
    for (let t = 0; t < 1; t += 0.033) tracker.update([{ x: 0.3, y: 0.6 }], t)
    for (let t = 1; t < 5; t += 0.033) tracker.update([], t)
    const [kept] = tracker.hands(5)
    expect(kept.x).toBeCloseTo(0.3)
    expect(kept.lostFor).toBeGreaterThan(3.9)
  })

  it('does not swap two hands, whatever order they arrive in', () => {
    const tracker = new HandTracker()
    tracker.update([{ x: 0.2, y: 0.5 }, { x: 0.8, y: 0.5 }], 0)
    const left = tracker.hands(0).find((h) => h.x < 0.5)!.id
    tracker.update([{ x: 0.78, y: 0.5 }, { x: 0.22, y: 0.5 }], 0.033)
    expect(tracker.hands(0.033).find((h) => h.x < 0.5)!.id).toBe(left)
  })

  it('catches up with a fast move within about two frames', () => {
    const tracker = new HandTracker()
    for (let t = 0; t < 0.5; t += 0.033) tracker.update([{ x: 0.3, y: 0.5 }], t)
    for (let i = 0; i < 3; i++) tracker.update([{ x: 0.6, y: 0.5 }], 0.5 + i * 0.033)
    expect(tracker.hands(0.566)[0].x).toBeGreaterThan(0.55)
  })
})

/** Plays a whole match with a player that waits, then runs to the ball. */
function play(modeId: ModeId, reaction: number, speed: number, seed = 7) {
  const match = new Match(modeId, arena, seeded(seed))
  const me = { x: 0, y: -0.2 }
  const events: MatchEvent[] = []
  const gaps: number[] = []
  const dt = 1 / 60
  for (let i = 0; i < 60 * 300 && match.phase !== 'done'; i++) {
    const goal =
      match.phase === 'warmup' ? match.warmupTargets[match.warmupDone]
      : match.phase === 'flight' && match.time > reaction ? match.serve.target
      : match.phase === 'ready' ? { x: 0, y: -0.2 }
      : me
    const gap = Math.hypot(goal.x - me.x, goal.y - me.y)
    const step = Math.min(gap, speed * dt)
    if (gap > 0) {
      me.x += ((goal.x - me.x) / gap) * step
      me.y += ((goal.y - me.y) / gap) * step
    }
    const now = match.update(dt, at(me.x, me.y))
    if (now.includes('hit')) {
      gaps.push(Math.hypot(match.serve.target.x - me.x, match.serve.target.y - me.y))
    }
    events.push(...now)
  }
  return { match, events, gaps }
}

describe('match', () => {
  it.each(modeIds)('%s can be won by a quick player and ends after 12 serves', (modeId) => {
    const { match, gaps } = play(modeId, 0.25, 6)
    expect(match.phase).toBe('done')
    expect(match.results).toHaveLength(TOTAL_SERVES)
    expect(summarize(match.results).received).toBe(TOTAL_SERVES)
    for (const gap of gaps) expect(gap).toBeGreaterThanOrEqual(MODES[modeId].minMove)
  })

  it.each(modeIds)('%s is lost by someone who never moves', (modeId) => {
    const { match } = play(modeId, 99, 6)
    expect(summarize(match.results).received).toBe(0)
  })

  it('gets harder: the same player receives fewer balls in each mode', () => {
    const received = modeIds.map((id) =>
      [1, 2, 3, 4, 5, 6].reduce((sum, seed) => sum + summarize(play(id, 0.5, 1.8, seed * 99).match.results).received, 0),
    )
    expect(received[0]).toBeGreaterThan(received[1])
    expect(received[1]).toBeGreaterThan(received[2])
  })

  it('measures reaction time', () => {
    const { match } = play('normal', 0.3, 5)
    const { averageReaction } = summarize(match.results)
    expect(averageReaction).toBeGreaterThan(0.29)
    expect(averageReaction).toBeLessThan(0.37)
  })

  it('throws every opponent’s signature ball in every mode', () => {
    for (const id of modeIds) {
      const seen = new Set(play(id, 0.25, 6).match.results.map((r) => r.type))
      for (const type of ['float', 'curve', 'drop', 'smash'] as const) expect(seen).toContain(type)
    }
  })

  it('waits to serve until a hand is visible', () => {
    const { match } = play('easy', 0.25, 6)
    const fresh = new Match('easy', arena, seeded(3))
    fresh.phase = 'ready'
    for (let i = 0; i < 600; i++) fresh.update(1 / 60, at(0, 0, 5))
    expect(fresh.phase).toBe('ready')
    for (let i = 0; i < 120; i++) fresh.update(1 / 60, at(0, 0))
    expect(fresh.phase).not.toBe('ready')
    expect(match.phase).toBe('done')
  })

  it('takes the ball back while the hands are apart, then serves it again', () => {
    const match = new Match('normal', arena, seeded(5))
    match.phase = 'ready'
    for (let i = 0; i < 600 && (match.phase as string) !== 'flight'; i++) match.update(1 / 60, at(0, 0))
    expect(match.phase).toBe('flight')
    expect(match.update(1 / 60, at(0, 0, 0, true))).toContain('apart')
    for (let i = 0; i < 600; i++) expect(match.update(1 / 60, at(0, 0, 0, true))).toEqual([])
    expect(match.phase).toBe('ready')
    expect(match.waitingForHands).toBe(true)
    expect(match.results).toHaveLength(0)
    expect(match.index).toBe(0)
    for (let i = 0; i < 600 && (match.phase as string) !== 'flight'; i++) match.update(1 / 60, at(0, 0))
    expect(match.phase).toBe('flight')
  })

  it('serves the same ball number again after a pause', () => {
    const match = new Match('normal', arena, seeded(5))
    match.phase = 'flight'
    match.replay()
    expect(match.phase).toBe('ready')
    expect(match.index).toBe(0)
    expect(match.results).toHaveLength(0)
  })
})
