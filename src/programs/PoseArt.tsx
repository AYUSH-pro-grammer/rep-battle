import type { Pose } from './curriculum'

type Pt = [number, number]
type Figure = { head: Pt; shoulder: Pt; hand: Pt; hip: Pt; knee?: Pt; foot: Pt; props?: React.ReactNode }

const FLOOR = 70
const box = (x: number, y: number, w: number) => <rect x={x} y={y} width={w} height={FLOOR - y} rx="2" className="prop" />

const FIGURES: Record<Pose, Figure> = {
  incline: { head: [36, 30], shoulder: [44, 36], hand: [44, 50], hip: [92, 52], foot: [136, FLOOR], props: box(22, 50, 34) },
  kneel: { head: [38, 44], shoulder: [46, 48], hand: [46, FLOOR], hip: [92, 50], knee: [96, FLOOR], foot: [124, FLOOR] },
  plank: { head: [32, 46], shoulder: [40, 50], hand: [40, FLOOR], hip: [90, 56], foot: [138, 66] },
  pushup: { head: [34, 56], shoulder: [42, 60], hand: [42, FLOOR], hip: [90, 62], foot: [138, 67] },
  pike: { head: [58, 58], shoulder: [62, 50], hand: [56, FLOOR], hip: [90, 22], foot: [122, FLOOR] },
  'pike-high': { head: [56, 58], shoulder: [60, 50], hand: [54, FLOOR], hip: [80, 22], foot: [112, 44], props: box(104, 44, 36) },
  wall: { head: [104, 62], shoulder: [108, 54], hand: [102, FLOOR], hip: [122, 30], foot: [134, 8], props: <rect x="138" y="2" width="6" height={FLOOR - 2} className="prop" /> },
  mobility: { head: [80, 14], shoulder: [80, 24], hand: [60, 18], hip: [80, 48], foot: [72, FLOOR] },
}

/** A simple line drawing of the setup position. */
export function PoseArt({ pose, label }: { pose: Pose; label: string }) {
  const f = FIGURES[pose]
  const line = (pts: Pt[]) => pts.map(([x, y]) => `${x},${y}`).join(' ')
  return <svg className="pose-art" viewBox="0 0 160 78" role="img" aria-label={label}>
    <line x1="4" y1={FLOOR} x2="156" y2={FLOOR} className="floor" />
    {f.props}
    {pose === 'mobility' && <>
      <polyline points={line([[80, 24], [100, 18]])} className="limb" />
      <polyline points={line([[80, 48], [88, FLOOR]])} className="limb" />
      <path d="M52 10a10 10 0 1 0 14 2M106 12a10 10 0 1 1-14 2" className="motion" />
    </>}
    <polyline points={line(f.knee ? [f.hip, f.knee, f.foot] : [f.hip, f.foot])} className="limb" />
    <polyline points={line([f.shoulder, f.hip])} className="limb torso" />
    <polyline points={line([f.shoulder, f.hand])} className="limb" />
    <circle cx={f.head[0]} cy={f.head[1]} r="6" className="head" />
  </svg>
}
