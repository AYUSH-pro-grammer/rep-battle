// Writes the mentor sprites as PNG files at whole-number scales, into public/mentors/.
// Run with: node scripts/export-mentors.ts
import { mkdirSync, writeFileSync } from 'node:fs'
import { deflateSync } from 'node:zlib'
import { SPRITE, sprite, type MentorId, type Mood } from '../src/mentors/sprites.ts'

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})
const crc = (buf: Buffer) => {
  let c = 0xffffffff
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}
const chunk = (type: string, data: Buffer) => {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length)
  const body = Buffer.concat([Buffer.from(type), data])
  const sum = Buffer.alloc(4); sum.writeUInt32BE(crc(body))
  return Buffer.concat([len, body, sum])
}

function png(grid: (string | null)[], scale: number): Buffer {
  const size = SPRITE * scale
  const raw = Buffer.alloc((size * 4 + 1) * size)
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0
    for (let x = 0; x < size; x++) {
      const color = grid[Math.floor(y / scale) * SPRITE + Math.floor(x / scale)]
      const at = y * (size * 4 + 1) + 1 + x * 4
      if (!color) continue
      raw[at] = parseInt(color.slice(1, 3), 16)
      raw[at + 1] = parseInt(color.slice(3, 5), 16)
      raw[at + 2] = parseInt(color.slice(5, 7), 16)
      raw[at + 3] = 255
    }
  }
  const header = Buffer.alloc(13)
  header.writeUInt32BE(size, 0); header.writeUInt32BE(size, 4)
  header[8] = 8; header[9] = 6
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))])
}

const out = new URL('../public/mentors/', import.meta.url)
mkdirSync(out, { recursive: true })
for (const mentor of ['pip', 'dex'] as MentorId[]) {
  for (const mood of ['neutral', 'cue', 'cheer', 'cheer2'] as Mood[]) {
    for (const scale of [1, 4]) {
      writeFileSync(new URL(`${mentor}-${mood}${scale > 1 ? `@${scale}x` : ''}.png`, out), png(sprite(mentor, mood), scale))
    }
  }
}
console.log('Wrote mentor sprites to public/mentors/')
