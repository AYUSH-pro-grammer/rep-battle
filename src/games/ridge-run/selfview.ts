import type { NormalizedLandmark } from '@mediapipe/tasks-vision'

const BONES: [number, number][] = [
  [11, 12], [11, 13], [13, 15], [12, 14], [14, 16],
  [11, 23], [12, 24], [23, 24],
  [23, 25], [25, 27], [24, 26], [26, 28],
]
const JOINTS = [0, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28]
const SEEN = 0.5

/** Draws the body the camera sees over your own picture, mirrored like it. */
export function drawBody(canvas: HTMLCanvasElement, landmarks: NormalizedLandmark[] | null, low: boolean): void {
  const ratio = Math.min(devicePixelRatio, 2)
  const w = Math.round(canvas.clientWidth * ratio)
  const h = Math.round(canvas.clientHeight * ratio)
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w
    canvas.height = h
  }
  const g = canvas.getContext('2d')!
  g.clearRect(0, 0, w, h)
  if (!landmarks) return
  const at = (i: number) => ({ x: (1 - landmarks[i].x) * w, y: landmarks[i].y * h })
  const seen = (i: number) => (landmarks[i].visibility ?? 1) >= SEEN
  const size = Math.max(1.5, w / 120)
  g.lineCap = 'round'
  for (const [width, color] of [[size * 2.4, 'rgb(29 58 46 / 70%)'], [size, low ? '#ff7a59' : '#c9f04f']] as const) {
    g.lineWidth = width
    g.strokeStyle = color
    g.beginPath()
    for (const [a, b] of BONES) {
      if (!seen(a) || !seen(b)) continue
      const p = at(a)
      const q = at(b)
      g.moveTo(p.x, p.y)
      g.lineTo(q.x, q.y)
    }
    g.stroke()
  }
  g.fillStyle = '#fff'
  for (const i of JOINTS) {
    if (!seen(i)) continue
    const p = at(i)
    g.beginPath()
    g.arc(p.x, p.y, size * (i === 0 ? 2.2 : 1.2), 0, Math.PI * 2)
    g.fill()
  }
}
