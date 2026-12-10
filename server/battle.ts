import { randomBytes, randomUUID } from 'node:crypto'
import { LEVELS, type BattlePlayer, type Command, type MatchView, type Message, type Phase, type Search } from '../src/battle/protocol.ts'
import type { Exercise } from '../src/engine/types.ts'
import { Ratings } from './ratings.ts'

type Peer = { send: (message: Message) => void; close?: () => void }
type Player = BattlePlayer & { id: string; missingBy: number; lastRep: number; seen: Set<string> }
type Match = Omit<MatchView, 'you' | 'players'> & { players: [Player, Player?]; finishedAt?: number }
type Entry = Search & { id: string; elo: number }
const READY = 20_000
const GRACE = 5_000
const SEARCH = 30_000
const final = (phase: Phase) => ['result', 'cancelled', 'no-contest'].includes(phase)
const exercise = (value: unknown): value is Exercise => value === 'pushup' || value === 'squat'
const within = (entry: Entry, gap: number) => entry.range === 'any' || gap <= entry.range

export class BattleHub {
  private peers = new Map<string, Peer>()
  private identity = new Map<Peer, string>()
  private queue = new Map<string, Entry>()
  private active = new Map<string, Match>()
  private matches = new Map<string, Match>()

  constructor(readonly ratings: Ratings, private now = Date.now) {}

  receive(peer: Peer, raw: string) {
    let cmd: Command
    try { cmd = JSON.parse(raw) } catch { return }
    if (!cmd || typeof cmd !== 'object') return
    const now = this.now()
    this.tick(now)
    if (cmd.type === 'ping' && Number.isFinite(cmd.sentAt)) {
      peer.send({ type: 'pong', sentAt: cmd.sentAt, now })
      return
    }
    if (cmd.type === 'hello') {
      if (this.identity.has(peer)) return
      const { id, token } = this.ratings.guest(cmd.token)
      const previous = this.peers.get(id)
      this.peers.set(id, peer)
      this.identity.set(peer, id)
      if (previous && previous !== peer) {
        this.identity.delete(previous)
        previous.send({ type: 'error', text: 'This guest moved to another tab.' })
        previous.close?.()
      }
      const match = this.active.get(id)
      const player = match?.players.find((p) => p?.id === id)
      if (player && match && !final(match.phase)) {
        player.missingBy = 0
        player.connected = true
      }
      peer.send({ type: 'hello', token, profile: this.ratings.profile(id) })
      if (match) this.broadcast(match)
      else this.state(id)
      return
    }
    const id = this.identity.get(peer)
    if (!id || this.peers.get(id) !== peer) return
    const profile = this.ratings.profile(id)
    const match = this.active.get(id)
    const error = (text: string) => peer.send({ type: 'error', text })
    if (cmd.type === 'profile') {
      if (profile) return error('This profile is already saved.')
      const name = typeof cmd.name === 'string' ? cmd.name.trim() : ''
      if (!name || name.length > 16 || !LEVELS.some(([level]) => level === cmd.level)) {
        return error('Choose a training level and enter a name of 1–16 characters.')
      }
      peer.send({ type: 'profile', profile: this.ratings.saveProfile(id, name, cmd.level) })
      return
    }
    if (!profile) return
    switch (cmd.type) {
      case 'board':
        if (exercise(cmd.exercise)) peer.send({ type: 'board', board: this.ratings.board(id, cmd.exercise) })
        return
      case 'queue':
      case 'invite':
      case 'join': {
        if ((match && !final(match.phase)) || this.queue.has(id)) return error('Leave your current search or match first.')
        if (cmd.type === 'join') {
          const code = typeof cmd.code === 'string' ? cmd.code.trim().toUpperCase() : ''
          const room = [...this.matches.values()].find((m) => m.code === code && m.phase === 'waiting')
          if (!room || !room.players[0].connected) return error('That invite is unavailable.')
          this.seat(room, id, profile.name)
          this.readyPhase(room, now)
          return
        }
        if (!exercise(cmd.exercise)) return
        this.active.delete(id)
        if (cmd.type === 'queue') {
          this.queue.set(id, { id, elo: profile.ratings[cmd.exercise].elo, exercise: cmd.exercise, since: now, range: 100 })
          if (!this.pair(id, now)) this.state(id)
        } else {
          const room = this.create(cmd.exercise, false, id, profile.name)
          this.broadcast(room)
        }
        return
      }
      case 'range': {
        const entry = this.queue.get(id)
        if (!entry || now - entry.since < SEARCH || ![100, 500, 'any'].includes(cmd.range)) return
        entry.range = cmd.range
        if (!this.pair(id, now)) this.state(id)
        return
      }
      case 'leave':
        this.queue.delete(id)
        if (match && !final(match.phase)) this.finish(match,
          match.phase === 'live' ? 'no-contest' : 'cancelled', 'A player left the match.', now)
        this.active.delete(id)
        this.state(id)
        return
      case 'ready': {
        if (!match || match.id !== cmd.id || typeof cmd.camera !== 'boolean') return
        const player = match.players.find((p) => p?.id === id)!
        if (match.phase === 'countdown' && !cmd.camera) {
          this.finish(match, 'cancelled', 'A camera stopped before GO.', now)
        }
        if (match.phase !== 'ready') return
        player.ready = cmd.camera
        if (match.players.every((p) => p?.ready && p.connected)) {
          match.phase = 'countdown'
          match.countdownAt = now
          match.startsAt = now + 3_000
          match.endsAt = match.startsAt + 30_000
        }
        this.broadcast(match)
        return
      }
      case 'rep': {
        if (!match || match.id !== cmd.id || match.phase !== 'live' || now >= match.endsAt) return
        if (typeof cmd.rep !== 'string' || !cmd.rep || cmd.rep.length > 64) return
        const player = match.players.find((p) => p?.id === id)!
        if (player.seen.has(cmd.rep) || now - player.lastRep < 350) return
        player.seen.add(cmd.rep)
        player.lastRep = now
        player.score++
        this.broadcast(match)
        return
      }
    }
  }

  disconnect(peer: Peer) {
    const id = this.identity.get(peer)
    this.identity.delete(peer)
    if (!id || this.peers.get(id) !== peer) return
    this.peers.delete(id)
    this.queue.delete(id)
    const match = this.active.get(id)
    if (!match || final(match.phase)) return
    const player = match.players.find((p) => p?.id === id)!
    player.connected = false
    player.missingBy = this.now() + GRACE
    if (match.phase === 'ready') player.ready = false
    this.broadcast(match)
  }

  tick(now = this.now()) {
    for (const match of this.matches.values()) {
      if (match.finishedAt !== undefined) {
        if (now - match.finishedAt > 600_000) {
          this.matches.delete(match.id)
          for (const p of match.players) if (p && this.active.get(p.id) === match) this.active.delete(p.id)
        }
        continue
      }
      const missing = match.players.some((p) => p && !p.connected)
      const expired = match.players.some((p) => p && !p.connected && now >= p.missingBy)
      if (expired || (match.phase === 'live' && missing && now >= match.endsAt)) {
        this.finish(match, match.phase === 'waiting' ? 'cancelled' : 'no-contest',
          'A player disconnected.', now)
      } else if (match.phase === 'ready' && now >= match.readyBy) {
        this.finish(match, 'cancelled', 'Both players must ready up in time.', now)
      } else if (match.phase === 'countdown' && now >= match.startsAt) {
        match.phase = 'live'
        this.broadcast(match)
      } else if (match.phase === 'live' && now >= match.endsAt) {
        const empty = match.players.every((p) => !p?.score)
        this.finish(match, empty ? 'no-contest' : 'result', empty ? 'No reps were accepted.' : undefined, now)
      }
    }
  }

  private pair(id: string, now: number): boolean {
    const entry = this.queue.get(id)!
    const gap = (other: Entry) => Math.abs(other.elo - entry.elo)
    const opponent = [...this.queue.values()]
      .filter((other) => other.id !== id && this.peers.has(other.id) &&
        entry.exercise === other.exercise && within(entry, gap(other)) && within(other, gap(other)))
      .sort((a, b) => gap(a) - gap(b) || a.since - b.since)[0]
    if (!opponent) return false
    this.queue.delete(id)
    this.queue.delete(opponent.id)
    const match = this.create(entry.exercise, true, opponent.id, this.ratings.profile(opponent.id)!.name)
    this.seat(match, id, this.ratings.profile(id)!.name)
    this.readyPhase(match, now)
    return true
  }

  private create(exercise: Exercise, ranked: boolean, id: string, name: string): Match {
    let code: string | undefined
    if (!ranked) {
      do { code = randomBytes(3).toString('hex').toUpperCase() }
      while ([...this.matches.values()].some((match) => match.code === code))
    }
    const match: Match = {
      id: randomUUID(), code, exercise, ranked, phase: 'waiting', players: [this.player(id, name, exercise)],
      readyBy: 0, countdownAt: 0, startsAt: 0, endsAt: 0, winner: null, ratings: [],
    }
    this.matches.set(match.id, match)
    this.active.set(id, match)
    return match
  }

  private seat(match: Match, id: string, name: string) {
    match.players[1] = this.player(id, name, match.exercise)
    this.active.set(id, match)
  }

  private player(id: string, name: string, exercise: Exercise): Player {
    return {
      id, name, elo: this.ratings.rating(id, exercise).elo, score: 0, ready: false,
      connected: true, missingBy: 0, lastRep: -Infinity, seen: new Set(),
    }
  }

  private readyPhase(match: Match, now: number) {
    match.phase = 'ready'
    match.readyBy = now + READY
    this.broadcast(match)
  }

  private finish(match: Match, phase: Phase, reason: string | undefined, now: number) {
    const [a, b] = match.players
    if (b) match.ratings = this.ratings.finish(match.id, match.exercise, [a.id, b.id],
      [a.elo, b.elo], [a.score, b.score], match.ranked && phase === 'result', phase)
    match.phase = phase
    match.finishedAt = now
    match.reason = reason
    if (phase === 'result' && b && a.score !== b.score) match.winner = a.score > b.score ? 0 : 1
    this.broadcast(match)
    for (const p of match.players) if (p) {
      const profile = this.ratings.profile(p.id)
      if (profile) this.peers.get(p.id)?.send({ type: 'profile', profile })
    }
  }

  private broadcast(match: Match) {
    for (const p of match.players) if (p && this.active.get(p.id) === match) this.state(p.id)
  }

  private state(id: string) {
    const entry = this.queue.get(id)
    const match = this.active.get(id)
    this.peers.get(id)?.send({
      type: 'state',
      search: entry ? { exercise: entry.exercise, since: entry.since, range: entry.range } : null,
      match: match ? {
        ...match, you: match.players.findIndex((p) => p?.id === id),
        players: match.players.flatMap((p) => p ? [{
          name: p.name, elo: p.elo, score: p.score, ready: p.ready, connected: p.connected,
        }] : []),
      } : null,
    })
  }
}
