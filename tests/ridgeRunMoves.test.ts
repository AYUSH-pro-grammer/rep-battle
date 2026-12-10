import type { NormalizedLandmark } from '@mediapipe/tasks-vision'
import { describe, expect, it } from 'vitest'
import { CALIBRATE_SECONDS, MoveReader } from '../src/games/ridge-run/moves'

const ASPECT = 4 / 3

/**
 * A standing body in the camera picture (not mirrored). `right` moves the
 * player to their own right, which is left in the camera picture; `up` lifts
 * the whole body. Both in picture heights.
 */
function body({ right = 0, up = 0, hipsDrop = 0, hips = true } = {}): NormalizedLandmark[] {
  const points: NormalizedLandmark[] = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 0 }))
  const cx = 0.5 - right / ASPECT
  const set = (i: number, x: number, y: number, seen = true) => {
    points[i] = { x, y, z: 0, visibility: seen ? 0.95 : 0.1 }
  }
  // Shoulders 0.12 of the picture width apart, torso 0.25 picture heights.
  set(11, cx + 0.06, 0.35 - up + hipsDrop)
  set(12, cx - 0.06, 0.35 - up + hipsDrop)
  set(23, cx + 0.045, 0.6 - up + hipsDrop, hips)
  set(24, cx - 0.045, 0.6 - up + hipsDrop, hips)
  return points
}

function calibrated(): { reader: MoveReader; t: number } {
  const reader = new MoveReader()
  let t = 0
  while (t <= CALIBRATE_SECONDS + 0.1) {
    reader.calibrate(body(), ASPECT, t)
    t += 1 / 30
  }
  expect(reader.calibrated).toBe(true)
  return { reader, t }
}

/** Feeds the same pose for a while and returns every frame's reading. */
function hold(reader: MoveReader, t: number, pose: NormalizedLandmark[], seconds: number) {
  const out = []
  const end = t + seconds
  for (; t < end; t += 1 / 30) out.push(reader.read(pose, ASPECT, t))
  return { out, t, lastMove: out.at(-1)! }
}

describe('MoveReader', () => {
  it('needs the hips to calibrate', () => {
    const reader = new MoveReader()
    expect(reader.calibrate(body({ hips: false }), ASPECT, 0).hint).toBe('hips')
    expect(reader.calibrate(null, ASPECT, 0).hint).toBe('nobody')
  })

  it('starts over if you move while calibrating', () => {
    const reader = new MoveReader()
    reader.calibrate(body(), ASPECT, 0)
    const half = reader.calibrate(body(), ASPECT, CALIBRATE_SECONDS / 2)
    expect(half.progress).toBeGreaterThan(0.4)
    const moved = reader.calibrate(body({ up: 0.1 }), ASPECT, CALIBRATE_SECONDS / 2 + 0.03)
    expect(moved.progress).toBe(0)
  })

  it('stays in the middle lane while standing still', () => {
    const { reader, t } = calibrated()
    const { out } = hold(reader, t, body(), 2)
    expect(out.every((m) => m.lane === 0 && !m.jumped && !m.low)).toBe(true)
  })

  it('moves to the side lane you step towards', () => {
    const { reader, t } = calibrated()
    // One shoulder width is 0.12 * 4/3 = 0.16 picture heights.
    const right = hold(reader, t, body({ right: 0.16 }), 0.4)
    expect(right.lastMove.lane).toBe(1)
    const left = hold(reader, right.t, body({ right: -0.16 }), 0.4)
    expect(left.lastMove.lane).toBe(-1)
    const back = hold(reader, left.t, body(), 0.4)
    expect(back.lastMove.lane).toBe(0)
  })

  it('ignores a small sway', () => {
    const { reader, t } = calibrated()
    const { out } = hold(reader, t, body({ right: 0.05 }), 1)
    expect(out.every((m) => m.lane === 0)).toBe(true)
  })

  it('sees one jump per jump', () => {
    const { reader, t } = calibrated()
    // Torso is 0.25 picture heights; a jump lifts the hips 0.07 (0.28 torsos).
    const a = hold(reader, t, body({ up: 0.07 }), 0.3)
    const b = hold(reader, a.t, body(), 0.4)
    const c = hold(reader, b.t, body({ up: 0.07 }), 0.3)
    const jumps = [...a.out, ...b.out, ...c.out].filter((m) => m.jumped).length
    expect(jumps).toBe(2)
  })

  it('does not count rising on your toes as a jump', () => {
    const { reader, t } = calibrated()
    const { out } = hold(reader, t, body({ up: 0.025 }), 0.6)
    expect(out.some((m) => m.jumped)).toBe(false)
  })

  it('stays low while you squat and stands when you stand', () => {
    const { reader, t } = calibrated()
    const down = hold(reader, t, body({ hipsDrop: 0.09 }), 0.6)
    expect(down.lastMove.low).toBe(true)
    expect(down.out.some((m) => m.jumped)).toBe(false)
    const up = hold(reader, down.t, body(), 0.4)
    expect(up.lastMove.low).toBe(false)
  })

  it('does not take landing from a jump for a squat', () => {
    const { reader, t } = calibrated()
    const air = hold(reader, t, body({ up: 0.07 }), 0.2)
    const land = hold(reader, air.t, body({ hipsDrop: 0.08 }), 0.15)
    expect(land.out.some((m) => m.low)).toBe(false)
  })

  it('reports when the body is out of the picture', () => {
    const { reader, t } = calibrated()
    expect(reader.read(null, ASPECT, t).seen).toBe(false)
  })
})
