import { isMentor, type MentorId } from '../src/mentors/mentors.ts'
import { createHash, randomBytes, randomInt, randomUUID, scrypt, timingSafeEqual } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import { AVATAR_COLORS, cleanAnswers, NAME_MAX, PASSWORD_MIN, type Answers, type Kind } from '../src/account/types.ts'
import { cleanBody, cleanGoals, defaultGoals, type Body, type Goals } from '../src/account/health.ts'
import { LEVELS, type Level } from '../src/battle/protocol.ts'
import type { GoogleClaims } from './google.ts'

export type User = {
  id: string
  kind: Kind
  email: string | null
  name: string | null
  level: Level | null
  color: number
  answers: Answers | null
  onboarded: boolean
  avatarVersion: number
  hasPassword: boolean
  body: Body | null
  goals: Goals
  mentor: MentorId | null
}

const SESSION_MS = 180 * 24 * 3600 * 1000
export const SESSION_SECONDS = SESSION_MS / 1000
const SCRYPT = { N: 16384, r: 8, p: 1 }
// Used when an email has no account, so a wrong email takes as long as a wrong password.
const DUMMY_HASH = 'scrypt$16384$8$1$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA'

export const hashToken = (token: string) => createHash('sha256').update(token).digest('base64url')
export const avatarUrl = (id: string, version: number) => (version > 0 ? `/api/avatar/${id}?v=${version}` : null)

function derive(password: string, salt: Buffer, params = SCRYPT): Promise<Buffer> {
  return new Promise((resolve, reject) =>
    scrypt(password.normalize('NFKC'), salt, 32, params, (error, key) => (error ? reject(error) : resolve(key))))
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16)
  const key = await derive(password, salt)
  return ['scrypt', SCRYPT.N, SCRYPT.r, SCRYPT.p, salt.toString('base64url'), key.toString('base64url')].join('$')
}

export async function checkPassword(password: string, stored: string | null): Promise<boolean> {
  const [kind, N, r, p, salt, key] = (stored ?? DUMMY_HASH).split('$')
  if (kind !== 'scrypt') return false
  const expected = Buffer.from(key, 'base64url')
  const actual = await derive(password, Buffer.from(salt, 'base64url'), { N: Number(N), r: Number(r), p: Number(p) })
  return stored !== null && actual.length === expected.length && timingSafeEqual(actual, expected)
}

export function cleanEmail(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const email = value.trim().toLowerCase()
  return email.length <= 254 && /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/.test(email) ? email : null
}

export function cleanName(value: unknown): string | null {
  if (typeof value !== 'string') return null
  // eslint-disable-next-line no-control-regex
  const name = value.replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim()
  return name && [...name].length <= NAME_MAX ? name : null
}

const validPassword = (value: unknown): value is string =>
  typeof value === 'string' && value.length >= PASSWORD_MIN && value.length <= 200

type Row = Record<string, unknown>
const toUser = (row: Row): User => ({
  id: String(row.id),
  kind: row.kind as Kind,
  email: row.email ? String(row.email) : null,
  name: row.name ? String(row.name) : null,
  level: row.level ? (String(row.level) as Level) : null,
  color: Number(row.color) || 0,
  answers: row.answers ? cleanAnswers(JSON.parse(String(row.answers))) : null,
  onboarded: Boolean(row.onboarded),
  avatarVersion: Number(row.avatar_version) || 0,
  hasPassword: Boolean(row.password),
  body: row.body ? cleanBody(JSON.parse(String(row.body))) : null,
  goals: (row.goals ? cleanGoals(JSON.parse(String(row.goals))) : null) ?? defaultGoals(row.level ? (String(row.level) as Level) : null),
  mentor: isMentor(row.mentor) ? row.mentor : null,
})

export type SignUpResult = User | 'invalid-email' | 'weak-password' | 'taken'
export type ProfileChanges = {
  name?: unknown; level?: unknown; color?: unknown; answers?: unknown; onboarded?: unknown; body?: unknown; goals?: unknown
}

export class Accounts {
  constructor(private db: DatabaseSync, private now = Date.now) {}

  get(id: string): User | null {
    const row = this.db.prepare('SELECT * FROM users WHERE id = ?').get(id)
    return row ? toUser(row) : null
  }

  private insert(kind: Kind, fields: { email?: string | null; googleSub?: string; password?: string; name?: string | null }): User {
    const id = randomUUID()
    this.db.prepare(`INSERT INTO users (id, kind, email, google_sub, password, name, color, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(id, kind, fields.email ?? null, fields.googleSub ?? null,
      fields.password ?? null, fields.name ?? null, randomInt(AVATAR_COLORS.length), this.now())
    return this.get(id)!
  }

  createGuest(): User {
    return this.insert('guest', {})
  }

  /** Creates an email account. A guest who signs up keeps their progress. */
  async signUp(emailInput: unknown, password: unknown, guestId?: string): Promise<SignUpResult> {
    const email = cleanEmail(emailInput)
    if (!email) return 'invalid-email'
    if (!validPassword(password)) return 'weak-password'
    if (this.db.prepare('SELECT 1 FROM users WHERE email = ?').get(email)) return 'taken'
    const hash = await hashPassword(password)
    try {
      const guest = guestId ? this.get(guestId) : null
      if (guest?.kind === 'guest') {
        this.db.prepare(`UPDATE users SET kind = 'email', email = ?, password = ? WHERE id = ? AND kind = 'guest'`)
          .run(email, hash, guest.id)
        return this.get(guest.id)!
      }
      return this.insert('email', { email, password: hash })
    } catch (error) {
      // Someone took the address while the password was hashing.
      if (String(error).includes('UNIQUE')) return 'taken'
      throw error
    }
  }

  async logIn(emailInput: unknown, password: unknown): Promise<User | null> {
    const email = cleanEmail(emailInput)
    const row = email ? this.db.prepare('SELECT id, password FROM users WHERE email = ?').get(email) : undefined
    const given = typeof password === 'string' ? password.slice(0, 200) : ''
    const ok = await checkPassword(given, row?.password ? String(row.password) : null)
    return ok && row ? this.get(String(row.id)) : null
  }

  /** Finds or makes the account for a Google sign-in. */
  google(claims: GoogleClaims, guestId?: string): User {
    const known = this.db.prepare('SELECT id FROM users WHERE google_sub = ?').get(claims.sub)
    if (known) return this.get(String(known.id))!
    const email = claims.emailVerified ? claims.email : null
    const sameEmail = email ? this.db.prepare('SELECT id FROM users WHERE email = ?').get(email) : undefined
    if (sameEmail) {
      // Google has confirmed who owns this address. Emails are never verified here,
      // so drop any password: whoever signed up with it may not have owned it.
      this.db.prepare(`UPDATE users SET kind = 'google', google_sub = ?, password = NULL WHERE id = ?`)
        .run(claims.sub, String(sameEmail.id))
      return this.get(String(sameEmail.id))!
    }
    const name = cleanName(claims.name) ?? cleanName(claims.name?.split(' ')[0])
    const guest = guestId ? this.get(guestId) : null
    if (guest?.kind === 'guest') {
      this.db.prepare(`UPDATE users SET kind = 'google', google_sub = ?, email = ?, name = COALESCE(name, ?)
        WHERE id = ?`).run(claims.sub, email, name, guest.id)
      return this.get(guest.id)!
    }
    return this.insert('google', { googleSub: claims.sub, email, name })
  }

  startSession(userId: string): string {
    const token = randomBytes(32).toString('base64url')
    const now = this.now()
    this.db.prepare('INSERT INTO sessions VALUES (?, ?, ?, ?)').run(hashToken(token), userId, now, now + SESSION_MS)
    return token
  }

  fromSession(token: string | undefined): User | null {
    if (!token || token.length > 128) return null
    const row = this.db.prepare('SELECT user, expires_at FROM sessions WHERE token = ?').get(hashToken(token))
    if (!row) return null
    if (Number(row.expires_at) <= this.now()) {
      this.endSession(token)
      return null
    }
    return this.get(String(row.user))
  }

  endSession(token: string) {
    this.db.prepare('DELETE FROM sessions WHERE token = ?').run(hashToken(token))
  }

  /** Applies profile changes. Returns the updated user, or what was wrong. */
  update(id: string, changes: ProfileChanges): User | string {
    const user = this.get(id)
    if (!user) return 'This account no longer exists.'
    const next = { name: user.name, level: user.level, color: user.color, answers: user.answers, onboarded: user.onboarded }
    if (changes.name !== undefined) {
      const name = cleanName(changes.name)
      if (!name) return `Use a name of 1 to ${NAME_MAX} characters.`
      next.name = name
    }
    if (changes.level !== undefined) {
      const level = LEVELS.find(([value]) => value === changes.level)
      if (!level) return 'Pick a level.'
      next.level = level[0]
    }
    if (changes.color !== undefined) {
      const color = changes.color
      if (typeof color !== 'number' || !Number.isInteger(color) || color < 0 || color >= AVATAR_COLORS.length) return 'Pick a colour.'
      next.color = color
    }
    if (changes.answers !== undefined) {
      const answers = cleanAnswers(changes.answers)
      if (!answers) return 'Answer every question.'
      next.answers = answers
    }
    if (changes.body !== undefined) {
      const body = cleanBody(changes.body)
      if (!body) return 'Check your details: weight 25–300 kg, height 100–250 cm, age 10–100.'
      this.db.prepare('UPDATE users SET body = ? WHERE id = ?').run(JSON.stringify(body), id)
    }
    if (changes.goals !== undefined) {
      const goals = cleanGoals(changes.goals)
      if (!goals) return 'Goals must be whole numbers, up to 2000 reps and 5000 kcal.'
      this.db.prepare('UPDATE users SET goals = ? WHERE id = ?').run(JSON.stringify(goals), id)
    }
    if (changes.onboarded === true) {
      if (!next.name || !next.level || !next.answers) return 'Finish the questions first.'
      next.onboarded = true
    }
    this.db.prepare('UPDATE users SET name = ?, level = ?, color = ?, answers = ?, onboarded = ? WHERE id = ?').run(
      next.name, next.level, next.color, next.answers ? JSON.stringify(next.answers) : null, next.onboarded ? 1 : 0, id)
    return this.get(id)!
  }

  /** Sets or changes the password of an account that has an email address. */
  async setPassword(id: string, current: unknown, next: unknown): Promise<true | string> {
    const row = this.db.prepare('SELECT email, password FROM users WHERE id = ?').get(id)
    if (!row) return 'This account no longer exists.'
    if (!row.email) return 'Add an email address first.'
    if (!validPassword(next)) return `Use at least ${PASSWORD_MIN} characters.`
    if (row.password && !(await checkPassword(typeof current === 'string' ? current : '', String(row.password)))) {
      return 'Your current password is wrong.'
    }
    this.db.prepare('UPDATE users SET password = ? WHERE id = ?').run(await hashPassword(next), id)
    return true
  }

  /** Deletes the account with its sessions, ratings, sets and photo. */
  remove(id: string) {
    this.db.prepare('DELETE FROM users WHERE id = ?').run(id)
  }

  /** Saves which mentor coaches this player. Lessons and history stay as they are. */
  setMentor(id: string, mentor: MentorId): User {
    this.db.prepare('UPDATE users SET mentor = ? WHERE id = ?').run(mentor, id)
    return this.get(id)!
  }

  setAvatar(id: string, mime: string, data: Buffer) {
    this.db.prepare(`INSERT INTO avatars VALUES (?, ?, ?)
      ON CONFLICT(user) DO UPDATE SET mime = excluded.mime, data = excluded.data`).run(id, mime, data)
    this.db.prepare('UPDATE users SET avatar_version = avatar_version + 1 WHERE id = ?').run(id)
  }

  avatar(id: string): { mime: string; data: Buffer } | null {
    const row = this.db.prepare('SELECT mime, data FROM avatars WHERE user = ?').get(id)
    return row ? { mime: String(row.mime), data: Buffer.from(row.data as Uint8Array) } : null
  }
}
