import { generateKeyPairSync, sign } from 'node:crypto'
import { createServer, type Server } from 'node:http'
import { DatabaseSync } from 'node:sqlite'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { checkPassword, hashPassword } from '../server/accounts'
import { createApi } from '../server/api'
import { BattleHub } from '../server/battle'
import { openDatabase } from '../server/db'
import { GoogleVerifier, type KeySet } from '../server/google'
import { openStore, type Store } from '../server/store'
import { suggestLevel, type Answers } from '../src/account/types'

const ANSWERS: Answers = { frequency: 'often', pushups: '16-30', goals: ['compete', 'fun'] }
const CLIENT = 'test-client.apps.googleusercontent.com'
const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
const KEYS: KeySet = { keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'k1', alg: 'RS256', use: 'sig' }], maxAgeMs: 3600_000 }

function idToken(claims: Record<string, unknown>, kid = 'k1') {
  const part = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url')
  const body = `${part({ alg: 'RS256', kid, typ: 'JWT' })}.${part(claims)}`
  return `${body}.${sign('RSA-SHA256', Buffer.from(body), privateKey).toString('base64url')}`
}
const googleClaims = (now: number, extra: Record<string, unknown> = {}) => ({
  iss: 'https://accounts.google.com', aud: CLIENT, sub: 'google-123', email: 'Asha@Example.com',
  email_verified: true, name: 'Asha Menon', iat: Math.floor(now / 1000), exp: Math.floor(now / 1000) + 3600, ...extra,
})

describe('accounts', () => {
  let store: Store
  let now: number
  beforeEach(() => {
    now = Date.UTC(2026, 11, 10, 12)
    store = openStore(':memory:', () => now)
  })
  afterEach(() => store.close())

  it('hashes passwords and checks them in constant time', async () => {
    const hash = await hashPassword('correct horse')
    expect(hash).toMatch(/^scrypt\$16384\$8\$1\$/)
    expect(await checkPassword('correct horse', hash)).toBe(true)
    expect(await checkPassword('wrong horse', hash)).toBe(false)
    expect(await checkPassword('anything', null)).toBe(false)
  })

  it('signs up and logs in by email, ignoring case and spaces', async () => {
    const user = await store.accounts.signUp('  Ayush@Example.COM ', 'pushups-forever')
    expect(user).toMatchObject({ kind: 'email', email: 'ayush@example.com', hasPassword: true, onboarded: false })
    expect(await store.accounts.signUp('ayush@example.com', 'another-password')).toBe('taken')
    expect(await store.accounts.signUp('not-an-email', 'pushups-forever')).toBe('invalid-email')
    expect(await store.accounts.signUp('new@example.com', 'short')).toBe('weak-password')
    expect(await store.accounts.logIn('AYUSH@example.com', 'pushups-forever')).toMatchObject({ email: 'ayush@example.com' })
    expect(await store.accounts.logIn('ayush@example.com', 'wrong-password')).toBeNull()
    expect(await store.accounts.logIn('nobody@example.com', 'pushups-forever')).toBeNull()
  })

  it('keeps a guest’s ratings and sets when they create an account', async () => {
    const guest = store.accounts.createGuest()
    store.db.prepare("INSERT INTO ratings VALUES (?, 'pushup', 540, 3)").run(guest.id)
    store.records.add(guest.id, { key: 'a', exercise: 'pushup', reps: 12, seconds: 40 }, 'practice')
    const upgraded = await store.accounts.signUp('guest@example.com', 'pushups-forever', guest.id)
    expect(upgraded).toMatchObject({ id: guest.id, kind: 'email' })
    expect(store.ratings.rating(guest.id, 'pushup')).toEqual({ elo: 540, matches: 3 })
    expect(store.records.summary(guest.id, 'pushup', 0).total).toBe(12)
  })

  it('keeps sessions until they end or expire', () => {
    const user = store.accounts.createGuest()
    const token = store.accounts.startSession(user.id)
    expect(store.accounts.fromSession(token)?.id).toBe(user.id)
    expect(store.accounts.fromSession('made-up')).toBeNull()
    // Only a hash of the token is stored.
    expect(store.db.prepare('SELECT token FROM sessions').get()?.token).not.toBe(token)
    store.accounts.endSession(token)
    expect(store.accounts.fromSession(token)).toBeNull()
    const later = store.accounts.startSession(user.id)
    now += 181 * 24 * 3600 * 1000
    expect(store.accounts.fromSession(later)).toBeNull()
  })

  it('checks profile changes and only finishes onboarding with every answer', () => {
    const user = store.accounts.createGuest()
    expect(store.accounts.update(user.id, { name: '   ' })).toMatch(/name/)
    expect(store.accounts.update(user.id, { name: 'x'.repeat(21) })).toMatch(/name/)
    expect(store.accounts.update(user.id, { level: 'Wizard' })).toMatch(/level/)
    expect(store.accounts.update(user.id, { color: 99 })).toMatch(/colour/)
    expect(store.accounts.update(user.id, { answers: { frequency: 'often' } })).toMatch(/question/)
    expect(store.accounts.update(user.id, { name: 'Asha', onboarded: true })).toMatch(/Finish/)
    const done = store.accounts.update(user.id, { name: '  Asha  K ', level: 'Athlete', answers: ANSWERS, onboarded: true })
    expect(done).toMatchObject({ name: 'Asha K', level: 'Athlete', answers: ANSWERS, onboarded: true })
    expect(store.ratings.profile(user.id)).toMatchObject({ name: 'Asha K', ratings: { pushup: { elo: 600 } } })
  })

  it('suggests a level from training frequency and push-ups', () => {
    expect(suggestLevel({ frequency: 'rarely', pushups: '0-5' })).toBe('Starter')
    expect(suggestLevel({ frequency: 'weekly', pushups: '6-15' })).toBe('Mover')
    expect(suggestLevel({ frequency: 'often', pushups: '16-30' })).toBe('Athlete')
    expect(suggestLevel({ frequency: 'daily', pushups: '30+' })).toBe('Titan')
  })

  it('creates, finds and links Google accounts', async () => {
    const claims = { sub: 'g-1', email: 'asha@example.com', emailVerified: true, name: 'Asha Menon', picture: null }
    const first = store.accounts.google(claims)
    expect(first).toMatchObject({ kind: 'google', email: 'asha@example.com', name: 'Asha Menon' })
    expect(store.accounts.google(claims).id).toBe(first.id)
    // An email account with the same address is linked, and loses its password.
    const byEmail = await store.accounts.signUp('ravi@example.com', 'pushups-forever')
    const linked = store.accounts.google({ ...claims, sub: 'g-2', email: 'ravi@example.com' })
    expect(linked).toMatchObject({ id: (byEmail as { id: string }).id, kind: 'google', hasPassword: false })
    // A long name is cut to the first name.
    expect(store.accounts.google({ ...claims, sub: 'g-3', email: null, name: 'Venkataraghavan Subramanian Iyer' }).name).toBe('Venkataraghavan')
    const guest = store.accounts.createGuest()
    expect(store.accounts.google({ ...claims, sub: 'g-4', email: 'guest@example.com' }, guest.id).id).toBe(guest.id)
  })

  it('deletes an account with everything it owns', () => {
    const user = store.accounts.createGuest()
    store.accounts.startSession(user.id)
    store.accounts.setAvatar(user.id, 'image/png', Buffer.from([1, 2, 3]))
    store.records.add(user.id, { key: 'a', exercise: 'pushup', reps: 5 }, 'practice')
    store.db.prepare("INSERT INTO ratings VALUES (?, 'pushup', 520, 1)").run(user.id)
    store.accounts.remove(user.id)
    for (const table of ['users', 'sessions', 'avatars', 'sets', 'ratings']) {
      expect(store.db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get()?.n).toBe(0)
    }
  })
})

describe('Google ID tokens', () => {
  let now = Date.UTC(2026, 11, 10, 12)
  let fetches = 0
  const verifier = () => new GoogleVerifier(CLIENT, async () => { fetches++; return KEYS }, () => now)
  beforeEach(() => { fetches = 0; now = Date.UTC(2026, 11, 10, 12) })

  it('accepts a token signed by Google for this app', async () => {
    const claims = await verifier().verify(idToken(googleClaims(now, { picture: 'https://lh3.googleusercontent.com/a/x=s96-c' })))
    expect(claims).toEqual({
      sub: 'google-123', email: 'asha@example.com', emailVerified: true, name: 'Asha Menon',
      picture: 'https://lh3.googleusercontent.com/a/x=s96-c',
    })
  })

  it('rejects tokens for other apps, expired, forged or malformed ones', async () => {
    const v = verifier()
    await expect(v.verify(idToken(googleClaims(now, { aud: 'someone-else' })))).rejects.toThrow(/another app/)
    await expect(v.verify(idToken(googleClaims(now, { iss: 'https://evil.example' })))).rejects.toThrow(/issuer/)
    await expect(v.verify(idToken(googleClaims(now, { exp: Math.floor(now / 1000) - 120 })))).rejects.toThrow(/expired/)
    const [head, , sig] = idToken(googleClaims(now)).split('.')
    const forged = `${head}.${Buffer.from(JSON.stringify(googleClaims(now, { sub: 'admin' }))).toString('base64url')}.${sig}`
    await expect(v.verify(forged)).rejects.toThrow(/signature/)
    await expect(v.verify('not.a.token')).rejects.toThrow()
    await expect(v.verify(idToken(googleClaims(now), 'unknown-key'))).rejects.toThrow(/signing key/)
    expect(fetches).toBe(1)
  })

  it('reloads Google’s keys after they expire', async () => {
    const v = verifier()
    await v.verify(idToken(googleClaims(now)))
    now += 3600_000 + 1
    await v.verify(idToken(googleClaims(now)))
    expect(fetches).toBe(2)
  })
})

describe('records', () => {
  let store: Store
  let now: number
  const IST = -330
  beforeEach(() => {
    now = Date.UTC(2026, 11, 10, 20) // 01:30 on 11 December in India
    store = openStore(':memory:', () => now)
  })
  afterEach(() => store.close())

  it('counts totals, today, the best set and a streak in the person’s own time zone', () => {
    const id = store.accounts.createGuest().id
    const add = (key: string, reps: number, hoursAgo: number, exercise = 'pushup') => {
      const saved = now
      now -= hoursAgo * 3600_000
      const result = store.records.add(id, { key, exercise, reps, seconds: 60 }, 'practice')
      now = saved
      return result
    }
    expect(add('a', 10, 0)).toBe(true)
    expect(add('a', 10, 0)).toBe(false) // the same set again
    add('b', 25, 3) // 22:30 on 10 December in India
    add('c', 7, 26) // 9 December
    add('d', 40, 100, 'squat')
    expect(add('e', 0, 0)).toMatch(/Reps/)
    expect(add('f', 5, 0, 'burpee')).toMatch(/exercise/)
    const summary = store.records.summary(id, 'pushup', IST)
    expect(summary).toMatchObject({ total: 42, sets: 3, today: 10, streak: 3, best: { reps: 25, source: 'practice' } })
    expect(summary.week.map((d) => d.reps)).toEqual([0, 0, 0, 0, 7, 25, 10])
    // In UTC it is still 10 December, so two sets fall on the same day.
    expect(store.records.summary(id, 'pushup', 0)).toMatchObject({ today: 35, streak: 2 })
  })
})

describe('database upgrade', () => {
  it('moves named guests and their ratings from the first version', () => {
    const path = join(mkdtempSync(join(tmpdir(), 'rep-battle-')), 'old.sqlite')
    const old = new DatabaseSync(path)
    old.exec(`
      CREATE TABLE guests (id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT, level TEXT);
      CREATE TABLE ratings (player TEXT REFERENCES guests(id), exercise TEXT, elo INTEGER NOT NULL,
        matches INTEGER NOT NULL, PRIMARY KEY (player, exercise));
      CREATE TABLE results (id TEXT PRIMARY KEY, data TEXT NOT NULL);
      INSERT INTO guests VALUES ('g1', 't1', 'Ayush', 'Mover'), ('g2', 't2', NULL, NULL);
      INSERT INTO ratings VALUES ('g1', 'pushup', 530, 2);
      INSERT INTO results VALUES ('m1', '{}');
    `)
    old.close()
    const db = openDatabase(path)
    expect(db.prepare('SELECT id, kind, name, level, onboarded FROM users').all()).toEqual([
      { id: 'g1', kind: 'guest', name: 'Ayush', level: 'Mover', onboarded: 0 },
    ])
    expect(db.prepare('SELECT * FROM ratings').all()).toEqual([{ player: 'g1', exercise: 'pushup', elo: 530, matches: 2 }])
    expect(db.prepare('SELECT COUNT(*) AS n FROM results').get()?.n).toBe(1)
    expect(db.prepare("SELECT name FROM sqlite_master WHERE name = 'guests'").get()).toBeUndefined()
    db.close()
    // Opening it again changes nothing.
    const again = openDatabase(path)
    expect(again.prepare('SELECT COUNT(*) AS n FROM users').get()?.n).toBe(1)
    again.close()
  })
})

describe('account API', () => {
  let store: Store
  let server: Server
  let base: string
  let now: number
  beforeEach(async () => {
    now = Date.UTC(2026, 11, 10, 12)
    store = openStore(':memory:', () => now)
    const hub = new BattleHub(store, () => now)
    const api = createApi({ store, hub, google: new GoogleVerifier(CLIENT, async () => KEYS, () => now), now: () => now })
    server = createServer((req, res) => void api(req, res, () => { res.statusCode = 404; res.end('page') }))
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    base = `http://127.0.0.1:${(server.address() as { port: number }).port}`
  })
  afterEach(async () => {
    await new Promise((resolve) => server.close(resolve))
    store.close()
  })

  /** A browser with its own cookie. */
  function browser() {
    let cookie = ''
    return async (path: string, body?: unknown, origin = base) => {
      const res = await fetch(base + path, {
        method: body === undefined ? 'GET' : 'POST',
        headers: { cookie, origin, 'content-type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      })
      const set = res.headers.get('set-cookie')
      if (set) cookie = set.split(';')[0]
      const type = res.headers.get('content-type') ?? ''
      return { status: res.status, set, data: type.includes('json') ? await res.json() : await res.text() }
    }
  }

  it('signs in as a guest with an HttpOnly cookie and remembers them', async () => {
    const call = browser()
    expect((await call('/api/me')).data).toEqual({ user: null })
    const guest = await call('/api/auth/guest', {})
    expect(guest.set).toMatch(/^rb_session=[\w-]{40,}; Path=\/; HttpOnly; SameSite=Lax; Max-Age=15552000$/)
    expect(guest.data.user).toMatchObject({ kind: 'guest', onboarded: false, ratings: { pushup: { elo: 500 } } })
    expect((await call('/api/me')).data.user.id).toBe(guest.data.user.id)
    expect((await call('/not-api')).data).toBe('page')
  })

  it('walks through onboarding, sets and records', async () => {
    const call = browser()
    await call('/api/auth/guest', {})
    expect((await call('/api/profile', { name: 'Asha', level: 'Athlete', answers: ANSWERS, onboarded: true })).data.user)
      .toMatchObject({ name: 'Asha', level: 'Athlete', onboarded: true, ratings: { pushup: { elo: 600 } } })
    expect((await call('/api/profile', { name: '' })).status).toBe(400)
    const saved = await call('/api/sets', { key: 'set-1', exercise: 'pushup', reps: 18, seconds: 50, tz: -330 })
    expect(saved.data.records).toMatchObject({ total: 18, today: 18, best: { reps: 18 } })
    expect((await call('/api/records?exercise=pushup&tz=-330')).data.records.total).toBe(18)
    expect((await call('/api/records?exercise=burpee')).status).toBe(400)
  })

  it('upgrades a guest to an email account, then signs out and back in', async () => {
    const call = browser()
    const guest = (await call('/api/auth/guest', {})).data.user
    const signed = await call('/api/auth/signup', { email: 'asha@example.com', password: 'pushups-forever' })
    expect(signed.data.user).toMatchObject({ id: guest.id, kind: 'email', email: 'asha@example.com' })
    expect((await call('/api/auth/logout', {})).set).toMatch(/Max-Age=0/)
    expect((await call('/api/me')).data.user).toBeNull()
    expect((await call('/api/auth/login', { email: 'asha@example.com', password: 'nope-nope' })).status).toBe(401)
    expect((await call('/api/auth/login', { email: 'asha@example.com', password: 'pushups-forever' })).data.user.id).toBe(guest.id)
    expect((await call('/api/password', { current: 'wrong', next: 'new-password-1' })).status).toBe(400)
    expect((await call('/api/password', { current: 'pushups-forever', next: 'new-password-1' })).status).toBe(200)
    expect((await browser()('/api/auth/signup', { email: 'asha@example.com', password: 'whatever-123' })).status).toBe(400)
  })

  it('signs in with Google and keeps the photo out of reach of signed-out visitors', async () => {
    const call = browser()
    const res = await call('/api/auth/google', { credential: idToken(googleClaims(now)) })
    expect(res.data.user).toMatchObject({ kind: 'google', email: 'asha@example.com', name: 'Asha Menon', avatar: null })
    expect((await call('/api/auth/google', { credential: idToken(googleClaims(now, { aud: 'other' })) })).status).toBe(401)
    store.accounts.setAvatar(res.data.user.id, 'image/png', Buffer.from('png'))
    const avatar = (await call('/api/me')).data.user.avatar
    expect(avatar).toBe(`/api/avatar/${res.data.user.id}?v=1`)
    expect((await call(avatar)).data).toBe('png')
    expect((await browser()(avatar)).status).toBe(401)
    expect((await call('/api/config')).data).toEqual({ google: CLIENT })
  })

  it('blocks posts from other sites and slows down password guessing', async () => {
    const call = browser()
    expect((await call('/api/auth/guest', {}, 'https://evil.example')).status).toBe(403)
    await call('/api/auth/signup', { email: 'asha@example.com', password: 'pushups-forever' })
    const guess = browser()
    const statuses = []
    for (let i = 0; i < 9; i++) statuses.push((await guess('/api/auth/login', { email: 'asha@example.com', password: `guess-${i}xx` })).status)
    expect(statuses.slice(0, 8).every((s) => s === 401)).toBe(true)
    expect(statuses[8]).toBe(429)
  })

  it('deletes the account and its cookie', async () => {
    const call = browser()
    await call('/api/auth/guest', {})
    expect((await call('/api/account/delete', {})).set).toMatch(/Max-Age=0/)
    expect(store.db.prepare('SELECT COUNT(*) AS n FROM users').get()?.n).toBe(0)
  })
})
