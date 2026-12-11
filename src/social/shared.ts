import type { Exercise } from '../engine/types.ts'

/** Shared by the server and the app: friends, group challenges, posts and miss-day memes. */

export type FriendLook = { id: string; name: string; avatar: string | null; color: number; level: string | null }
export type FriendRequest = FriendLook & { at: number }
export type FriendsReply = {
  code: string
  friends: FriendLook[]
  incoming: FriendRequest[]
  outgoing: FriendRequest[]
  invites: ChallengeSummary[]
  challenges: ChallengeSummary[]
}
export type Streaks = { current: number; longest: number; activeToday: boolean }
export type SharedChallenge = ChallengeSummary & { theirStreak: number; yourStreak: number }
export type FriendProfile = FriendLook & { workout: Streaks; shared: SharedChallenge[]; friend: boolean }

export type ChallengeStatus = 'open' | 'active' | 'done'
export type MemberStatus = 'invited' | 'joined' | 'declined'
export type ChallengeSummary = {
  id: string; title: string; exercise: Exercise; target: number; days: number; tz: string
  status: ChallengeStatus; owner: FriendLook; joined: number; invited: number
  startDay: string | null; endDay: string | null; you: MemberStatus | null
}
export type Meme = { on: boolean; card: string | null; image: string | null; caption: string }
export type Member = FriendLook & {
  status: MemberStatus; today: number; done: boolean; streak: number; best: number
  joinedDay: string | null
}
export type Post = {
  id: number; kind: 'post' | 'miss'; author: FriendLook | null; text: string; image: string | null
  meme: { card: string | null; image: string | null; caption: string } | null; day: string | null; at: number
}
export type ChallengeView = ChallengeSummary & {
  today: string; dayNumber: number | null; deadline: number | null
  members: Member[]; posts: Post[]; meme: Meme | null
}

export const MAX_FRIENDS_PER_CHALLENGE = 11
export const CHALLENGE_DEFAULTS = { exercise: 'pushup' as Exercise, target: 30, days: 10, tz: 'Asia/Kolkata' }
export const TARGETS = [10, 20, 30, 50, 100]
export const DURATIONS = [3, 7, 10, 14, 30]
export const POST_TEXT_MAX = 500
export const CAPTION_MAX = 120
export const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'

/** Time zones offered when creating a challenge. Any valid IANA name is accepted. */
export const ZONES = ['Asia/Kolkata', 'Asia/Dubai', 'Asia/Singapore', 'Europe/London', 'America/New_York', 'UTC']

/** Built-in miss-day cards, drawn by the app (no outside images). */
export const MEME_CARDS = [
  { id: 'couch', title: 'Couch mode', caption: 'My warm-up has been extended by one business day.' },
  { id: 'snooze', title: 'Snoozed', caption: 'Hit snooze on my push-ups. Back tomorrow.' },
  { id: 'loading', title: 'Loading…', caption: 'Motivation loading. 12% complete.' },
  { id: 'rest', title: 'Unplanned rest day', caption: 'Recovery day. Very scientific. Totally planned.' },
] as const
export type MemeCard = typeof MEME_CARDS[number]['id']
export const isMemeCard = (value: unknown): value is MemeCard => MEME_CARDS.some((card) => card.id === value)

export function validZone(zone: unknown): zone is string {
  if (typeof zone !== 'string' || !zone || zone.length > 64) return false
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: zone })
    return true
  } catch {
    return false
  }
}

/** "Kolkata time", "New York time", "UTC". */
export function zoneName(zone: string): string {
  if (zone === 'UTC') return 'UTC'
  return `${zone.split('/').at(-1)!.replace(/_/g, ' ')} time`
}

/** The calendar date (YYYY-MM-DD) at a moment, in a time zone. */
export function localDay(at: number, zone: string): string {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' })
    .formatToParts(new Date(at))
  const get = (type: string) => parts.find((p) => p.type === type)!.value
  return `${get('year')}-${get('month')}-${get('day')}`
}

/** How far a time zone is ahead of UTC at a moment, in milliseconds. */
function zoneOffset(at: number, zone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric',
  }).formatToParts(new Date(at))
  const get = (type: string) => Number(parts.find((p) => p.type === type)!.value)
  const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'))
  return asUtc - Math.floor(at / 1000) * 1000
}

/** The moment a local day starts, in a time zone. */
export function dayStart(day: string, zone: string): number {
  const [y, m, d] = day.split('-').map(Number)
  const guess = Date.UTC(y, m - 1, d)
  const first = guess - zoneOffset(guess, zone)
  return guess - zoneOffset(first, zone)
}

export function addDays(day: string, days: number): string {
  const [y, m, d] = day.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10)
}

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000)
}

export const exerciseWord = (exercise: Exercise, count = 2) =>
  exercise === 'pushup' ? (count === 1 ? 'push-up' : 'push-ups') : (count === 1 ? 'squat' : 'squats')

/** The deal everyone sees before they join, in plain language. */
export function challengeTerms(c: { exercise: Exercise; target: number; days: number; tz: string }): string[] {
  return [
    `${c.target} ${exerciseWord(c.exercise, c.target)} a day for ${c.days} days. It starts once at least two people have joined.`,
    `Hit ${c.target} reps by midnight ${zoneName(c.tz)} to extend your challenge streak. Missing a day resets this challenge streak. If you enable a meme, your chosen card appears in this group’s feed.`,
    'Your overall workout streak is separate: missing a challenge day doesn’t mean you skipped training.',
  ]
}

export function challengeTitle(c: { exercise: Exercise; target: number; days: number }): string {
  return `${c.target} ${exerciseWord(c.exercise, c.target)} a day, ${c.days} days`
}

/** The group-only post when an opted-in member misses a day. */
export function missText(name: string, reps: number, target: number, streak: number, when: string): string {
  const first = name.split(' ')[0]
  const ended = streak > 0 ? ` Their ${streak}-day challenge streak ended.` : ' They missed the target.'
  return `${first} logged ${reps}/${target} ${when}.${ended}`
}
