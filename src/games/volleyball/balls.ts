/**
 * World units: x right, y up, z away from the player. The player's hands move on
 * the plane z = 0, where the shorter side of the screen runs from -1 to 1.
 */
export interface Vec3 {
  x: number
  y: number
  z: number
}

export const BALL_RADIUS = 0.2
export const FLOOR_Y = -1.15
export const NET_Z = 4.5
export const NET_TOP = 1.25
export const SERVE_Z = 9

export type BallType = 'straight' | 'float' | 'curve' | 'drop' | 'smash' | 'cut'

export interface BallSpec {
  name: string
  hint: string
  /** Flight time in seconds before the mode speeds it up or slows it down. */
  flight: number
  /** Height of the arc. */
  lift: number
  contactY: number
  jump: boolean
  /** Turns per second around x (top spin), y (side spin). */
  spin: [number, number]
  bonus: number
  trail: string
}

export const BALLS: Record<BallType, BallSpec> = {
  straight: { name: 'Straight', hint: 'Clean line, no tricks', flight: 1.0, lift: 1.0, contactY: 1.8, jump: false, spin: [1.2, 0], bonus: 0, trail: '#ffffff' },
  float: { name: 'Float', hint: 'No spin, so it wobbles', flight: 1.2, lift: 1.3, contactY: 1.8, jump: false, spin: [0, 0], bonus: 30, trail: '#bfe9ff' },
  curve: { name: 'Curve', hint: 'Starts one way, bends back', flight: 1.08, lift: 0.95, contactY: 1.9, jump: true, spin: [0.4, 3], bonus: 30, trail: '#7df0c0' },
  drop: { name: 'Drop', hint: 'Flies high, then dives', flight: 1.12, lift: 1.5, contactY: 1.9, jump: true, spin: [4, 0], bonus: 30, trail: '#ffe14d' },
  smash: { name: 'Smash', hint: 'Straight and very fast', flight: 0.72, lift: 0.55, contactY: 2.6, jump: true, spin: [5, 0], bonus: 50, trail: '#ff5a36' },
  cut: { name: 'Cut smash', hint: 'A smash that bends late', flight: 0.82, lift: 0.6, contactY: 2.6, jump: true, spin: [3, 4], bonus: 70, trail: '#ff4fa3' },
}

export interface Serve {
  type: BallType
  from: Vec3
  target: { x: number; y: number }
  /** -1 or 1: the side the ball swings out to. */
  side: number
  /** Varies the wobble of a float. */
  phase: number
  duration: number
}

/** Where the ball is after a fraction `u` (0..1) of its flight. */
export function ballAt(serve: Serve, u: number): Vec3 {
  const { from, target, side, phase } = serve
  const arc = 4 * u * (1 - u)
  let x = from.x + (target.x - from.x) * u
  let y = from.y + (target.y - from.y) * u + arc * BALLS[serve.type].lift
  switch (serve.type) {
    case 'float': {
      const fade = Math.sin(Math.PI * u)
      x += 0.5 * fade * Math.sin(phase + u * 13)
      y += 0.22 * fade * Math.sin(phase * 1.7 + u * 17)
      break
    }
    case 'curve':
      x += side * 2.3 * Math.sin(Math.PI * u)
      break
    case 'drop':
      // Stays up for longer than a normal arc, so the dive comes late.
      y += 2.2 * u * u * (1 - u)
      break
    case 'cut':
      x += side * 1.7 * Math.sin(Math.PI * u ** 1.9)
      break
    case 'straight':
    case 'smash':
      break
  }
  return { x, y, z: from.z * (1 - u) }
}
