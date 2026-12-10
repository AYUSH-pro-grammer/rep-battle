import { describe, expect, it } from 'vitest'
import type { DuelState } from '../src/duel/client'
import type { ClientMessage, DuelPhase, RoomView } from '../src/duel/protocol'
import { RoundTracker } from '../src/duel/round'
import type { EngineOutput, Phase, RepEvent } from '../src/engine/types'

const rep: RepEvent = {
  type: 'rep-completed', exercise: 'pushup', count: 1, t: 0, durationMs: 1000, minAngle: 80, hipLine: null,
}
const seen = (phase: Phase, events: RepEvent[] = []): EngineOutput => ({
  exercise: 'pushup', phase, tracking: 'tracked', count: 0, side: 'left', missing: [], angle: 170, events,
})
const player = { name: 'A', connected: true, left: false, inPosition: false, wantsRematch: false, review: null }
const state = (phase: DuelPhase, round = 0, reps = 0, connection: DuelState['connection'] = 'open'): DuelState => ({
  connection, endsAt: 0, publicOrigin: null, error: null,
  room: {
    code: 'ABCDE', exercise: 'pushup', phase, msLeft: 0, round, you: 0, winner: null,
    players: [{ ...player, reps }, { ...player, reps: 0 }],
  } satisfies RoomView,
})

function setup() {
  const sent: ClientMessage[] = []
  let resets = 0
  const tracker = new RoundTracker((m) => sent.push(m), () => resets++)
  return { tracker, sent, resets: () => resets }
}

describe('round tracker', () => {
  it('reports the position only after it was held, and again when it breaks', () => {
    const { tracker, sent } = setup()
    tracker.sync(state('position'))
    tracker.frame(seen('top'), 0, 0)
    tracker.frame(seen('top'), 900, 0)
    expect(sent).toEqual([])
    tracker.frame(seen('top'), 1000, 0)
    tracker.frame(seen('top'), 1100, 0)
    tracker.frame(seen('down'), 1200, 0)
    expect(sent).toEqual([{ type: 'position', ok: true }, { type: 'position', ok: false }])
  })

  it('counts only between start and buzzer', () => {
    const { tracker, sent, resets } = setup()
    tracker.sync(state('countdown'))
    tracker.frame(seen('top', [rep]), 10, 100)
    expect(tracker.reps).toBe(0)
    tracker.sync(state('live', 1))
    expect(resets()).toBe(1)
    tracker.frame(seen('top', [rep]), 200, 1000)
    tracker.sync(state('live', 1, 1))
    tracker.frame(seen('top', [rep]), 900, 1000)
    tracker.frame(seen('top', [rep]), 1001, 1000)
    expect(resets()).toBe(1)
    expect(tracker.reps).toBe(2)
    expect(sent).toEqual([{ type: 'reps', round: 1, total: 1 }, { type: 'reps', round: 1, total: 2 }])
  })

  it('keeps counting through a dropped connection and catches the server up', () => {
    const { tracker, sent } = setup()
    tracker.sync(state('live', 1))
    tracker.frame(seen('top', [rep]), 1, 1000)
    tracker.sync(state('live', 1, 1, 'connecting'))
    tracker.frame(seen('top', [rep]), 2, 1000)
    tracker.sync(state('live', 1, 1))
    expect(sent.at(-1)).toEqual({ type: 'reps', round: 1, total: 2 })
  })

  it('carries on from the server score after a page reload', () => {
    const { tracker, sent } = setup()
    tracker.sync(state('live', 1, 7))
    tracker.frame(seen('top', [rep]), 1, 1000)
    expect(sent).toEqual([{ type: 'reps', round: 1, total: 8 }])
  })

  it('sends one review per round and starts the next round from zero', () => {
    const { tracker, sent } = setup()
    tracker.sync(state('live', 1))
    tracker.frame(seen('top', [rep]), 1, 1000)
    tracker.sync(state('finished', 1, 1))
    tracker.sync(state('finished', 1, 1))
    expect(sent.filter((m) => m.type === 'review')).toHaveLength(1)
    tracker.sync(state('live', 2))
    expect(tracker.reps).toBe(0)
  })
})
