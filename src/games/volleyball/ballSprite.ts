/** Draws a spinning volleyball: a sphere with 6 faces of 3 panels each. */
const SIZE = 144
const YELLOW = [255, 209, 41]
const BLUE = [32, 68, 178]
const WHITE = [248, 248, 244]
const SEAM = [38, 44, 70]

export class BallSprite {
  readonly canvas = document.createElement('canvas')
  private ctx: CanvasRenderingContext2D
  private image: ImageData

  constructor() {
    this.canvas.width = this.canvas.height = SIZE
    this.ctx = this.canvas.getContext('2d')!
    this.image = this.ctx.createImageData(SIZE, SIZE)
  }

  /** Angles in radians: `pitch` tumbles forwards, `yaw` turns sideways. */
  render(pitch: number, yaw: number): HTMLCanvasElement {
    const { data } = this.image
    const [sp, cp, sy, cy] = [Math.sin(pitch), Math.cos(pitch), Math.sin(yaw), Math.cos(yaw)]
    const half = SIZE / 2
    for (let j = 0, i = 0; j < SIZE; j++) {
      for (let k = 0; k < SIZE; k++, i += 4) {
        const nx = (k + 0.5 - half) / (half - 1)
        const ny = (half - j - 0.5) / (half - 1)
        const d2 = nx * nx + ny * ny
        if (d2 >= 1) {
          data[i + 3] = 0
          continue
        }
        const nz = Math.sqrt(1 - d2)
        const y1 = ny * cp - nz * sp
        const z1 = ny * sp + nz * cp
        const x = nx * cy + z1 * sy
        const z = z1 * cy - nx * sy
        const color = panel(x, y1, z)
        const light = 0.5 + 0.55 * Math.max(0, nx * -0.35 + ny * 0.65 + nz * 0.67)
        data[i] = color[0] * light
        data[i + 1] = color[1] * light
        data[i + 2] = color[2] * light
        data[i + 3] = 255 * Math.min(1, (1 - Math.sqrt(d2)) * half)
      }
    }
    this.ctx.putImageData(this.image, 0, 0)
    return this.canvas
  }
}

function panel(x: number, y: number, z: number): number[] {
  const ax = Math.abs(x)
  const ay = Math.abs(y)
  const az = Math.abs(z)
  // `along` picks the strip; it runs in a different direction on each pair of faces.
  let along: number
  let across: number
  if (ax >= ay && ax >= az) [along, across] = [y / ax, z / ax]
  else if (ay >= az) [along, across] = [z / ay, x / ay]
  else [along, across] = [x / az, y / az]
  const a = Math.abs(along)
  if (a > 0.96 || Math.abs(across) > 0.96 || Math.abs(a - 0.34) < 0.025) return SEAM
  return a < 0.34 ? WHITE : along > 0 ? YELLOW : BLUE
}
