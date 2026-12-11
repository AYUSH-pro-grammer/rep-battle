import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { BattleHub } from '../server/battle'
import { decodeImage, Social } from '../server/social'
import { openStore, type Store } from '../server/store'
import type { Answers } from '../src/account/types'
import type { Command, Message } from '../src/battle/protocol'
import { addDays, challengeTerms, dayStart, localDay, missText } from '../src/social/shared'

const ANSWERS: Answers = { frequency: 'weekly', pushups: '6-15', goals: ['fun'] }
const HOUR = 3_600_000
// 11:30 in Kolkata on 11 December 2026.
const START = Date.UTC(2026, 11, 11, 6, 0)
const PNG = 'data:image/png;base64,' + Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex').toString('base64')

describe('time zones', () => {
  it('finds the local day and when it starts', () => {
    expect(localDay(START, 'Asia/Kolkata')).toBe('2026-12-11')
    expect(localDay(Date.UTC(2026, 11, 11, 19, 0), 'Asia/Kolkata')).toBe('2026-12-12')
    expect(new Date(dayStart('2026-12-11', 'Asia/Kolkata')).toISOString()).toBe('2026-12-10T18:30:00.000Z')
    expect(new Date(dayStart('2026-07-01', 'America/New_York')).toISOString()).toBe('2026-07-01T04:00:00.000Z')
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
  })
  it('says the deal in plain language', () => {
    expect(challengeTerms({ exercise: 'pushup', target: 30, days: 10, tz: 'Asia/Kolkata' })[1]).toBe(
      'Hit 30 reps by midnight Kolkata time to extend your challenge streak. Missing a day resets this challenge streak. If you enable a meme, your chosen card appears in this group’s feed.')
    expect(missText('Sam Lee', 18, 30, 4, 'yesterday')).toBe('Sam logged 18/30 yesterday. Their 4-day challenge streak ended.')
  })
})

describe('friends, challenges and memes', () => {
  let store: Store
  let now: number
  beforeEach(() => {
    now = START
    store = openStore(':memory:', () => now)
  })
  afterEach(() => store.close())
  const social = () => store.social
  function person(name: string) {
    const user = store.accounts.createGuest()
    store.accounts.update(user.id, { name, level: 'Mover', answers: ANSWERS, onboarded: true })
    return user.id
  }
  function friends(a: string, b: string) {
    expect(social().request(a, social().code(b))).toEqual({ other: b, accepted: false })
    expect(social().respond(b, a, true)).toBe(true)
  }
  let n = 0
  const reps = (user: string, count: number, key = `set-${n++}`) =>
    store.records.add(user, { key, exercise: 'pushup', reps: count, seconds: 30 }, 'practice')

  it('adds friends by code, with requests to accept or decline', () => {
    const ayush = person('Ayush Kumar')
    const div = person('Divyanshu')
    const code = social().code(ayush)
    expect(code).toMatch(/^[A-Z2-9]{6}$/)
    expect(social().code(ayush)).toBe(code)
    expect(social().request(ayush, code)).toBe('That’s your own code. Send it to a friend.')
    expect(social().request(div, 'zzzzzz')).toBe('No one has that code. Check it and try again.')
    expect(social().request(div, code.toLowerCase())).toEqual({ other: ayush, accepted: false })
    expect(social().request(div, code)).toBe('Request already sent.')
    expect(social().friends(ayush).incoming.map((p) => p.name)).toEqual(['Divyanshu'])
    expect(social().profile(ayush, div, -330)).toBe('Add them as a friend to see their profile.')
    // Entering their code back accepts their request.
    expect(social().request(ayush, social().code(div))).toEqual({ other: div, accepted: true })
    expect(social().areFriends(ayush, div)).toBe(true)
    expect(social().friends(div).friends.map((p) => p.name)).toEqual(['Ayush Kumar'])

    const sam = person('Sam')
    social().request(sam, code)
    expect(social().respond(ayush, sam, false)).toBe(true)
    expect(social().areFriends(ayush, sam)).toBe(false)
    expect(social().friends(ayush).incoming).toEqual([])
  })

  it('shows a friend’s workout streak from saved activity', () => {
    const ayush = person('Ayush Kumar')
    const div = person('Divyanshu')
    friends(ayush, div)
    for (const daysAgo of [6, 5, 4, 2, 1, 0]) {
      now = START - daysAgo * 24 * HOUR
      reps(div, 5)
    }
    now = START
    const profile = social().profile(ayush, div, -330)
    if (typeof profile === 'string') throw new Error(profile)
    expect(profile).toMatchObject({ name: 'Divyanshu', level: 'Mover', workout: { current: 3, longest: 3, activeToday: true } })
  })

  it('runs a group challenge: invite, terms, join, progress and posts', () => {
    const ayush = person('Ayush Kumar')
    const div = person('Divyanshu')
    const stranger = person('Stranger')
    friends(ayush, div)
    const body = { friends: [div], exercise: 'pushup', target: 30, days: 10, tz: 'Asia/Kolkata' }
    expect(social().create(ayush, { ...body, friends: [stranger] })).toBe('You can only invite friends.')
    const c = social().create(ayush, body)
    if (typeof c === 'string') throw new Error(c)
    expect(c).toMatchObject({ status: 'open', joined: 1, invited: 1, title: '30 push-ups a day, 10 days' })
    expect(social().friends(div).invites.map((i) => i.id)).toEqual([c.id])
    expect(social().view(stranger, c.id)).toBe('That challenge isn’t open to you.')

    expect(social().answer(div, c.id, true)).toMatchObject({ status: 'active', startDay: '2026-12-11', endDay: '2026-12-20' })
    reps(ayush, 23)
    // A retried save of the same set counts once.
    reps(ayush, 7, 'finish-7')
    reps(ayush, 7, 'finish-7')
    const view = social().view(div, c.id)
    if (typeof view === 'string') throw new Error(view)
    expect(view.dayNumber).toBe(1)
    expect(view.members.map((m) => [m.name, m.today, m.done])).toEqual([['Ayush Kumar', 30, true], ['Divyanshu', 0, false]])
    expect(social().teammates(ayush, 'pushup').sort()).toEqual([ayush, div].sort())

    expect(social().post(stranger, c.id, { key: 'x', text: 'hi' })).toBe('Join the challenge to post.')
    expect(social().post(div, c.id, { key: 'p1', text: 'Day one done soon', image: PNG })).toBe(true)
    expect(social().post(div, c.id, { key: 'p1', text: 'Day one done soon', image: PNG })).toBe(true)
    const posts = (social().view(ayush, c.id) as { posts: { text: string; image: string | null }[] }).posts
    expect(posts).toHaveLength(1)
    const imageId = posts[0].image!.split('/').at(-1)!
    expect(social().image(ayush, imageId)?.mime).toBe('image/png')
    expect(social().image(stranger, imageId)).toBeNull()
  })

  it('after a missed day posts exactly one opted-in meme and only resets that challenge streak', () => {
    const ayush = person('Ayush Kumar')
    const sam = person('Sam')
    const priya = person('Priya')
    friends(ayush, sam)
    friends(ayush, priya)
    const c = social().create(ayush, { friends: [sam, priya], exercise: 'pushup', target: 30, days: 10, tz: 'Asia/Kolkata' })
    if (typeof c === 'string') throw new Error(c)
    social().answer(sam, c.id, true)
    social().answer(priya, c.id, true)
    expect(social().setMeme(sam, c.id, { on: true, card: 'couch', caption: 'My warm-up has been extended by one business day.' })).toBe(true)
    expect(social().setMeme(priya, c.id, { on: false })).toBe(true)
    expect(social().setMeme(ayush, c.id, { on: true, card: 'snooze' })).toBe(true)

    // Four good days for Sam, then 18/30. Ayush hits every day; Priya misses with memes off.
    for (let day = 0; day < 5; day++) {
      now = START + day * 24 * HOUR
      reps(ayush, 30)
      reps(sam, day < 4 ? 30 : 18)
      if (day < 4) reps(priya, 30)
      else reps(priya, 5)
    }
    now = START + 5 * 24 * HOUR
    social().close()
    social().close()
    // A restart opens a new instance on the same database.
    new Social(store.db, () => now).close()

    const view = social().view(ayush, c.id)
    if (typeof view === 'string') throw new Error(view)
    const misses = view.posts.filter((p) => p.kind === 'miss')
    expect(misses).toHaveLength(1)
    expect(misses[0]).toMatchObject({
      text: 'Sam logged 18/30 yesterday. Their 4-day challenge streak ended.',
      author: { name: 'Sam' }, meme: { card: 'couch', caption: 'My warm-up has been extended by one business day.' },
    })
    const streak = (name: string) => view.members.find((m) => m.name === name)!
    expect(streak('Sam')).toMatchObject({ streak: 0, best: 4 })
    expect(streak('Priya')).toMatchObject({ streak: 0, best: 4 })
    expect(streak('Ayush Kumar')).toMatchObject({ streak: 5, best: 5 })
    // Sam still trained, so the overall workout streak keeps going.
    friends(sam, priya)
    const profile = social().profile(priya, sam, -330)
    if (typeof profile === 'string') throw new Error(profile)
    expect(profile.workout.current).toBe(5)
  })

  it('accepts only real photos', () => {
    expect(decodeImage(PNG)).toMatchObject({ mime: 'image/png' })
    expect(decodeImage('data:image/png;base64,' + Buffer.from('not a picture').toString('base64'))).toBe('That file isn’t a photo.')
    expect(decodeImage('data:text/html;base64,PGI+')).toBe('Use a JPEG, PNG or WebP photo.')
  })
})

describe('friend match invites', () => {
  let store: Store
  let hub: BattleHub
  let now: number
  beforeEach(() => {
    now = START
    store = openStore(':memory:', () => now)
    hub = new BattleHub(store, () => now, () => 0.5)
  })
  afterEach(() => store.close())
  function client(name: string) {
    const user = store.accounts.createGuest()
    store.accounts.update(user.id, { name, level: 'Mover', answers: ANSWERS, onboarded: true })
    const messages: Message[] = []
    const peer = { send: (m: Message) => messages.push(m) }
    hub.connect(peer, user.id)
    const state = () => messages.filter((m) => m.type === 'state').at(-1) as Extract<Message, { type: 'state' }>
    return { id: user.id, messages, state, send: (cmd: Command) => hub.receive(peer, JSON.stringify(cmd)) }
  }

  it('sends a match to a friend; accepting takes both to the Ready screen', () => {
    const a = client('Ayush Kumar')
    const b = client('Divyanshu')
    a.send({ type: 'friend-match', friend: b.id, exercise: 'squat' })
    expect(a.messages.at(-1)).toEqual({ type: 'error', text: 'You can only send match invites to friends.' })
    store.social.request(a.id, store.social.code(b.id))
    store.social.respond(b.id, a.id, true)
    a.send({ type: 'friend-match', friend: b.id, exercise: 'squat' })
    expect(a.state().match).toMatchObject({ phase: 'waiting', exercise: 'squat', invitee: { name: 'Divyanshu' } })
    const invite = b.state().invites![0]
    expect(invite).toMatchObject({ exercise: 'squat', from: { name: 'Ayush Kumar' } })
    b.send({ type: 'accept', id: invite.id })
    expect(a.state().match).toMatchObject({ phase: 'ready', ranked: false })
    expect(b.state().match).toMatchObject({ phase: 'ready', you: 1 })
    expect(b.state().invites).toEqual([])
  })

  it('tells the sender when their friend declines', () => {
    const a = client('Ayush Kumar')
    const b = client('Divyanshu')
    store.social.request(a.id, store.social.code(b.id))
    store.social.respond(b.id, a.id, true)
    a.send({ type: 'friend-match', friend: b.id, exercise: 'pushup' })
    b.send({ type: 'decline', id: b.state().invites![0].id })
    expect(a.state().match).toMatchObject({ phase: 'cancelled', reason: 'Divyanshu can’t play right now.' })
    expect(b.state().invites).toEqual([])
    hub.nudge([a.id])
    expect(a.messages.at(-1)).toEqual({ type: 'social' })
  })
})
