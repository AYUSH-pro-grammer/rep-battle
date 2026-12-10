import { TRACKING } from '../engine/config'
import { LANDMARK_INDEX } from '../engine/geometry'
import type { Landmark } from '../engine/types'

const L = LANDMARK_INDEX.left
const R = LANDMARK_INDEX.right
const limbs = (s: typeof L): [number, number][] => [
  [s.shoulder, s.elbow],
  [s.elbow, s.wrist],
  [s.shoulder, s.hip],
  [s.hip, s.knee],
  [s.knee, s.ankle],
]
const BONES: [number, number][] = [
  [L.shoulder, R.shoulder],
  [L.hip, R.hip],
  ...limbs(L),
  ...limbs(R),
]
const JOINTS = [...Object.values(L), ...Object.values(R)]
const DRAW_VISIBILITY = TRACKING.minVisibility * 0.6

/**
 * Draws in video pixels. The canvas has the video's own pixel size and shares
 * its CSS box, so browser scaling, cropping and mirroring hit both the same way.
 */
export function drawSkeleton(
  canvas: HTMLCanvasElement,
  landmarks: Landmark[] | null,
  width: number,
  height: number,
  color: string,
): void {
  if (canvas.width !== width) canvas.width = width
  if (canvas.height !== height) canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  ctx.clearRect(0, 0, width, height)
  if (!landmarks) return

  const unit = Math.max(width, height) / 160
  const seen = (i: number) => (landmarks[i]?.visibility ?? 0) >= DRAW_VISIBILITY
  const x = (i: number) => landmarks[i].x * width
  const y = (i: number) => landmarks[i].y * height

  ctx.lineCap = 'round'
  const bones = BONES.filter(([a, b]) => seen(a) && seen(b))
  // A dark outline under every bone keeps the color readable on any background.
  for (const [stroke, thickness] of [
    ['rgba(0, 0, 0, 0.6)', unit * 1.9],
    [color, unit],
  ] as const) {
    ctx.strokeStyle = stroke
    ctx.lineWidth = thickness
    for (const [a, b] of bones) {
      ctx.beginPath()
      ctx.moveTo(x(a), y(a))
      ctx.lineTo(x(b), y(b))
      ctx.stroke()
    }
  }
  for (const i of JOINTS.filter(seen)) {
    ctx.beginPath()
    ctx.arc(x(i), y(i), unit * 1.2, 0, Math.PI * 2)
    ctx.fillStyle = color
    ctx.fill()
    ctx.lineWidth = unit * 0.45
    ctx.strokeStyle = '#15171a'
    ctx.stroke()
  }
}

export function clearSkeleton(canvas: HTMLCanvasElement): void {
  canvas.getContext('2d')?.clearRect(0, 0, canvas.width, canvas.height)
}
