// Puts the MediaPipe runtime and pose model in public/mediapipe so the app
// serves them itself. The WASM files are copied from the installed npm package,
// so the runtime always matches the JS version.
import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const pkg = join(root, 'node_modules/@mediapipe/tasks-vision')
const out = join(root, 'public/mediapipe')

const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task'
const MODEL_MD5 = 'BKdd33yBGsehpFIyZt19iA==' // published by the storage bucket
const md5 = (buf) => createHash('md5').update(buf).digest('base64')

mkdirSync(join(out, 'wasm'), { recursive: true })
for (const f of ['vision_wasm_internal.js', 'vision_wasm_internal.wasm']) {
  copyFileSync(join(pkg, 'wasm', f), join(out, 'wasm', f))
}
for (const f of ['LICENSE', 'NOTICE']) copyFileSync(join(pkg, f), join(out, f))

const model = join(out, 'pose_landmarker_lite.task')
if (!existsSync(model) || md5(readFileSync(model)) !== MODEL_MD5) {
  console.log('Downloading pose model (5.8 MB)...')
  const res = await fetch(MODEL_URL)
  if (!res.ok) throw new Error(`Model download failed: HTTP ${res.status}`)
  const buf = Buffer.from(await res.arrayBuffer())
  if (md5(buf) !== MODEL_MD5) throw new Error('Model checksum mismatch')
  writeFileSync(model, buf)
}
console.log('MediaPipe assets ready.')
