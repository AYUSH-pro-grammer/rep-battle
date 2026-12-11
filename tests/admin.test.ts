import { describe, expect, it } from 'vitest'
import { Admin } from '../server/admin'
import { hashPassword } from '../server/accounts'

describe('admin login', () => {
  it('signs in only with the configured email and password', async () => {
    let now = 0
    const hash = (await hashPassword('correct horse')).replaceAll('$', ':')
    const admin = new Admin('Boss@Example.com', hash, () => now)
    expect(admin.ready).toBe(true)
    expect(await admin.login('boss@example.com', 'wrong password')).toBeNull()
    expect(await admin.login('other@example.com', 'correct horse')).toBeNull()
    const token = await admin.login(' BOSS@example.com ', 'correct horse')
    expect(token).toMatch(/^[\w-]{40,}$/)
    expect(admin.check(token!)).toBe(true)
    now += 9 * 3_600_000
    expect(admin.check(token!)).toBe(false)
  })
  it('stays off without settings', async () => {
    const admin = new Admin(undefined, undefined)
    expect(admin.ready).toBe(false)
    expect(await admin.login('a@b.co', 'anything')).toBeNull()
  })
})
