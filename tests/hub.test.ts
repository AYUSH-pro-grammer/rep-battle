import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DuelHub, type Peer } from '../server/hub'
import type { ClientMessage, DuelErrorCode, RoomView } from '../src/duel/protocol'

class Phone implements Peer {
  room: RoomView | null = null
  seat: { code: string; token: string } | null = null
  error: DuelErrorCode | null = null
  hub: DuelHub
  constructor(hub: DuelHub) {
    this.hub = hub
  }
  send: Peer['send'] = (m) => {
    if (m.type === 'room') this.room = m.room
    if (m.type === 'seat') this.seat = { code: m.code, token: m.token }
    if (m.type === 'error') this.error = m.code
  }
  say(m: ClientMessage) {
    this.hub.receive(this, JSON.stringify(m))
  }
  reps(total: number) {
    this.say({ type: 'reps', round: this.room!.round, total })
  }
}

let hub: DuelHub
let a: Phone
let b: Phone

beforeEach(() => {
  vi.useFakeTimers()
  hub = new DuelHub()
  a = new Phone(hub)
  b = new Phone(hub)
})
afterEach(() => vi.useRealTimers())

function meet() {
  a.say({ type: 'create', name: 'Asha', exercise: 'pushup' })
  b.say({ type: 'join', code: a.seat!.code.toLowerCase(), name: '' })
}
function goLive() {
  a.say({ type: 'position', ok: true })
  b.say({ type: 'position', ok: true })
  vi.advanceTimersByTime(3000)
}

describe('duel hub', () => {
  it('plays a whole duel and a rematch', () => {
    a.say({ type: 'create', name: '  Asha  ', exercise: 'squat' })
    expect(a.room).toMatchObject({ phase: 'waiting', you: 0, exercise: 'squat' })
    b.say({ type: 'join', code: a.seat!.code, name: '' })
    expect(b.room).toMatchObject({ phase: 'position', you: 1, exercise: 'squat' })
    expect(b.room!.players.map((p) => p!.name)).toEqual(['Asha', 'Player 2'])

    a.say({ type: 'position', ok: true })
    expect(a.room!.phase).toBe('position')
    b.say({ type: 'position', ok: true })
    expect(a.room).toMatchObject({ phase: 'countdown', msLeft: 3000 })
    vi.advanceTimersByTime(3000)
    expect(b.room).toMatchObject({ phase: 'live', msLeft: 60_000, round: 1 })

    vi.advanceTimersByTime(10_000)
    a.reps(3)
    b.reps(5)
    expect(a.room!.players.map((p) => p!.reps)).toEqual([3, 5])
    vi.advanceTimersByTime(50_800)
    expect(a.room).toMatchObject({ phase: 'finished', winner: 1 })

    a.say({ type: 'rematch' })
    expect(b.room).toMatchObject({ phase: 'finished' })
    expect(b.room!.players[0]!.wantsRematch).toBe(true)
    a.say({ type: 'position', ok: false })
    b.say({ type: 'position', ok: false })
    b.say({ type: 'rematch' })
    expect(a.room).toMatchObject({ phase: 'position', winner: null })
    expect(a.room!.players.map((p) => p!.reps)).toEqual([0, 0])
    goLive()
    expect(a.room).toMatchObject({ phase: 'live', round: 2 })
  })

  it('calls equal scores a draw', () => {
    meet()
    goLive()
    vi.advanceTimersByTime(5000)
    a.reps(2)
    b.reps(2)
    vi.advanceTimersByTime(60_000)
    expect(a.room).toMatchObject({ phase: 'finished', winner: null })
  })

  it('accepts a rep that arrives just after the buzzer, but not later', () => {
    meet()
    goLive()
    vi.advanceTimersByTime(60_300)
    expect(a.room!.phase).toBe('live')
    a.reps(1)
    vi.advanceTimersByTime(500)
    expect(a.room).toMatchObject({ phase: 'finished', winner: 0 })
    b.reps(9)
    expect(a.room!.players[1]!.reps).toBe(0)
  })

  it('ignores reps outside a round, from another round, going down, or impossibly fast', () => {
    meet()
    a.reps(4)
    expect(a.room!.players[0]!.reps).toBe(0)
    goLive()
    a.reps(1)
    expect(a.room!.players[0]!.reps).toBe(0)
    vi.advanceTimersByTime(3500)
    a.reps(11)
    expect(a.room!.players[0]!.reps).toBe(0)
    a.reps(4)
    a.reps(2)
    a.say({ type: 'reps', round: 7, total: 6 })
    expect(a.room!.players[0]!.reps).toBe(4)
  })

  it('turns away a third player and unknown codes', () => {
    meet()
    const c = new Phone(hub)
    c.say({ type: 'join', code: a.seat!.code, name: 'C' })
    expect(c.error).toBe('full')
    c.say({ type: 'join', code: 'NOPE', name: 'C' })
    expect(c.error).toBe('not-found')
  })

  it('keeps the score when a phone drops and comes back mid-round', () => {
    meet()
    goLive()
    vi.advanceTimersByTime(10_000)
    b.reps(6)
    hub.disconnect(b)
    expect(a.room!.players[1]).toMatchObject({ connected: false, left: false, reps: 6 })
    vi.advanceTimersByTime(8000)
    const again = new Phone(hub)
    again.say({ type: 'resume', ...b.seat! })
    expect(again.room).toMatchObject({ phase: 'live', you: 1, msLeft: 42_000 })
    again.reps(9)
    vi.advanceTimersByTime(60_000)
    expect(a.room).toMatchObject({ phase: 'finished', winner: 1 })
  })

  it('gives the win to the player who stays when the other gives up or never returns', () => {
    meet()
    goLive()
    vi.advanceTimersByTime(5000)
    b.reps(5)
    b.say({ type: 'leave' })
    expect(a.room).toMatchObject({ phase: 'finished', winner: 0 })
    // The seat opens for someone new, with the same code.
    a.say({ type: 'rematch' })
    expect(a.room).toMatchObject({ phase: 'waiting', players: [{ name: 'Asha' }, null] })
    const c = new Phone(hub)
    c.say({ type: 'join', code: a.seat!.code, name: 'C' })
    goLiveWith(c)
    hub.disconnect(a)
    vi.advanceTimersByTime(20_000)
    expect(c.room).toMatchObject({ phase: 'finished', winner: 1 })
  })

  function goLiveWith(c: Phone) {
    a.say({ type: 'position', ok: true })
    c.say({ type: 'position', ok: true })
    vi.advanceTimersByTime(3000)
    expect(c.room!.phase).toBe('live')
  }

  it('does not change the result when the winner leaves afterwards', () => {
    meet()
    goLive()
    vi.advanceTimersByTime(5000)
    b.reps(5)
    vi.advanceTimersByTime(60_000)
    b.say({ type: 'leave' })
    expect(a.room).toMatchObject({ phase: 'finished', winner: 1 })
  })

  it('cancels the countdown when a phone drops', () => {
    meet()
    a.say({ type: 'position', ok: true })
    b.say({ type: 'position', ok: true })
    vi.advanceTimersByTime(1000)
    hub.disconnect(b)
    vi.advanceTimersByTime(5000)
    expect(a.room!.phase).toBe('position')
  })

  it('hands the seat to the newest tab and deletes empty rooms', () => {
    meet()
    const tab = new Phone(hub)
    tab.say({ type: 'resume', ...a.seat! })
    expect(a.error).toBe('replaced')
    hub.disconnect(a)
    vi.advanceTimersByTime(60_000)
    expect(tab.room!.players[0]).toMatchObject({ connected: true })
    tab.say({ type: 'leave' })
    b.say({ type: 'leave' })
    expect(hub.roomCount).toBe(0)
    b.say({ type: 'resume', ...b.seat! })
    expect(b.error).toBe('not-found')
  })

  it('shares cleaned-up reviews and ignores junk', () => {
    meet()
    goLive()
    const tips = ['x'.repeat(500), 'b', 'c', 'd']
    a.say({ type: 'review', round: 1, review: { notCounted: 2, averageSeconds: 1.5, tips } })
    const review = b.room!.players[0]!.review!
    expect(review).toMatchObject({ notCounted: 2, averageSeconds: 1.5 })
    expect(review.tips.map((t) => t.length)).toEqual([120, 1, 1])
    for (const junk of ['', '{', 'null', '[]', '{"type":"reps"}', '{"type":"create","exercise":"x"}']) {
      expect(() => hub.receive(a, junk)).not.toThrow()
    }
    expect(a.room!.phase).toBe('live')
  })
})
