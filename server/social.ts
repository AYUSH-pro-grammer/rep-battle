import { randomInt, randomUUID } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import type { Exercise } from '../src/engine/types.ts'
import {
  addDays, CAPTION_MAX, CODE_ALPHABET, dayStart, daysBetween, isMemeCard, localDay,
  MAX_FRIENDS_PER_CHALLENGE, missText, POST_TEXT_MAX, validZone,
  type ChallengeStatus, type ChallengeSummary, type ChallengeView, type FriendLook, type FriendProfile,
  type FriendsReply, type Member, type MemberStatus, type Post, type Streaks,
} from '../src/social/shared.ts'
import { avatarUrl } from './accounts.ts'
import { isExercise } from './records.ts'

const DAY = 86_400_000
const MAX_IMAGE = 1_500_000
type Row = Record<string, unknown>

/** A photo sent as a data URL. Returns the bytes, or what was wrong. */
export function decodeImage(value: unknown): { mime: string; data: Buffer } | string {
  if (typeof value !== 'string') return 'Choose a photo.'
  const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(value)
  if (!match) return 'Use a JPEG, PNG or WebP photo.'
  const data = Buffer.from(match[2], 'base64')
  if (!data.length || data.length > MAX_IMAGE) return 'That photo is too large. Try a smaller one.'
  const jpeg = data[0] === 0xff && data[1] === 0xd8
  const png = data.subarray(0, 4).toString('hex') === '89504e47'
  const webp = data.subarray(0, 4).toString() === 'RIFF' && data.subarray(8, 12).toString() === 'WEBP'
  if (!jpeg && !png && !webp) return 'That file isn’t a photo.'
  return { mime: jpeg ? 'image/jpeg' : png ? 'image/png' : 'image/webp', data }
}

const imageUrl = (id: unknown) => (id ? `/api/images/${String(id)}` : null)

/** Friends, their streaks, group challenges, posts and miss-day memes. */
export class Social {
  constructor(private db: DatabaseSync, private now = Date.now) {}

  private look(row: Row | undefined): FriendLook | null {
    if (!row) return null
    return {
      id: String(row.id), name: String(row.name ?? 'Player'), color: Number(row.color) || 0,
      avatar: avatarUrl(String(row.id), Number(row.avatar_version) || 0), level: row.level ? String(row.level) : null,
    }
  }
  private user(id: string): FriendLook | null {
    return this.look(this.db.prepare('SELECT id, name, color, avatar_version, level FROM users WHERE id = ?').get(id))
  }

  // Friends -----------------------------------------------------------------

  /** Someone's own shareable code, made the first time they ask. */
  code(user: string): string {
    const row = this.db.prepare('SELECT friend_code FROM users WHERE id = ?').get(user)
    if (row?.friend_code) return String(row.friend_code)
    for (;;) {
      const code = Array.from({ length: 6 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join('')
      try {
        this.db.prepare('UPDATE users SET friend_code = ? WHERE id = ?').run(code, user)
        return code
      } catch { /* taken; try another */ }
    }
  }

  areFriends(a: string, b: string): boolean {
    return Boolean(this.db.prepare(`SELECT 1 FROM friends WHERE status = 'accepted'
      AND ((requester = ? AND addressee = ?) OR (requester = ? AND addressee = ?))`).get(a, b, b, a))
  }

  friendIds(user: string): string[] {
    return this.db.prepare(`SELECT CASE WHEN requester = ? THEN addressee ELSE requester END AS id
      FROM friends WHERE status = 'accepted' AND (requester = ? OR addressee = ?)`).all(user, user, user).map((r) => String(r.id))
  }

  /** Sends a request by code, or accepts theirs if they already asked. Returns who to tell, or what was wrong. */
  request(user: string, rawCode: unknown): { other: string; accepted: boolean } | string {
    const code = typeof rawCode === 'string' ? rawCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '') : ''
    if (code.length !== 6) return 'Friend codes have 6 letters and numbers.'
    const row = this.db.prepare('SELECT id FROM users WHERE friend_code = ? AND onboarded = 1').get(code)
    if (!row) return 'No one has that code. Check it and try again.'
    const other = String(row.id)
    if (other === user) return 'That’s your own code. Send it to a friend.'
    if (this.areFriends(user, other)) return 'You’re already friends.'
    if (this.db.prepare(`SELECT 1 FROM friends WHERE requester = ? AND addressee = ?`).get(user, other)) return 'Request already sent.'
    if (this.db.prepare(`SELECT 1 FROM friends WHERE requester = ? AND addressee = ?`).get(other, user)) {
      this.respond(user, other, true)
      return { other, accepted: true }
    }
    this.db.prepare(`INSERT INTO friends (requester, addressee, status, at) VALUES (?, ?, 'pending', ?)`).run(user, other, this.now())
    return { other, accepted: false }
  }

  /** Accepts or declines a request someone sent. */
  respond(user: string, from: string, accept: boolean): boolean {
    const pending = this.db.prepare(`SELECT 1 FROM friends WHERE requester = ? AND addressee = ? AND status = 'pending'`).get(from, user)
    if (!pending) return false
    if (accept) this.db.prepare(`UPDATE friends SET status = 'accepted', at = ? WHERE requester = ? AND addressee = ?`).run(this.now(), from, user)
    else this.db.prepare('DELETE FROM friends WHERE requester = ? AND addressee = ?').run(from, user)
    return true
  }

  friends(user: string): FriendsReply {
    const people = (sql: string) => this.db.prepare(sql).all(user).map((r) => ({ ...this.look(r)!, at: Number(r.at) }))
    const cols = 'users.id, users.name, users.color, users.avatar_version, users.level, friends.at'
    const friends = this.friendIds(user).map((id) => this.user(id)).filter((f): f is FriendLook => Boolean(f))
      .sort((a, b) => a.name.localeCompare(b.name))
    const mine = this.summaries(user)
    return {
      code: this.code(user),
      friends,
      incoming: people(`SELECT ${cols} FROM friends JOIN users ON users.id = requester WHERE addressee = ? AND status = 'pending' ORDER BY friends.at DESC`),
      outgoing: people(`SELECT ${cols} FROM friends JOIN users ON users.id = addressee WHERE requester = ? AND status = 'pending' ORDER BY friends.at DESC`),
      invites: mine.filter((c) => c.you === 'invited' && c.status !== 'done'),
      challenges: mine.filter((c) => c.you === 'joined'),
    }
  }

  /**
   * Days in a row with any saved training: sets, camera games or program
   * drills. tz is the viewer's getTimezoneOffset(), as for records.
   */
  workoutStreak(user: string, tz: number): Streaks {
    const offset = Number.isInteger(tz) && Math.abs(tz) <= 14 * 60 ? tz * 60_000 : 0
    const days = this.db.prepare(`SELECT DISTINCT CAST((at - ?) / ${DAY} AS INTEGER) AS day FROM (
        SELECT at FROM sets WHERE user = ? UNION ALL SELECT at FROM activities WHERE user = ?
        UNION ALL SELECT at FROM drill_logs WHERE user = ?) ORDER BY day`)
      .all(offset, user, user, user).map((r) => Number(r.day))
    const set = new Set(days)
    const today = Math.floor((this.now() - offset) / DAY)
    let current = 0
    for (let day = set.has(today) ? today : today - 1; set.has(day); day--) current++
    let longest = 0
    let run = 0
    for (let i = 0; i < days.length; i++) {
      run = i > 0 && days[i] === days[i - 1] + 1 ? run + 1 : 1
      longest = Math.max(longest, run)
    }
    return { current, longest, activeToday: set.has(today) }
  }

  profile(viewer: string, id: string, tz: number): FriendProfile | string {
    const person = this.user(id)
    if (!person) return 'That player isn’t here any more.'
    const friend = this.areFriends(viewer, id)
    if (!friend && viewer !== id) return 'Add them as a friend to see their profile.'
    this.close()
    const shared = this.db.prepare(`SELECT a.challenge, a.streak AS mine, b.streak AS theirs FROM challenge_members a
      JOIN challenge_members b ON a.challenge = b.challenge AND b.user = ?
      WHERE a.user = ? AND a.status != 'declined' AND b.status != 'declined'`).all(id, viewer)
    return {
      ...person, friend, workout: this.workoutStreak(id, tz),
      shared: shared.flatMap((r) => {
        const summary = this.summary(String(r.challenge), viewer)
        if (!summary) return []
        const live = (user: string, stored: number) => stored + (summary.status === 'active' && this.today(summary, user) >= summary.target ? 1 : 0)
        return [{ ...summary, theirStreak: live(id, Number(r.theirs)), yourStreak: live(viewer, Number(r.mine)) }]
      }),
    }
  }

  // Challenges --------------------------------------------------------------

  create(owner: string, body: Record<string, unknown>): ChallengeSummary | string {
    const { exercise, target, days, tz } = body
    if (!isExercise(exercise)) return 'Pick push-ups or squats.'
    if (typeof target !== 'number' || !Number.isInteger(target) || target < 1 || target > 500) return 'Set a daily target from 1 to 500 reps.'
    if (typeof days !== 'number' || !Number.isInteger(days) || days < 1 || days > 30) return 'Pick a duration from 1 to 30 days.'
    if (!validZone(tz)) return 'Pick a time zone.'
    const invited = Array.isArray(body.friends) ? [...new Set(body.friends.filter((f): f is string => typeof f === 'string'))] : []
    if (!invited.length) return 'Pick at least one friend.'
    if (invited.length > MAX_FRIENDS_PER_CHALLENGE) return `Invite up to ${MAX_FRIENDS_PER_CHALLENGE} friends.`
    if (invited.some((f) => !this.areFriends(owner, f))) return 'You can only invite friends.'
    const id = randomUUID()
    const today = localDay(this.now(), tz)
    this.db.exec('BEGIN IMMEDIATE')
    try {
      this.db.prepare(`INSERT INTO challenges (id, owner, exercise, target, days, tz, status, created_at) VALUES (?, ?, ?, ?, ?, ?, 'open', ?)`)
        .run(id, owner, exercise, target, days, tz, this.now())
      this.db.prepare(`INSERT INTO challenge_members (challenge, user, status, joined_day) VALUES (?, ?, 'joined', ?)`).run(id, owner, today)
      const invite = this.db.prepare(`INSERT INTO challenge_members (challenge, user, status) VALUES (?, ?, 'invited')`)
      for (const friend of invited) invite.run(id, friend)
      this.db.exec('COMMIT')
    } catch (error) {
      this.db.exec('ROLLBACK')
      throw error
    }
    return this.summary(id, owner)!
  }

  /** Joins or declines an invite. The challenge starts once two people have joined. */
  answer(user: string, id: string, join: boolean): ChallengeSummary | string {
    const c = this.db.prepare('SELECT * FROM challenges WHERE id = ?').get(id)
    const member = this.db.prepare('SELECT status FROM challenge_members WHERE challenge = ? AND user = ?').get(id, user)
    if (!c || !member) return 'That challenge isn’t open to you.'
    if (c.status === 'done') return 'That challenge has finished.'
    if (member.status === 'joined') return this.summary(id, user)!
    const today = localDay(this.now(), String(c.tz))
    this.db.exec('BEGIN IMMEDIATE')
    try {
      this.db.prepare('UPDATE challenge_members SET status = ?, joined_day = ? WHERE challenge = ? AND user = ?')
        .run(join ? 'joined' : 'declined', join ? today : null, id, user)
      const joined = Number(this.db.prepare(`SELECT COUNT(*) AS n FROM challenge_members WHERE challenge = ? AND status = 'joined'`).get(id)!.n)
      if (c.status === 'open' && joined >= 2) {
        this.db.prepare(`UPDATE challenges SET status = 'active', start_day = ? WHERE id = ?`).run(today, id)
        this.db.prepare(`UPDATE challenge_members SET joined_day = ? WHERE challenge = ? AND status = 'joined'`).run(today, id)
      }
      this.db.exec('COMMIT')
    } catch (error) {
      this.db.exec('ROLLBACK')
      throw error
    }
    return this.summary(id, user)!
  }

  /** Everyone in a challenge who hasn't declined, to tell them something changed. */
  members(id: string): string[] {
    return this.db.prepare(`SELECT user FROM challenge_members WHERE challenge = ? AND status != 'declined'`).all(id).map((r) => String(r.user))
  }

  /** Everyone sharing an active challenge with this person, for the exercise they just did. */
  teammates(user: string, exercise: Exercise): string[] {
    return this.db.prepare(`SELECT DISTINCT b.user FROM challenge_members a
      JOIN challenges c ON c.id = a.challenge AND c.status = 'active' AND c.exercise = ?
      JOIN challenge_members b ON b.challenge = a.challenge AND b.status = 'joined'
      WHERE a.user = ? AND a.status = 'joined'`).all(exercise, user).map((r) => String(r.user))
  }

  private role(id: string, user: string): MemberStatus | null {
    const row = this.db.prepare('SELECT status FROM challenge_members WHERE challenge = ? AND user = ?').get(id, user)
    return row ? (String(row.status) as MemberStatus) : null
  }

  private summaries(user: string): ChallengeSummary[] {
    this.close()
    return this.db.prepare(`SELECT challenge FROM challenge_members m JOIN challenges c ON c.id = m.challenge
      WHERE m.user = ? AND m.status != 'declined' ORDER BY c.status = 'done', c.created_at DESC`).all(user)
      .map((r) => this.summary(String(r.challenge), user)).filter((c): c is ChallengeSummary => Boolean(c))
  }

  private summary(id: string, user: string): ChallengeSummary | null {
    const c = this.db.prepare('SELECT * FROM challenges WHERE id = ?').get(id)
    if (!c) return null
    const count = (status: string) => Number(this.db.prepare('SELECT COUNT(*) AS n FROM challenge_members WHERE challenge = ? AND status = ?').get(id, status)!.n)
    const exercise = String(c.exercise) as Exercise
    const target = Number(c.target)
    const days = Number(c.days)
    const startDay = c.start_day ? String(c.start_day) : null
    return {
      id, exercise, target, days, tz: String(c.tz), status: String(c.status) as ChallengeStatus,
      title: `${target} ${exercise === 'pushup' ? 'push-ups' : 'squats'} a day, ${days} days`,
      owner: this.user(String(c.owner)) ?? { id: '', name: 'Player', avatar: null, color: 0, level: null },
      joined: count('joined'), invited: count('invited'),
      startDay, endDay: startDay ? addDays(startDay, days - 1) : null, you: this.role(id, user),
    }
  }

  /** Reps of the challenge's exercise someone saved on a local day. */
  private reps(user: string, exercise: Exercise, day: string, tz: string): number {
    const from = dayStart(day, tz)
    const to = dayStart(addDays(day, 1), tz)
    return Number(this.db.prepare(`SELECT COALESCE(SUM(reps), 0) AS reps FROM sets WHERE user = ? AND exercise = ? AND at >= ? AND at < ?`)
      .get(user, exercise, from, to)!.reps)
  }
  private today(c: ChallengeSummary, user: string): number {
    return this.reps(user, c.exercise, localDay(this.now(), c.tz), c.tz)
  }

  view(user: string, id: string): ChallengeView | string {
    this.close()
    const c = this.summary(id, user)
    if (!c || !c.you || c.you === 'declined') return 'That challenge isn’t open to you.'
    const today = localDay(this.now(), c.tz)
    const running = c.status === 'active' && c.startDay !== null && today >= c.startDay && today <= c.endDay!
    const members: Member[] = this.db.prepare(`SELECT m.*, u.id, u.name, u.color, u.avatar_version, u.level FROM challenge_members m
      JOIN users u ON u.id = m.user WHERE m.challenge = ? AND m.status != 'declined'
      ORDER BY m.status = 'invited', u.name`).all(id).map((r) => {
      const reps = r.status === 'joined' ? this.reps(String(r.id), c.exercise, today, c.tz) : 0
      const done = running && r.status === 'joined' && reps >= c.target
      return {
        ...this.look(r)!, status: String(r.status) as MemberStatus, today: reps, done,
        streak: Number(r.streak) + (done ? 1 : 0), best: Math.max(Number(r.best), Number(r.streak) + (done ? 1 : 0)),
        joinedDay: r.joined_day ? String(r.joined_day) : null,
      }
    })
    const mine = this.db.prepare('SELECT * FROM challenge_members WHERE challenge = ? AND user = ?').get(id, user)!
    const posts: Post[] = this.db.prepare(`SELECT p.*, u.id AS uid, u.name, u.color, u.avatar_version, u.level FROM posts p
      LEFT JOIN users u ON u.id = p.user WHERE p.challenge = ? ORDER BY p.at DESC, p.id DESC LIMIT 100`).all(id).map((r) => {
      const meme = r.meme ? JSON.parse(String(r.meme)) as { card: string | null; image: string | null; caption: string } : null
      return {
        id: Number(r.id), kind: r.kind === 'miss' ? 'miss' : 'post', text: String(r.text), image: imageUrl(r.image),
        author: r.uid ? this.look({ ...r, id: r.uid }) : null, day: r.day ? String(r.day) : null, at: Number(r.at),
        meme: meme ? { ...meme, image: imageUrl(meme.image) } : null,
      }
    })
    return {
      ...c, today, members, posts,
      dayNumber: running ? daysBetween(c.startDay!, today) + 1 : null,
      deadline: running ? dayStart(addDays(today, 1), c.tz) : null,
      meme: c.you === 'joined' ? {
        on: Boolean(mine.meme_on), card: mine.meme_card ? String(mine.meme_card) : null,
        image: imageUrl(mine.meme_image), caption: String(mine.meme_caption ?? ''),
      } : null,
    }
  }

  private storeImage(challenge: string, owner: string, value: unknown): string | { id: string } {
    const image = decodeImage(value)
    if (typeof image === 'string') return image
    const id = randomUUID()
    this.db.prepare('INSERT INTO images (id, challenge, owner, mime, data, at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(id, challenge, owner, image.mime, image.data, this.now())
    return { id }
  }

  /** A photo, for members of the challenge it was posted in. */
  image(user: string, id: string): { mime: string; data: Buffer } | null {
    const row = this.db.prepare(`SELECT i.mime, i.data FROM images i JOIN challenge_members m
      ON m.challenge = i.challenge AND m.user = ? AND m.status != 'declined' WHERE i.id = ?`).get(user, id)
    return row ? { mime: String(row.mime), data: Buffer.from(row.data as Uint8Array) } : null
  }

  /** Posts once per key, so a retried send doesn't post twice. */
  post(user: string, id: string, body: Record<string, unknown>): true | string {
    if (this.role(id, user) !== 'joined') return 'Join the challenge to post.'
    const key = body.key
    if (typeof key !== 'string' || !key || key.length > 80) return 'Missing post ID.'
    const text = typeof body.text === 'string' ? body.text.trim().slice(0, POST_TEXT_MAX) : ''
    if (!text && !body.image) return 'Write something or add a photo.'
    if (this.db.prepare('SELECT 1 FROM posts WHERE challenge = ? AND key = ?').get(id, `post:${user}:${key}`)) return true
    let image: string | null = null
    if (body.image) {
      const stored = this.storeImage(id, user, body.image)
      if (typeof stored === 'string') return stored
      image = stored.id
    }
    this.db.prepare(`INSERT OR IGNORE INTO posts (challenge, user, kind, key, text, image, at) VALUES (?, ?, 'post', ?, ?, ?, ?)`)
      .run(id, user, `post:${user}:${key}`, text, image, this.now())
    return true
  }

  /** Someone's miss-day meme: on or off, a built-in card or their own photo, and a caption. */
  setMeme(user: string, id: string, body: Record<string, unknown>): true | string {
    if (this.role(id, user) !== 'joined') return 'Join the challenge first.'
    const on = body.on === true
    const caption = typeof body.caption === 'string' ? body.caption.trim().slice(0, CAPTION_MAX) : ''
    if (!on) {
      this.db.prepare('UPDATE challenge_members SET meme_on = 0 WHERE challenge = ? AND user = ?').run(id, user)
      return true
    }
    let card: string | null = null
    let image: string | null = null
    if (body.image === 'keep') {
      const row = this.db.prepare('SELECT meme_image FROM challenge_members WHERE challenge = ? AND user = ?').get(id, user)
      if (!row?.meme_image) return 'Choose a card or a photo.'
      image = String(row.meme_image)
    } else if (body.image) {
      const stored = this.storeImage(id, user, body.image)
      if (typeof stored === 'string') return stored
      image = stored.id
    } else if (isMemeCard(body.card)) {
      card = body.card
    } else return 'Choose a card or a photo.'
    this.db.prepare(`UPDATE challenge_members SET meme_on = 1, meme_card = ?, meme_image = ?, meme_caption = ? WHERE challenge = ? AND user = ?`)
      .run(card, image, caption, id, user)
    return true
  }

  /**
   * Closes every finished day: extends or resets each member's challenge streak
   * and, for opted-in members who missed, posts their meme to the group once.
   * Each member's day is written once, in the same transaction as its post, so
   * running this again (or after a restart) never posts twice. Returns the
   * challenges that changed.
   */
  close(): string[] {
    const now = this.now()
    const changed = new Set<string>()
    for (const c of this.db.prepare(`SELECT * FROM challenges WHERE status = 'active'`).all()) {
      const id = String(c.id)
      const tz = String(c.tz)
      const exercise = String(c.exercise) as Exercise
      const target = Number(c.target)
      const start = String(c.start_day)
      const end = addDays(start, Number(c.days) - 1)
      const today = localDay(now, tz)
      const lastClosable = today > end ? end : addDays(today, -1)
      for (const m of this.db.prepare(`SELECT m.*, u.name FROM challenge_members m JOIN users u ON u.id = m.user
        WHERE m.challenge = ? AND m.status = 'joined'`).all(id)) {
        const user = String(m.user)
        const last = this.db.prepare('SELECT MAX(day) AS day FROM challenge_days WHERE challenge = ? AND user = ?').get(id, user)?.day
        const joined = m.joined_day && String(m.joined_day) > start ? String(m.joined_day) : start
        for (let day = last ? addDays(String(last), 1) : joined; day <= lastClosable; day = addDays(day, 1)) {
          const reps = this.reps(user, exercise, day, tz)
          const met = reps >= target
          this.db.exec('BEGIN IMMEDIATE')
          try {
            const wrote = this.db.prepare('INSERT OR IGNORE INTO challenge_days (challenge, user, day, reps, met) VALUES (?, ?, ?, ?, ?)')
              .run(id, user, day, reps, met ? 1 : 0)
            if (Number(wrote.changes) > 0) {
              const row = this.db.prepare('SELECT * FROM challenge_members WHERE challenge = ? AND user = ?').get(id, user)!
              const streak = Number(row.streak)
              if (met) {
                this.db.prepare('UPDATE challenge_members SET streak = ?, best = MAX(best, ?) WHERE challenge = ? AND user = ?')
                  .run(streak + 1, streak + 1, id, user)
              } else {
                this.db.prepare('UPDATE challenge_members SET streak = 0 WHERE challenge = ? AND user = ?').run(id, user)
                if (row.meme_on) {
                  const when = day === addDays(today, -1) ? 'yesterday'
                    : `on ${new Date(`${day}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })}`
                  const meme = JSON.stringify({ card: row.meme_card ?? null, image: row.meme_image ?? null, caption: String(row.meme_caption ?? '') })
                  this.db.prepare(`INSERT OR IGNORE INTO posts (challenge, user, kind, key, text, meme, day, at) VALUES (?, ?, 'miss', ?, ?, ?, ?, ?)`)
                    .run(id, user, `miss:${user}:${day}`, missText(String(m.name ?? 'Someone'), reps, target, streak, when), meme, day, now)
                }
              }
              changed.add(id)
            }
            this.db.exec('COMMIT')
          } catch (error) {
            this.db.exec('ROLLBACK')
            throw error
          }
        }
      }
      if (today > end) {
        this.db.prepare(`UPDATE challenges SET status = 'done' WHERE id = ?`).run(id)
        changed.add(id)
      }
    }
    return [...changed]
  }
}
