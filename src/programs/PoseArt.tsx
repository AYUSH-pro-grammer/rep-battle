import type { Pose } from './curriculum'

type Pt = [number, number]
type Limb = [Pt, Pt, Pt]
/** A side-on figure: the near arm and leg, plus the far ones drawn a shade lighter. */
type Figure = { head: Pt; shoulder: Pt; hip: Pt; arm: Limb; leg: Limb; farArm?: Limb; farLeg?: Limb; props?: React.ReactNode }

const FLOOR = 98
const box = (x: number, y: number, w: number) => <rect x={x} y={y} width={w} height={FLOOR - y} rx="3" className="prop" />
const shift = (limb: Limb, dx: number): Limb => limb.map(([x, y], i) => (i === 0 ? [x, y] : [x + dx, y])) as Limb

function side(f: Figure & { far?: number }): Figure {
  const dx = f.far ?? 7
  return { ...f, farArm: shift(f.arm, dx), farLeg: shift(f.leg, dx) }
}

const FIGURES: Record<Pose, Figure> = {
  incline: side({ head: [32, 30], shoulder: [46, 38], hip: [112, 64], arm: [[46, 38], [47, 52], [50, 66]], leg: [[112, 64], [148, 81], [182, 96]], props: box(26, 66, 48) }),
  kneel: side({ head: [30, 58], shoulder: [44, 66], hip: [104, 70], arm: [[44, 66], [44, 82], [44, 98]], leg: [[104, 70], [122, 96], [160, 96]] }),
  plank: side({ head: [28, 56], shoulder: [42, 64], hip: [110, 74], arm: [[42, 64], [42, 81], [42, 98]], leg: [[110, 74], [146, 84], [180, 95]] }),
  pushup: side({ head: [30, 55], shoulder: [44, 62], hip: [112, 73], arm: [[44, 62], [45, 80], [47, 98]], leg: [[112, 73], [148, 84], [182, 95]] }),
  pike: side({ head: [60, 82], shoulder: [68, 72], hip: [108, 34], arm: [[68, 72], [63, 85], [58, 98]], leg: [[108, 34], [128, 66], [146, 98]] }),
  'pike-high': side({ head: [60, 82], shoulder: [68, 72], hip: [104, 36], arm: [[68, 72], [63, 85], [58, 98]], leg: [[104, 36], [128, 50], [152, 64]], props: box(142, 64, 46) }),
  wall: side({ head: [144, 76], shoulder: [156, 68], hip: [164, 38], arm: [[156, 68], [153, 83], [150, 98]], leg: [[164, 38], [168, 21], [170, 5]], far: -6,
    props: <rect x="178" y="0" width="7" height={FLOOR} className="prop" /> }),
  handstand: {
    head: [100, 81], shoulder: [100, 69], hip: [101, 36],
    arm: [[100, 69], [95, 84], [93, 98]], farArm: [[100, 69], [106, 84], [109, 98]],
    leg: [[101, 36], [100, 20], [99, 5]], farLeg: [[101, 36], [103, 20], [104, 5]],
  },
  mobility: {
    head: [100, 14], shoulder: [100, 28], hip: [100, 60],
    arm: [[100, 28], [82, 22], [72, 10]], farArm: [[100, 28], [118, 22], [128, 10]],
    leg: [[100, 60], [96, 79], [94, 98]], farLeg: [[100, 60], [105, 79], [107, 98]],
  },
}

const path = (pts: Pt[]) => `M${pts.map(([x, y]) => `${x} ${y}`).join(' L')}`
/** A point part of the way along a line, for where the shorts end. */
const along = ([ax, ay]: Pt, [bx, by]: Pt, t: number): Pt => [ax + (bx - ax) * t, ay + (by - ay) * t]

/** A solid drawing of the setup position. */
export function PoseArt({ pose, label }: { pose: Pose; label: string }) {
  const f = FIGURES[pose]
  const [hx, hy] = f.head
  const [sx, sy] = f.shoulder
  // Hair sits on the side of the head away from the neck.
  const angle = Math.atan2(hy - sy, hx - sx)
  const hair = (a: number) => [hx + Math.cos(angle + a) * 8.5, hy + Math.sin(angle + a) * 8.5]
  const [h1x, h1y] = hair(-1.2)
  const [h2x, h2y] = hair(1.2)
  const shorts = (leg: Limb) => path([leg[0], along(leg[0], leg[1], 0.55)])
  const shoe = (leg: Limb) => {
    const [kx, ky] = leg[1]
    const [fx, fy] = leg[2]
    const len = Math.hypot(fx - kx, fy - ky) || 1
    return path([[fx - ((fx - kx) / len) * 3, fy - ((fy - ky) / len) * 3], [fx + ((fx - kx) / len) * 2, fy + ((fy - ky) / len) * 2]])
  }
  const left = Math.min(f.arm[2][0], f.leg[2][0])
  const right = Math.max(f.arm[2][0], f.leg[2][0])
  return <svg className="pose-art" viewBox="0 -8 200 114" role="img" aria-label={label}>
    <ellipse cx={(left + right) / 2} cy={FLOOR + 1} rx={Math.max(18, (right - left) / 2 + 10)} ry="3" className="shadow" />
    <line x1="4" y1={FLOOR} x2="196" y2={FLOOR} className="floor" />
    {f.props}
    {pose === 'mobility' && <path d="M60 20a14 14 0 1 0 20-12M140 20a14 14 0 1 1-20-12" className="motion" />}
    <g className="far">
      {f.farLeg && <><path d={path(f.farLeg)} className="leg" /><path d={shoe(f.farLeg)} className="shoe" /><path d={shorts(f.farLeg)} className="shorts" /></>}
      {f.farArm && <path d={path(f.farArm)} className="arm" />}
    </g>
    <path d={path(f.leg)} className="leg" />
    <path d={shoe(f.leg)} className="shoe" />
    <path d={path([f.shoulder, f.hip])} className="torso" />
    <path d={shorts(f.leg)} className="shorts" />
    <circle cx={hx} cy={hy} r="8" className="head" />
    <path d={`M${h1x} ${h1y} A8.5 8.5 0 0 1 ${h2x} ${h2y}`} className="hair" />
    <path d={path(f.arm)} className="arm" />
  </svg>
}
