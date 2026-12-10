import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { BattleHub } from '../server/battle'
import { Ratings, updateElo } from '../server/ratings'
import type { Command, Message, MatchView } from '../src/battle/protocol'
import type { Exercise } from '../src/engine/types'

describe('ranked battles with isolated guest fixtures', () => {
  let store: Ratings
  let hub: BattleHub
  let now: number
  beforeEach(() => {
    store = new Ratings(':memory:')
    now = 100_000
    hub = new BattleHub(store, () => now)
  })
  afterEach(() => store.db.close())
  function advance(ms: number) { now += ms; hub.tick() }
  function client(name: string, token: string | null = null) {
    const messages: Message[] = []
    const peer = { send: (message: Message) => messages.push(message) }
    const send = (cmd: Command) => hub.receive(peer, JSON.stringify(cmd))
    send({ type: 'hello', token })
    const hello = messages.find((m) => m.type === 'hello')!
    if (!hello.profile) send({ type: 'profile', name, level: 'Starter' })
    const id = store.guest(hello.token).id
    const state = () => messages.filter((m) => m.type === 'state').at(-1)!
    return {
      id, token: hello.token, send, peer, state,
      match: () => state().match as MatchView,
      queue: (exercise: Exercise = 'pushup') => send({ type: 'queue', exercise }),
      ready: () => send({ type: 'ready', id: state().match!.id, camera: true }),
      rep: (rep: string) => send({ type: 'rep', id: state().match!.id, rep }),
    }
  }
  function fixtureRating(id: string, value: number) {
    store.db.prepare("INSERT INTO ratings VALUES (?, 'pushup', ?, 0)").run(id, value)
  }
  function pair() {
    const a = client('First')
    const b = client('Second')
    a.queue()
    b.queue()
    return { a, b }
  }

  it('keeps the first saved name and level after a retry or reconnect', () => {
    const guest = client('First name')
    guest.send({ type: 'profile', name: 'Changed', level: 'Titan' })
    expect(store.profile(guest.id)).toMatchObject({ name: 'First name', level: 'Starter' })
    const resumed = client('Returning', guest.token)
    expect(store.saveProfile(resumed.id, 'Changed', 'Titan')).toMatchObject({ name: 'First name', level: 'Starter' })
  })

  it('rounds once, handles draws, and clamps either rating', () => {
    expect(updateElo(500, 600, 1)).toEqual([520, 580])
    expect(updateElo(500, 500, 1)).toEqual([516, 484])
    expect(updateElo(500, 500, 0)).toEqual([484, 516])
    expect(updateElo(500, 500, 0.5)).toEqual([500, 500])
    expect(updateElo(2000, 2000, 1)).toEqual([2000, 1984])
    expect(updateElo(0, 0, 0)).toEqual([0, 16])
  })
  it('pairs at an inclusive 100 and reserves both once', () => {
    const a = client('A'), b = client('B'), c = client('C')
    fixtureRating(b.id, 600)
    a.queue(); b.queue(); c.queue()
    expect(a.match().players.map((p) => p.elo)).toEqual([500, 600])
    a.queue('squat')
    expect(a.match().id).toBe(b.match().id)
    expect(c.state().search?.exercise).toBe('pushup')
  })
  it('requires independent timed consent before either widening takes effect', () => {
    const a = client('A'), b = client('2000 fixture')
    fixtureRating(b.id, 2000)
    a.queue(); b.queue()
    advance(29_999)
    a.send({ type: 'range', range: 'any' })
    expect(a.state().search?.range).toBe(100)
    advance(1)
    a.send({ type: 'range', range: 'any' })
    b.send({ type: 'range', range: 500 })
    expect(b.state().match).toBeNull()
    b.send({ type: 'range', range: 'any' })
    expect(a.match().id).toBe(b.match().id)
  })
  it('chooses the closest mutually eligible rating then the longest wait', () => {
    const oldest = client('Oldest'), closer = client('Closer'), newest = client('Newest')
    const seeker = client('Seeker')
    fixtureRating(oldest.id, 700)
    fixtureRating(closer.id, 900)
    fixtureRating(newest.id, 1100)
    fixtureRating(seeker.id, 1000)
    oldest.queue(); advance(1); closer.queue(); advance(1); newest.queue()
    advance(30_000)
    seeker.queue()
    expect(seeker.match().players.map((p) => p.name)).toEqual(['Closer', 'Seeker'])
    expect(oldest.state().search).toBeTruthy()
    expect(newest.state().search).toBeTruthy()
  })
  it('keeps tied ranks stable and returns the requesting guest outside the first 20', () => {
    const guests = Array.from({ length: 22 }, (_, i) => client('Player ' + i))
    for (let i = 0; i < guests.length; i += 2) {
      store.finish('draw-' + i, 'squat', [guests[i].id, guests[i + 1].id], [500, 500], [1, 1], true, 'result')
    }
    const last = guests.map((p) => p.id).sort().at(-1)!
    const board = store.board(last, 'squat')
    expect(board.rows).toHaveLength(20)
    expect(board.yours).toMatchObject({ rank: 22, elo: 500, matches: 1 })
    expect(store.board(last, 'squat')).toEqual(board)
    expect(store.board(last, 'pushup').rows).toEqual([])
  })
  it('removes cancelled and disconnected searches and isolates exercises', () => {
    const a = client('A'), b = client('B'), c = client('C')
    a.queue(); b.queue('squat')
    expect(a.state().match).toBeNull()
    a.send({ type: 'leave' }); c.queue()
    expect(c.state().match).toBeNull()
    hub.disconnect(c.peer); a.queue()
    expect(a.state().match).toBeNull()
  })
  it('gates reps by participant, match, phase, ID and server arrival time', () => {
    const { a, b } = pair()
    a.rep('before'); a.ready(); b.ready()
    a.rep('countdown')
    advance(3000)
    const spectator = client('Spectator')
    spectator.send({ type: 'rep', id: a.match().id, rep: 'stranger' })
    a.send({ type: 'rep', id: 'old match', rep: 'stale' })
    a.rep('one'); a.rep('rapid')
    advance(500); a.rep('one'); a.rep('two')
    expect(b.match().players.map((p) => p.score)).toEqual([2, 0])
    advance(29_500); b.rep('at deadline')
    expect(a.match().ratings).toEqual([516, 484])
    expect(a.match().players[1].score).toBe(0)
    expect(store.finish(a.match().id, 'pushup', [a.id, b.id], [500, 500], [2, 0], true, 'result')).toEqual([516, 484])
    expect(store.rating(a.id, 'pushup')).toEqual({ elo: 516, matches: 1 })
    expect(store.board(a.id, 'pushup').rows.map((r) => r.name)).toEqual(['First', 'Second'])
    expect(store.board(a.id, 'squat').rows).toEqual([])
    expect(store.rating(a.id, 'squat')).toEqual({ elo: 500, matches: 0 })
  })
  it('times out readiness and excludes a zero-zero finish', () => {
    const { a, b } = pair()
    a.ready(); advance(20_000)
    expect(b.match().phase).toBe('cancelled')
    a.queue(); b.queue(); a.ready(); b.ready(); advance(3000); advance(30_000)
    expect(a.match().phase).toBe('no-contest')
    expect(store.board(a.id, 'pushup').rows).toEqual([])
  })
  it('resumes the same guest within grace without extending the round', () => {
    const { a, b } = pair()
    a.ready(); b.ready(); advance(3000); a.rep('one')
    const end = a.match().endsAt
    hub.disconnect(a.peer); advance(4999)
    const returned = client('A', a.token)
    expect(returned.match().endsAt).toBe(end)
    returned.rep('two')
    expect(b.match().players[0].score).toBe(2)
    advance(end - now - 1)
    hub.disconnect(b.peer); advance(1)
    expect(returned.match().phase).toBe('no-contest')
    expect(store.rating(a.id, 'pushup').matches).toBe(0)
  })
  it('ends an abandoned live match at grace expiry', () => {
    const { a, b } = pair()
    a.ready(); b.ready(); advance(3000); b.rep('one')
    hub.disconnect(a.peer); advance(5000)
    expect(b.match().phase).toBe('no-contest')
  })
  it('scores invited matches without entering either leaderboard', () => {
    const a = client('A'), b = client('B')
    a.send({ type: 'invite', exercise: 'squat' })
    b.send({ type: 'join', code: a.match().code! })
    a.ready(); b.ready(); advance(3000); a.rep('one'); advance(30_000)
    expect(b.match()).toMatchObject({ winner: 0, ranked: false, phase: 'result' })
    expect(store.board(a.id, 'squat').rows).toEqual([])
  })
})
