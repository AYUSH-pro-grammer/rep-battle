import { randomBytes, scrypt } from 'node:crypto'
import { stdin, stdout } from 'node:process'
import { createInterface } from 'node:readline/promises'

// Prints an ADMIN_PASSWORD_HASH for .env or Render. The password is typed, never saved.
// Same scrypt format as account passwords (server/accounts.ts), with ":" in place of "$".
const rl = createInterface({ input: stdin, output: stdout })
const password = process.env.ADMIN_PASSWORD ?? await rl.question('Admin password: ')
rl.close()
if (password.length < 8) throw new Error('Use at least 8 characters.')
const N = 16384, r = 8, p = 1
const salt = randomBytes(16)
const key = await new Promise<Buffer>((resolve, reject) =>
  scrypt(password.normalize('NFKC'), salt, 32, { N, r, p }, (error, k) => (error ? reject(error) : resolve(k))))
console.log(`ADMIN_PASSWORD_HASH=${['scrypt', N, r, p, salt.toString('base64url'), key.toString('base64url')].join(':')}`)
