import { randomBytes } from 'node:crypto'
import { checkPassword } from './accounts.ts'

const HOURS = 8
export const ADMIN_COOKIE = 'rb_admin'

/**
 * One admin login, set by the server's environment: ADMIN_EMAIL and
 * ADMIN_PASSWORD_HASH (an scrypt hash from `npm run admin-hash`, never the
 * password itself). Sessions live in memory, so a restart signs the admin out.
 */
export class Admin {
  private sessions = new Map<string, number>()
  readonly email: string
  private hash: string

  constructor(email: string | undefined, hash: string | undefined, private now = Date.now) {
    this.email = (email ?? '').trim().toLowerCase()
    // ":" stands in for "$" so the hash survives .env files and dashboards that expand "$".
    this.hash = (hash ?? '').trim().replaceAll(':', '$')
  }

  get ready() {
    return Boolean(this.email && this.hash.startsWith('scrypt$'))
  }

  /** Returns a session token, or null when the email or password is wrong. */
  async login(email: unknown, password: unknown): Promise<string | null> {
    if (!this.ready || typeof email !== 'string' || typeof password !== 'string' || password.length > 200) return null
    const passwordOk = await checkPassword(password, this.hash)
    if (!passwordOk || email.trim().toLowerCase() !== this.email) return null
    const token = randomBytes(32).toString('base64url')
    this.sessions.set(token, this.now() + HOURS * 3_600_000)
    return token
  }

  check(token: string | undefined): boolean {
    if (!token) return false
    const until = this.sessions.get(token)
    if (until === undefined) return false
    if (this.now() > until) {
      this.sessions.delete(token)
      return false
    }
    return true
  }

  logout(token: string | undefined) {
    if (token) this.sessions.delete(token)
  }
}

export function adminToken(cookieHeader: string | undefined): string | undefined {
  for (const part of (cookieHeader ?? '').split(';')) {
    const [name, ...value] = part.trim().split('=')
    if (name === ADMIN_COOKIE) return value.join('=')
  }
}
