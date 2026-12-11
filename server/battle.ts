import { randomBytes, randomUUID } from 'node:crypto'
import {
  ROUND_SECONDS, type BattlePlayer, type Command, type Level, type MatchView, type Message, type Phase,
  type Profile, type Search,
} from '../src/battle/protocol.ts'
import type { Exercise } from '../src/engine/types.ts'
import { isExercise } from './records.ts'
import type { Store } from './store.ts'

export type Peer = { send: (message: Message) => void; close?: () => void }
type Player = BattlePlayer & { id: string; missingBy: number; lastRep: number; seen: Set<string>; nextRepAt?: number; pace?: number }
type Match = Omit<MatchView, 'you' | 'players' | 'invitee'> & { players: [Player, Player?]; finishedAt?: number; invitee?: string; inviteBy?: number }
type Entry = Search & { id: string; elo: number }
const READY = 20_000
/** How long a friend has to answer a match invite. */
const INVITE = 120_000
const GRACE = 5_000
const COUNTDOWN = 3_000
const ROUND = ROUND_SECONDS * 1000
/** Reps Rep Bot aims for in a round, by the level of the person it plays. */
const BOT_REPS: Record<Level, number> = { Starter: 10, Mover: 15, Athlete: 20, Titan: 25 }
const validRange = (value: unknown) => value === 100 || value === 500 || value === 'any'
const final = (phase: Phase) => ['result', 'cancelled', 'no-contest'].includes(phase)
const within = (entry: Entry, gap: number) => entry.range === 'any' || gap <= entry.range

export class BattleHub {
  private peers = new Map<string, Peer>()
  private identity = new Map<Peer, string>()
  private queue = new Map<string, Entry>()
  private active = new Map<string, Match>()
  private matches = new Map<string, Match>()

  constructor(readonly store: Store, private now = Date.now, private random = Math.random) {}

  /** A signed-in person opened the battle connection. */
  connect(peer: Peer, id: string) {
    const now = this.now()
    this.tick(now)
    const previous = this.peers.get(id)
    this.peers.set(id, peer)
    this.identity.set(peer, id)
    if (previous && previous !== peer) {
      this.identity.delete(previous)
      previous.send({ type: 'error', text: 'Rep Battle is open in another tab.' })
      previous.close?.()
    }
    const match = this.active.get(id)
    const player = match?.players.find((p) => p?.id === id)
    if (player && match && !final(match.phase)) {
      player.missingBy = 0
      player.connected = true
    }
    peer.send({ type: 'hello', profile: this.store.ratings.profile(id) })
    if (match) this.broadcast(match)
    else this.state(id)
  }

  /** Tells people their friends or challenges changed, so their screens fetch again. */
  nudge(ids: Iterable<string>) {
    for (const id of new Set(ids)) this.peers.get(id)?.send({ type: 'social' })
  }

  /** Sends a fresh profile after the person edits it. */
  refresh(id: string) {
    this.peers.get(id)?.send({ type: 'profile', profile: this.store.ratings.profile(id) })
  }

  /** Closes someone's connection, after they sign out or delete their account. */
  kick(id: string) {
    const peer = this.peers.get(id)
    if (!peer) return
    this.disconnect(peer)
    peer.close?.()
  }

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
    const id = this.identity.get(peer)
    if (!id || this.peers.get(id) !== peer) return
    const profile = this.store.ratings.profile(id)
    if (!profile) return
    const match = this.active.get(id)
    const error = (text: string) => peer.send({ type: 'error', text })
    switch (cmd.type) {
      case 'board':
        if (isExercise(cmd.exercise)) peer.send({ type: 'board', board: this.store.ratings.board(id, cmd.exercise) })
        return
      case 'friend-match': {
        if (match && !final(match.phase)) return error('Leave your current match first.')
        if (!isExercise(cmd.exercise) || typeof cmd.friend !== 'string') return
        if (!this.store.social.areFriends(id, cmd.friend)) return error('You can only send match invites to friends.')
        const busy = this.active.get(cmd.friend)
        if (busy && !final(busy.phase)) return error('Your friend is in a match right now. Try again in a minute.')
        this.queue.delete(id)
        const room = this.create(cmd.exercise, false, id, profile)
        room.invitee = cmd.friend
        room.inviteBy = now + INVITE
        this.broadcast(room)
        this.state(cmd.friend)
        return
      }
      case 'accept':
      case 'decline': {
        const room = this.matches.get(String(cmd.id))
        if (!room || room.invitee !== id || room.phase !== 'waiting') return error('That invite has ended.')
        if (cmd.type === 'decline') {
          const name = profile.name.split(' ')[0]
          this.finish(room, 'cancelled', `${name} can’t play right now.`, now)
          this.state(id)
          return
        }
        if (match && !final(match.phase)) return error('Leave your current match first.')
        if (!room.players[0].connected) return error('Your friend went offline. Ask them to send it again.')
        this.queue.delete(id)
        this.seat(room, id, profile)
        this.readyPhase(room, now)
        return
      }
      case 'queue':
      case 'invite':
      case 'bot':
      case 'join': {
        if (match && !final(match.phase)) return error('Leave your current match first.')
        if (this.queue.has(id) && cmd.type !== 'bot') return error('Cancel your search first.')
        if (cmd.type === 'join') {
          const code = typeof cmd.code === 'string' ? cmd.code.trim().toUpperCase() : ''
          const room = [...this.matches.values()].find((m) => m.code === code && m.phase === 'waiting')
          if (!room || !room.players[0].connected) return error('That invite code isn’t open. Check it and try again.')
          if (room.players[0].id === id) return error('That’s your own invite. Send it to a friend.')
          this.seat(room, id, profile)
          this.readyPhase(room, now)
          return
        }
        if (!isExercise(cmd.exercise)) return
        if (cmd.type === 'queue' && cmd.range !== undefined && !validRange(cmd.range)) return error('Choose an available Elo range.')
        this.active.delete(id)
        this.queue.delete(id)
        if (cmd.type === 'queue') {
          this.queue.set(id, { id, elo: profile.ratings[cmd.exercise].elo, exercise: cmd.exercise, since: now, range: cmd.range ?? 100 })
          if (!this.pair(id, now)) this.state(id)
        } else if (cmd.type === 'bot') {
          const room = this.create(cmd.exercise, false, id, profile)
          room.bot = true
          room.players[1] = this.bot(room, profile)
          this.readyPhase(room, now)
        } else {
          this.broadcast(this.create(cmd.exercise, false, id, profile))
        }
        return
      }
      case 'range': {
        const entry = this.queue.get(id)
        if (!entry || !validRange(cmd.range)) return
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
          this.finish(match, 'cancelled', 'A camera stopped before the start.', now)
        }
        if (match.phase !== 'ready') return
        player.ready = cmd.camera
        if (match.players.every((p) => p?.ready && p.connected)) {
          match.phase = 'countdown'
          match.countdownAt = now
          match.startsAt = now + COUNTDOWN
          match.endsAt = match.startsAt + ROUND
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
    if (match.invitee && !match.players[1]) this.state(match.invitee)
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
      } else if (match.phase === 'waiting' && match.inviteBy && now >= match.inviteBy) {
        this.finish(match, 'cancelled', 'Your friend didn’t answer in time.', now)
      } else if (match.phase === 'ready' && now >= match.readyBy) {
        this.finish(match, 'cancelled', 'Both players must get ready in time.', now)
      } else if (match.phase === 'countdown' && now >= match.startsAt) {
        match.phase = 'live'
        this.botReps(match, now)
        this.broadcast(match)
      } else if (match.phase === 'live' && now >= match.endsAt) {
        this.botReps(match, match.endsAt)
        const empty = match.players.every((p) => !p?.score)
        this.finish(match, empty ? 'no-contest' : 'result', empty ? 'No reps were counted.' : undefined, now)
      } else if (match.phase === 'live' && this.botReps(match, now)) {
        this.broadcast(match)
      }
    }
  }

  /** Rep Bot's reps up to a time. Returns whether its score changed. */
  private botReps(match: Match, until: number): boolean {
    const bot = match.players[1]
    if (!bot?.bot || !bot.pace) return false
    const gap = () => (ROUND / bot.pace!) * (0.7 + this.random() * 0.6)
    bot.nextRepAt ??= match.startsAt + gap() / 2
    const before = bot.score
    while (bot.nextRepAt <= until && bot.nextRepAt < match.endsAt) {
      bot.score++
      bot.nextRepAt += gap()
    }
    return bot.score !== before
  }

  private pair(id: string, now: number): boolean {
    const entry = this.queue.get(id)!
    const gap = (other: Entry) => Math.abs(other.elo - entry.elo)
    const candidates = [...this.queue.values()]
      .filter((other) => other.id !== id && this.peers.has(other.id) &&
        entry.exercise === other.exercise && within(entry, gap(other)) && within(other, gap(other)))
      .sort((a, b) => gap(a) - gap(b) || a.since - b.since)
    for (const opponent of candidates) {
      const theirs = this.store.ratings.profile(opponent.id)
      const mine = this.store.ratings.profile(id)
      if (!theirs) {
        this.queue.delete(opponent.id)
        continue
      }
      if (!mine) return false
      this.queue.delete(id)
      this.queue.delete(opponent.id)
      const match = this.create(entry.exercise, true, opponent.id, theirs)
      this.seat(match, id, mine)
      this.readyPhase(match, now)
      return true
    }
    return false
  }

  private create(exercise: Exercise, ranked: boolean, id: string, profile: Profile): Match {
    let code: string | undefined
    if (!ranked) {
      do { code = randomBytes(3).toString('hex').toUpperCase() }
      while ([...this.matches.values()].some((match) => match.code === code))
    }
    const match: Match = {
      id: randomUUID(), code, exercise, ranked, phase: 'waiting', players: [this.player(id, profile, exercise)],
      readyBy: 0, countdownAt: 0, startsAt: 0, endsAt: 0, winner: null, ratings: [],
    }
    this.matches.set(match.id, match)
    this.active.set(id, match)
    return match
  }

  private seat(match: Match, id: string, profile: Profile) {
    match.players[1] = this.player(id, profile, match.exercise)
    this.active.set(id, match)
  }

  private player(id: string, profile: Profile, exercise: Exercise): Player {
    return {
      id, name: profile.name, avatar: profile.avatar, color: profile.color, level: profile.level,
      elo: profile.ratings[exercise].elo, score: 0, ready: false,
      connected: true, missingBy: 0, lastRep: -Infinity, seen: new Set(),
    }
  }

  private bot(match: Match, against: Profile): Player {
    const pace = BOT_REPS[against.level] + Math.round(this.random() * 4 - 2)
    return {
      id: `bot:${match.id}`, name: 'Rep Bot', avatar: null, color: 5, level: against.level, bot: true,
      elo: against.ratings[match.exercise].elo, score: 0, ready: true, connected: true,
      missingBy: 0, lastRep: -Infinity, seen: new Set(), pace,
    }
  }

  private readyPhase(match: Match, now: number) {
    match.phase = 'ready'
    match.readyBy = now + READY
    this.broadcast(match)
  }

  private finish(match: Match, phase: Phase, reason: string | undefined, now: number) {
    const [a, b] = match.players
    if (b && !match.bot) match.ratings = this.store.ratings.finish(match.id, match.exercise, [a.id, b.id],
      [a.elo, b.elo], [a.score, b.score], match.ranked && phase === 'result', phase)
    match.phase = phase
    match.finishedAt = now
    match.reason = reason
    if (phase === 'result' && b && a.score !== b.score) match.winner = a.score > b.score ? 0 : 1
    if (phase === 'result') {
      for (const p of match.players) if (p && !p.bot && p.score > 0) {
        this.store.records.add(p.id, { key: `match:${match.id}`, exercise: match.exercise, reps: p.score, seconds: ROUND_SECONDS }, 'match')
      }
    }
    this.broadcast(match)
    if (match.invitee && !match.players[1]) this.state(match.invitee)
    for (const p of match.players) if (p && !p.bot) this.refresh(p.id)
  }

  private broadcast(match: Match) {
    for (const p of match.players) if (p && this.active.get(p.id) === match) this.state(p.id)
  }

  private state(id: string) {
    const peer = this.peers.get(id)
    if (!peer) return
    const entry = this.queue.get(id)
    const match = this.active.get(id)
    const invitee = match?.invitee && !match.players[1] ? this.store.ratings.profile(match.invitee) : null
    const invites = [...this.matches.values()].filter((m) => m.invitee === id && m.phase === 'waiting' && m.players[0].connected)
      .map((m) => ({ id: m.id, exercise: m.exercise, expiresAt: m.inviteBy ?? 0,
        from: { name: m.players[0].name, avatar: m.players[0].avatar, color: m.players[0].color } }))
    peer.send({
      type: 'state',
      search: entry ? { exercise: entry.exercise, since: entry.since, range: entry.range } : null,
      match: match ? {
        id: match.id, exercise: match.exercise, phase: match.phase, ranked: match.ranked, bot: match.bot,
        code: match.code, readyBy: match.readyBy, countdownAt: match.countdownAt, startsAt: match.startsAt,
        endsAt: match.endsAt, winner: match.winner, ratings: match.ratings, reason: match.reason,
        invitee: invitee ? { name: invitee.name, avatar: invitee.avatar, color: invitee.color } : undefined,
        you: match.players.findIndex((p) => p?.id === id),
        players: match.players.flatMap((p) => p ? [{
          name: p.name, avatar: p.avatar, color: p.color, level: p.level, bot: p.bot,
          elo: p.elo, score: p.score, ready: p.ready, connected: p.connected,
        }] : []),
      } : null,
      invites,
    })
  }
}
