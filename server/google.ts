import { createPublicKey, verify, type JsonWebKeyInput, type KeyObject } from 'node:crypto'

export type GoogleClaims = {
  sub: string
  email: string | null
  emailVerified: boolean
  name: string | null
  picture: string | null
}
type Jwk = { kid?: string; kty?: string; [field: string]: unknown }
export type KeySet = { keys: Jwk[]; maxAgeMs: number }

const ISSUERS = ['accounts.google.com', 'https://accounts.google.com']
const CERTS = 'https://www.googleapis.com/oauth2/v3/certs'

async function fetchGoogleKeys(): Promise<KeySet> {
  const res = await fetch(CERTS, { signal: AbortSignal.timeout(5000) })
  if (!res.ok) throw new Error(`Google keys: HTTP ${res.status}`)
  const age = /max-age=(\d+)/.exec(res.headers.get('cache-control') ?? '')
  const body = (await res.json()) as { keys: Jwk[] }
  return { keys: body.keys, maxAgeMs: (age ? Number(age[1]) : 3600) * 1000 }
}

const decode = (part: string) => JSON.parse(Buffer.from(part, 'base64url').toString('utf8'))

/**
 * Checks a "Sign in with Google" ID token: Google's signature, that it was made
 * for this app's client ID, and that it hasn't expired.
 */
export class GoogleVerifier {
  private keys = new Map<string, KeyObject>()
  private freshUntil = 0
  private lastFetch = -Infinity

  constructor(
    readonly clientId: string,
    private fetchKeys: () => Promise<KeySet> = fetchGoogleKeys,
    private now = Date.now,
  ) {}

  async verify(credential: string): Promise<GoogleClaims> {
    const parts = typeof credential === 'string' ? credential.split('.') : []
    if (parts.length !== 3 || credential.length > 8192) throw new Error('Malformed token')
    let header: { alg?: string; kid?: string }
    let claims: Record<string, unknown>
    try {
      header = decode(parts[0])
      claims = decode(parts[1])
    } catch {
      throw new Error('Malformed token')
    }
    if (header.alg !== 'RS256' || typeof header.kid !== 'string') throw new Error('Unexpected token type')
    const key = await this.key(header.kid)
    const signed = verify('RSA-SHA256', Buffer.from(`${parts[0]}.${parts[1]}`), key, Buffer.from(parts[2], 'base64url'))
    if (!signed) throw new Error('Bad signature')
    if (!ISSUERS.includes(String(claims.iss))) throw new Error('Wrong issuer')
    const audience = Array.isArray(claims.aud) ? claims.aud : [claims.aud]
    if (!audience.includes(this.clientId)) throw new Error('Token is for another app')
    const seconds = this.now() / 1000
    if (typeof claims.exp !== 'number' || claims.exp < seconds - 60) throw new Error('Token expired')
    if (typeof claims.iat === 'number' && claims.iat > seconds + 300) throw new Error('Token from the future')
    if (typeof claims.sub !== 'string' || !claims.sub) throw new Error('No account ID')
    const text = (value: unknown) => (typeof value === 'string' && value.trim() ? value.trim() : null)
    return {
      sub: claims.sub,
      email: text(claims.email)?.toLowerCase() ?? null,
      emailVerified: claims.email_verified === true || claims.email_verified === 'true',
      name: text(claims.name) ?? text(claims.given_name),
      picture: text(claims.picture),
    }
  }

  private async key(kid: string): Promise<KeyObject> {
    const stale = this.now() >= this.freshUntil
    // A key we haven't seen may be a new one; look again, but not more than once a minute.
    if (stale || (!this.keys.has(kid) && this.now() - this.lastFetch > 60_000)) {
      this.lastFetch = this.now()
      const set = await this.fetchKeys()
      this.keys = new Map(set.keys.filter((k) => k.kid && k.kty === 'RSA')
        .map((k) => [k.kid!, createPublicKey({ key: k, format: 'jwk' } as JsonWebKeyInput)]))
      this.freshUntil = this.now() + set.maxAgeMs
    }
    const key = this.keys.get(kid)
    if (!key) throw new Error('Unknown signing key')
    return key
  }
}

/** Downloads a Google profile photo, at a size that suits avatars. */
export async function fetchGooglePhoto(url: string): Promise<{ mime: string; data: Buffer } | null> {
  let address: URL
  try {
    address = new URL(url)
  } catch {
    return null
  }
  if (address.protocol !== 'https:' || !address.hostname.endsWith('.googleusercontent.com')) return null
  // Most photo URLs end in a size option such as "=s96-c".
  address.pathname = address.pathname.replace(/=s\d+(-c)?$/, '=s256-c')
  try {
    const res = await fetch(address, { signal: AbortSignal.timeout(4000) })
    const mime = res.headers.get('content-type')?.split(';')[0].trim() ?? ''
    if (!res.ok || !['image/jpeg', 'image/png', 'image/webp'].includes(mime)) return null
    const data = Buffer.from(await res.arrayBuffer())
    return data.length > 0 && data.length <= 512 * 1024 ? { mime, data } : null
  } catch {
    return null
  }
}
