import type { IncomingMessage, ServerResponse } from 'node:http'
import type { TLSSocket } from 'node:tls'
import { gameKcal, weightFor, type Game } from '../src/account/health.ts'
import type { Me } from '../src/account/types.ts'
import { avatarUrl, SESSION_SECONDS, type SignUpResult, type User } from './accounts.ts'
import { ADMIN_COOKIE, adminToken, type Admin } from './admin.ts'
import type { BattleHub } from './battle.ts'
import { fetchGooglePhoto, type GoogleVerifier } from './google.ts'
import { isExercise } from './records.ts'
import { isMentor } from '../src/mentors/mentors.ts'
import { isProgram } from '../src/programs/curriculum.ts'
import type { Store } from './store.ts'

export const SESSION_COOKIE = 'rb_session'
const MAX_BODY = 16 * 1024
/** Posts and memes may carry a photo. */
const MAX_PHOTO_BODY = 2_200_000

export type ApiOptions = { store: Store; hub: BattleHub; google: GoogleVerifier | null; admin?: Admin; now?: () => number }

class Problem extends Error {
  constructor(readonly status: number, message: string) { super(message) }
}

/** The session token from the request's cookie, if any. */
export function sessionToken(req: IncomingMessage): string | undefined {
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const [name, ...value] = part.trim().split('=')
    if (name === SESSION_COOKIE) return value.join('=')
  }
}

/** Stops other websites from acting through a visitor's browser. */
export function sameOrigin(req: IncomingMessage): boolean {
  try {
    return new URL(req.headers.origin ?? '').host === req.headers.host
  } catch {
    return false
  }
}

/**
 * The visitor's address. Behind an ngrok tunnel every request comes from this
 * computer, and on a host such as Render (TRUST_PROXY=1) from its proxy, so the
 * address the proxy forwards is used instead.
 */
function clientAddress(req: IncomingMessage): string {
  const socket = req.socket.remoteAddress ?? ''
  const forwarded = String(req.headers['x-forwarded-for'] ?? '').split(',')[0].trim()
  const proxied = process.env.TRUST_PROXY === '1' || /^(::1|127\.|::ffff:127\.)/.test(socket)
  return proxied && forwarded ? forwarded : socket
}

/** Allows a number of attempts per key in a time window. */
export class Limiter {
  private hits = new Map<string, number[]>()
  constructor(private max: number, private windowMs: number, private now = Date.now) {}
  private recent(key: string) {
    const now = this.now()
    const kept = (this.hits.get(key) ?? []).filter((t) => now - t < this.windowMs)
    if (kept.length) this.hits.set(key, kept)
    else this.hits.delete(key)
    return kept
  }
  blocked(key: string) {
    return this.recent(key).length >= this.max
  }
  hit(key: string) {
    if (this.hits.size > 20_000) this.hits.clear()
    this.hits.set(key, [...this.recent(key), this.now()])
  }
  /** Counts an attempt and says whether it may go ahead. */
  take(key: string) {
    if (this.blocked(key)) return false
    this.hit(key)
    return true
  }
}

async function readJson(req: IncomingMessage, limit = MAX_BODY): Promise<Record<string, unknown>> {
  if (!String(req.headers['content-type'] ?? '').includes('application/json')) return {}
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > limit) throw new Problem(413, 'That photo is too large. Try a smaller one.')
    chunks.push(chunk)
  }
  if (!size) return {}
  try {
    const value = JSON.parse(Buffer.concat(chunks).toString('utf8'))
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {}
  } catch {
    throw new Problem(400, 'That request could not be read.')
  }
}

const SIGN_UP_PROBLEMS: Record<Exclude<SignUpResult, User>, string> = {
  'invalid-email': 'Enter a valid email address.',
  'weak-password': 'Use a password of at least 8 characters.',
  taken: 'An account already uses that email. Sign in instead.',
}

/** The JSON API for accounts, profiles and records, at /api/. */
export function createApi({ store, hub, google, admin, now = Date.now }: ApiOptions) {
  const { accounts, ratings, records, programs, social } = store
  const signIns = new Limiter(30, 10 * 60_000, now)
  const guests = new Limiter(30, 10 * 60_000, now)
  const failedLogins = new Limiter(8, 15 * 60_000, now)
  const adminLogins = new Limiter(5, 15 * 60_000, now)

  const me = (user: User): Me => ({
    id: user.id, kind: user.kind, email: user.email, name: user.name, color: user.color,
    avatar: avatarUrl(user.id, user.avatarVersion), level: user.level, answers: user.answers,
    onboarded: user.onboarded, hasPassword: user.hasPassword, body: user.body, goals: user.goals, mentor: user.mentor,
    ratings: { pushup: ratings.rating(user.id, 'pushup'), squat: ratings.rating(user.id, 'squat') },
  })

  return async function api(req: IncomingMessage, res: ServerResponse, next: () => void) {
    const url = new URL(req.url ?? '/', 'http://localhost')
    if (!url.pathname.startsWith('/api/')) return next()
    const method = req.method ?? 'GET'
    const reply = (status: number, body: unknown, headers: Record<string, string> = {}) => {
      res.writeHead(status, {
        'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store',
        'x-content-type-options': 'nosniff', ...headers,
      })
      res.end(JSON.stringify(body))
    }
    try {
      if (method !== 'GET' && !sameOrigin(req)) throw new Problem(403, 'Blocked a request from another site.')
      const token = sessionToken(req)
      const user = accounts.fromSession(token)
      const photo = /^\/api\/challenges\/[0-9a-f-]{36}\/(post|meme)$/.test(url.pathname)
      const body = method === 'POST' ? await readJson(req, photo ? MAX_PHOTO_BODY : MAX_BODY) : {}
      const secure = req.headers['x-forwarded-proto'] === 'https' || Boolean((req.socket as TLSSocket).encrypted)
      const cookie = (value: string, age: number) =>
        `${SESSION_COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${secure ? '; Secure' : ''}`
      /** Replies as the given account, with a new session. */
      const signIn = (account: User) => {
        if (token) accounts.endSession(token)
        if (user && user.id !== account.id) hub.kick(user.id)
        reply(200, { user: me(accounts.get(account.id)!) }, {
          'set-cookie': cookie(accounts.startSession(account.id), SESSION_SECONDS),
        })
      }
      const ip = clientAddress(req)
      const route = `${method} ${url.pathname}`

      switch (route) {
        case 'GET /api/config':
          return reply(200, { google: google?.clientId ?? null })
        case 'GET /api/me':
          return reply(200, { user: user ? me(user) : null })
        case 'POST /api/auth/guest':
          if (user) return reply(200, { user: me(user) })
          if (!guests.take(ip)) throw new Problem(429, 'Too many new guests from here. Try again in a few minutes.')
          return signIn(accounts.createGuest())
        case 'POST /api/auth/signup': {
          if (!signIns.take(ip)) throw new Problem(429, 'Too many attempts. Try again in a few minutes.')
          const result = await accounts.signUp(body.email, body.password, user?.kind === 'guest' ? user.id : undefined)
          if (typeof result === 'string') throw new Problem(400, SIGN_UP_PROBLEMS[result])
          return signIn(result)
        }
        case 'POST /api/auth/login': {
          const email = String(body.email ?? '').trim().toLowerCase().slice(0, 254)
          if (failedLogins.blocked(email) || !signIns.take(ip)) {
            throw new Problem(429, 'Too many attempts. Wait a few minutes and try again.')
          }
          const account = await accounts.logIn(body.email, body.password)
          if (!account) {
            failedLogins.hit(email)
            throw new Problem(401, 'That email and password don’t match an account.')
          }
          return signIn(account)
        }
        case 'POST /api/auth/google': {
          if (!google) throw new Problem(404, 'Google sign-in isn’t set up on this server.')
          if (!signIns.take(ip)) throw new Problem(429, 'Too many attempts. Try again in a few minutes.')
          let claims
          try {
            claims = await google.verify(String(body.credential ?? ''))
          } catch (error) {
            console.warn('Google sign-in rejected:', (error as Error).message)
            throw new Problem(401, 'Google sign-in didn’t work. Try again.')
          }
          const account = accounts.google(claims, user?.kind === 'guest' ? user.id : undefined)
          const photo = claims.picture ? await fetchGooglePhoto(claims.picture) : null
          if (photo) accounts.setAvatar(account.id, photo.mime, photo.data)
          return signIn(account)
        }
        case 'POST /api/admin/login': {
          if (!admin?.ready) throw new Problem(404, 'Admin isn’t set up on this server.')
          if (!adminLogins.take(ip)) throw new Problem(429, 'Too many attempts. Wait 15 minutes and try again.')
          const session = await admin.login(body.email, body.password)
          if (!session) throw new Problem(401, 'That email and password don’t match.')
          return reply(200, { ok: true }, {
            'set-cookie': `${ADMIN_COOKIE}=${session}; Path=/api/admin; HttpOnly; SameSite=Strict; Max-Age=${8 * 3600}${secure ? '; Secure' : ''}`,
          })
        }
        case 'POST /api/admin/logout':
          admin?.logout(adminToken(req.headers.cookie))
          return reply(200, { ok: true }, { 'set-cookie': `${ADMIN_COOKIE}=; Path=/api/admin; HttpOnly; SameSite=Strict; Max-Age=0` })
        case 'GET /api/admin/users': {
          if (!admin?.check(adminToken(req.headers.cookie))) throw new Problem(401, 'Sign in as admin.')
          const emails = store.db.prepare("SELECT email FROM users WHERE email IS NOT NULL ORDER BY created_at DESC").all().map((r) => String(r.email))
          return reply(200, { emails })
        }
        case 'POST /api/auth/logout':
          if (token) accounts.endSession(token)
          if (user) hub.kick(user.id)
          return reply(200, { user: null }, { 'set-cookie': cookie('', 0) })
      }

      if (!user) throw new Problem(401, 'Sign in to continue.')
      const avatar = /^\/api\/avatar\/([0-9a-f-]{36})$/.exec(url.pathname)
      if (method === 'GET' && avatar) {
        const image = accounts.avatar(avatar[1])
        if (!image) throw new Problem(404, 'No photo.')
        res.writeHead(200, {
          'content-type': image.mime, 'cache-control': 'private, max-age=86400',
          'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'",
        })
        return res.end(image.data)
      }
      const picture = /^\/api\/images\/([0-9a-f-]{36})$/.exec(url.pathname)
      if (method === 'GET' && picture) {
        const image = social.image(user.id, picture[1])
        if (!image) throw new Problem(404, 'No photo.')
        res.writeHead(200, {
          'content-type': image.mime, 'cache-control': 'private, max-age=86400',
          'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'",
        })
        return res.end(image.data)
      }
      const friend = /^\/api\/friends\/([0-9a-f-]{36})$/.exec(url.pathname)
      if (method === 'GET' && friend) {
        const profile = social.profile(user.id, friend[1], Number(url.searchParams.get('tz')))
        if (typeof profile === 'string') throw new Problem(404, profile)
        return reply(200, { profile })
      }
      const challenge = /^\/api\/challenges\/([0-9a-f-]{36})(?:\/(join|decline|post|meme))?$/.exec(url.pathname)
      if (challenge) {
        const [, id, action] = challenge
        if (method === 'POST' && action) {
          const result = action === 'join' || action === 'decline' ? social.answer(user.id, id, action === 'join')
            : action === 'post' ? social.post(user.id, id, body) : social.setMeme(user.id, id, body)
          if (typeof result === 'string') throw new Problem(400, result)
          hub.nudge(social.members(id))
        } else if (method !== 'GET' || action) throw new Problem(404, 'Not found.')
        const view = social.view(user.id, id)
        if (typeof view === 'string') throw new Problem(404, view)
        return reply(200, { challenge: view })
      }
      const program = /^\/api\/programs\/([a-z]+)(?:\/(enroll|log|schedule|leave))?$/.exec(url.pathname)
      if (program) {
        const [, id, action] = program
        if (!isProgram(id)) throw new Problem(404, 'No such program.')
        if (method === 'GET' && !action) return reply(200, programs.get(user.id, id))
        if (method !== 'POST' || !action) throw new Problem(404, 'Not found.')
        if (action === 'leave') {
          programs.leave(user.id, id)
          return reply(200, programs.get(user.id, id))
        }
        const result = action === 'enroll' ? programs.enroll(user.id, id, body)
          : action === 'schedule' ? programs.schedule(user.id, id, body.days, body.minutes)
          : programs.log(user.id, id, body)
        if (typeof result === 'string') throw new Problem(400, result)
        return reply(200, { ...programs.get(user.id, id), saved: 'saved' in result ? result.saved : true })
      }
      switch (route) {
        case 'GET /api/friends':
          return reply(200, social.friends(user.id))
        case 'POST /api/friends/request': {
          const result = social.request(user.id, body.code)
          if (typeof result === 'string') throw new Problem(400, result)
          hub.nudge([result.other])
          return reply(200, { ...social.friends(user.id), accepted: result.accepted })
        }
        case 'POST /api/friends/respond': {
          if (typeof body.from !== 'string' || !social.respond(user.id, body.from, body.accept === true)) {
            throw new Problem(400, 'That request isn’t there any more.')
          }
          hub.nudge([body.from])
          return reply(200, social.friends(user.id))
        }
        case 'POST /api/challenges': {
          const result = social.create(user.id, body)
          if (typeof result === 'string') throw new Problem(400, result)
          hub.nudge(social.members(result.id))
          return reply(200, { challenge: social.view(user.id, result.id) })
        }
        case 'GET /api/programs':
          return reply(200, { enrollments: programs.list(user.id) })
        case 'POST /api/mentor': {
          if (!isMentor(body.mentor)) throw new Problem(400, 'Pick Pip or Dex.')
          return reply(200, { user: me(accounts.setMentor(user.id, body.mentor)) })
        }
        case 'POST /api/profile': {
          const result = accounts.update(user.id, body)
          if (typeof result === 'string') throw new Problem(400, result)
          hub.refresh(user.id)
          return reply(200, { user: me(result) })
        }
        case 'POST /api/password': {
          const result = await accounts.setPassword(user.id, body.current, body.next)
          if (result !== true) throw new Problem(400, result)
          return reply(200, { user: me(accounts.get(user.id)!) })
        }
        case 'POST /api/account/delete':
          hub.kick(user.id)
          accounts.remove(user.id)
          return reply(200, { user: null }, { 'set-cookie': cookie('', 0) })
        case 'GET /api/records': {
          const exercise = url.searchParams.get('exercise')
          if (!isExercise(exercise)) throw new Problem(400, 'Unknown exercise.')
          return reply(200, { records: records.summary(user.id, exercise, Number(url.searchParams.get('tz'))) })
        }
        case 'GET /api/health':
          return reply(200, { health: records.health(user.id, weightFor(user.body), user.body?.weightKg != null, Number(url.searchParams.get('tz'))) })
        case 'POST /api/activity': {
          const saved = records.addActivity(user.id, body)
          if (typeof saved === 'string') throw new Problem(400, saved)
          return reply(200, { saved, kcal: gameKcal(body.game as Game, Number(body.seconds), weightFor(user.body)), weightKnown: user.body?.weightKg != null })
        }
        case 'POST /api/sets': {
          const saved = records.add(user.id, body, 'practice')
          if (typeof saved === 'string') throw new Problem(400, saved)
          if (saved) hub.nudge(social.teammates(user.id, body.exercise as 'pushup'))
          return reply(200, { records: records.summary(user.id, body.exercise as 'pushup', Number(body.tz)) })
        }
      }
      throw new Problem(404, 'Not found.')
    } catch (error) {
      if (res.headersSent) return
      if (error instanceof Problem) return reply(error.status, { error: error.message })
      console.error('API request failed', error)
      reply(500, { error: 'Something went wrong. Try again.' })
    }
  }
}
