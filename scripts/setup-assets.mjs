// Puts the MediaPipe runtime and models in public/mediapipe so the app serves
// them themselves. The WASM files come from the installed npm package, so the
// runtime always matches the JS version.
import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const pkg = join(root, 'node_modules/@mediapipe/tasks-vision')
const out = join(root, 'public/mediapipe')
const bucket = 'https://storage.googleapis.com/mediapipe-models'

// The MD5 values are the ones published by the storage bucket.
const models = [
  {
    file: 'hand_landmarker.task',
    url: `${bucket}/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task`,
    md5: 'FTGEMOo4UWcP6ZFBFqnPrQ==',
  },
  {
    file: 'pose_landmarker_lite.task',
    url: `${bucket}/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task`,
    md5: 'BKdd33yBGsehpFIyZt19iA==',
  },
]
const md5 = (buf) => createHash('md5').update(buf).digest('base64')

mkdirSync(join(out, 'wasm'), { recursive: true })
for (const f of ['vision_wasm_internal.js', 'vision_wasm_internal.wasm']) {
  copyFileSync(join(pkg, 'wasm', f), join(out, 'wasm', f))
}
for (const f of ['LICENSE', 'NOTICE']) copyFileSync(join(pkg, f), join(out, f))

for (const model of models) {
  const path = join(out, model.file)
  if (existsSync(path) && md5(readFileSync(path)) === model.md5) continue
  console.log(`Downloading ${model.file}...`)
  const res = await fetch(model.url)
  if (!res.ok) throw new Error(`${model.file}: HTTP ${res.status}`)
  const buf = Buffer.from(await res.arrayBuffer())
  if (md5(buf) !== model.md5) throw new Error(`${model.file}: checksum mismatch`)
  writeFileSync(path, buf)
}
console.log('MediaPipe assets ready.')
