import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { BattleHub } from '../server/battle'
import { updateElo } from '../server/ratings'
import { openStore, type Store } from '../server/store'
import type { Answers } from '../src/account/types'
import type { Command, Level, Message, MatchView } from '../src/battle/protocol'
import type { Exercise } from '../src/engine/types'

const ANSWERS: Answers = { frequency: 'weekly', pushups: '6-15', goals: ['fun'] }

describe('ranked battles between signed-in players', () => {
  let store: Store
  let hub: BattleHub
  let now: number
  beforeEach(() => {
    now = 100_000
    store = openStore(':memory:', () => now)
    hub = new BattleHub(store, () => now, () => 0.5)
  })
  afterEach(() => store.close())
  function advance(ms: number) { now += ms; hub.tick() }
  function person(name: string, level: Level = 'Mover') {
    const user = store.accounts.createGuest()
    expect(store.accounts.update(user.id, { name, level, answers: ANSWERS, onboarded: true })).toMatchObject({ name })
    return user.id
  }
  function client(name: string, id = person(name)) {
    const messages: Message[] = []
    let closed = false
    const peer = { send: (message: Message) => messages.push(message), close: () => { closed = true } }
    hub.connect(peer, id)
    const send = (cmd: Command) => hub.receive(peer, JSON.stringify(cmd))
    const state = () => messages.filter((m) => m.type === 'state').at(-1)!
    return {
      id, send, peer, messages, state, closed: () => closed,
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

  it('waits for a finished profile before letting someone play', () => {
    const fresh = store.accounts.createGuest()
    const messages: Message[] = []
    const peer = { send: (message: Message) => messages.push(message) }
    hub.connect(peer, fresh.id)
    expect(messages[0]).toEqual({ type: 'hello', profile: null })
    hub.receive(peer, JSON.stringify({ type: 'queue', exercise: 'pushup' }))
    expect(messages.filter((m) => m.type === 'state').at(-1)).toMatchObject({ search: null })
  })

  it('starts ratings from the level picked during onboarding', () => {
    expect(store.ratings.rating(person('New', 'Starter'), 'pushup')).toEqual({ elo: 400, matches: 0 })
    expect(store.ratings.rating(person('Strong', 'Titan'), 'squat')).toEqual({ elo: 700, matches: 0 })
  })

  it('shows both players with their name, photo, colour and level', () => {
    const { a } = pair()
    expect(a.match().players).toEqual([
      expect.objectContaining({ name: 'First', avatar: null, level: 'Mover', color: expect.any(Number) }),
      expect.objectContaining({ name: 'Second', avatar: null, level: 'Mover' }),
    ])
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
  it('applies the initial range and requires both players to accept a large gap', () => {
    const a = client('A'), b = client('2000 fixture')
    fixtureRating(b.id, 2000)
    a.send({ type: 'queue', exercise: 'pushup', range: 'any' })
    b.send({ type: 'queue', exercise: 'pushup', range: 500 })
    expect(a.state().search?.range).toBe('any')
    expect(b.state().search?.range).toBe(500)
    expect(b.state().match).toBeNull()
    b.send({ type: 'range', range: 'any' })
    expect(a.match().id).toBe(b.match().id)
  })
  it('pairs immediately at the inclusive 500-point limit when both opt in', () => {
    const a = client('A'), b = client('B')
    fixtureRating(b.id, 1000)
    a.send({ type: 'queue', exercise: 'pushup', range: 500 })
    b.queue()
    expect(b.state().search?.range).toBe(100)
    b.send({ type: 'range', range: 500 })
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
      store.ratings.finish('draw-' + i, 'squat', [guests[i].id, guests[i + 1].id], [500, 500], [1, 1], true, 'result')
    }
    const last = guests.map((p) => p.id).sort().at(-1)!
    const board = store.ratings.board(last, 'squat')
    expect(board.rows).toHaveLength(20)
    expect(board.yours).toMatchObject({ rank: 22, elo: 500, matches: 1 })
    expect(store.ratings.board(last, 'squat')).toEqual(board)
    expect(store.ratings.board(last, 'pushup').rows).toEqual([])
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
    expect(store.ratings.finish(a.match().id, 'pushup', [a.id, b.id], [500, 500], [2, 0], true, 'result')).toEqual([516, 484])
    expect(store.ratings.rating(a.id, 'pushup')).toEqual({ elo: 516, matches: 1 })
    expect(store.ratings.board(a.id, 'pushup').rows.map((r) => r.name)).toEqual(['First', 'Second'])
    expect(store.ratings.board(a.id, 'squat').rows).toEqual([])
    expect(store.ratings.rating(a.id, 'squat')).toEqual({ elo: 500, matches: 0 })
    expect(store.records.summary(a.id, 'pushup', 0)).toMatchObject({ total: 2, best: { reps: 2, source: 'match' } })
    expect(store.records.summary(b.id, 'pushup', 0).total).toBe(0)
  })
  it('times out readiness and excludes a zero-zero finish', () => {
    const { a, b } = pair()
    a.ready(); advance(20_000)
    expect(b.match().phase).toBe('cancelled')
    a.queue(); b.queue(); a.ready(); b.ready(); advance(3000); advance(30_000)
    expect(a.match().phase).toBe('no-contest')
    expect(store.ratings.board(a.id, 'pushup').rows).toEqual([])
  })
  it('resumes the same guest within grace without extending the round', () => {
    const { a, b } = pair()
    a.ready(); b.ready(); advance(3000); a.rep('one')
    const end = a.match().endsAt
    hub.disconnect(a.peer); advance(4999)
    const returned = client('A', a.id)
    expect(returned.match().endsAt).toBe(end)
    returned.rep('two')
    expect(b.match().players[0].score).toBe(2)
    advance(end - now - 1)
    hub.disconnect(b.peer); advance(1)
    expect(returned.match().phase).toBe('no-contest')
    expect(store.ratings.rating(a.id, 'pushup').matches).toBe(0)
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
    expect(store.ratings.board(a.id, 'squat').rows).toEqual([])
  })

  it('lets someone race Rep Bot, unranked, while nobody else is around', () => {
    const a = client('Solo', person('Solo', 'Mover'))
    a.queue()
    a.send({ type: 'bot', exercise: 'pushup' })
    expect(a.state().search).toBeNull()
    expect(a.match()).toMatchObject({ phase: 'ready', ranked: false, bot: true })
    expect(a.match().players[1]).toMatchObject({ name: 'Rep Bot', bot: true, ready: true })
    a.ready(); advance(3000)
    expect(a.match().phase).toBe('live')
    advance(10_000)
    const midway = a.match().players[1].score
    expect(midway).toBeGreaterThan(2)
    a.rep('one'); advance(20_000)
    expect(a.match()).toMatchObject({ phase: 'result', winner: 1, ratings: [] })
    // With steady timing it lands on its target for a Mover: 15 reps.
    expect(a.match().players[1].score).toBe(15)
    expect(store.ratings.rating(a.id, 'pushup').matches).toBe(0)
    expect(store.records.summary(a.id, 'pushup', 0).total).toBe(1)
  })

  it('closes the connection of someone who signs out, and drops their search', () => {
    const a = client('Leaving')
    const b = client('Staying')
    a.queue()
    hub.kick(a.id)
    expect(a.closed()).toBe(true)
    b.queue()
    expect(b.state().match).toBeNull()
  })

  it('closes an older tab when the same person connects again', () => {
    const first = client('Twice')
    const second = client('Twice', first.id)
    expect(first.closed()).toBe(true)
    expect(first.messages.at(-1)).toMatchObject({ type: 'error' })
    expect(second.messages[0]).toMatchObject({ type: 'hello', profile: { name: 'Twice' } })
  })
})
