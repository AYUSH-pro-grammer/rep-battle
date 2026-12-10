/**
 * The two pixel mentors, Pip and Dex, drawn on a 64 × 64 grid from simple
 * shapes. Both share the crop, eye line, light (from the upper left), palette
 * size and outline, so they read as a pair. Drawn from written descriptions;
 * no photo is bundled.
 */

export type MentorId = 'pip' | 'dex'
export type Mood = 'neutral' | 'cue' | 'cheer' | 'cheer2'
export const SPRITE = 64

type Grid = (string | null)[]

const OUT = '#141218'
const SKIN = '#c68a62'
const SKIN_HI = '#d9a27b'
const SKIN_SH = '#a26a4a'
const HAIR = '#1e191b'
const HAIR_HI = '#3b3236'
const MOUTH = '#5a2723'
const LIP = '#8d4b40'
const TEETH = '#f4efe6'
const BLUSH = '#d47a68'
const WHITE = '#ffffff'

export const MENTOR_COLORS: Record<MentorId, { accent: string; soft: string }> = {
  pip: { accent: '#8fcf45', soft: '#e7f5d3' },
  dex: { accent: '#f0a531', soft: '#fcebcc' },
}

function canvas() {
  const grid: Grid = Array(SPRITE * SPRITE).fill(null)
  const set = (x: number, y: number, color: string | null) => {
    if (x >= 0 && y >= 0 && x < SPRITE && y < SPRITE) grid[y * SPRITE + x] = color
  }
  const get = (x: number, y: number) => (x >= 0 && y >= 0 && x < SPRITE && y < SPRITE ? grid[y * SPRITE + x] : null)
  const inEllipse = (x: number, y: number, cx: number, cy: number, rx: number, ry: number) =>
    ((x + 0.5 - cx) / rx) ** 2 + ((y + 0.5 - cy) / ry) ** 2 <= 1
  const ellipse = (cx: number, cy: number, rx: number, ry: number, color: string, keep = (_x: number, _y: number) => true) => {
    for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) {
      for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
        if (inEllipse(x, y, cx, cy, rx, ry) && keep(x, y)) set(x, y, color)
      }
    }
  }
  const rect = (x: number, y: number, w: number, h: number, color: string) => {
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) set(i, j, color)
  }
  const dots = (color: string, ...points: [number, number][]) => points.forEach(([x, y]) => set(x, y, color))
  /** Mirrors points across the face's centre line. */
  const pair = (color: string, ...points: [number, number][]) => points.forEach(([x, y]) => { set(x, y, color); set(63 - x, y, color) })
  const tri = (a: [number, number], b: [number, number], c: [number, number], color: string) => {
    const area = (p: [number, number], q: [number, number], r: [number, number]) => (q[0] - p[0]) * (r[1] - p[1]) - (r[0] - p[0]) * (q[1] - p[1])
    for (let y = 0; y < SPRITE; y++) for (let x = 0; x < SPRITE; x++) {
      const p: [number, number] = [x + 0.5, y + 0.5]
      const s1 = area(a, b, p), s2 = area(b, c, p), s3 = area(c, a, p)
      if ((s1 >= 0 && s2 >= 0 && s3 >= 0) || (s1 <= 0 && s2 <= 0 && s3 <= 0)) set(x, y, color)
    }
  }
  /** Shades the side away from the light: pixels of `base` outside a copy of the shape moved up and left. */
  const shade = (cx: number, cy: number, rx: number, ry: number, base: string, dark: string, dx = 2.2, dy = 1.4) => {
    for (let y = 0; y < SPRITE; y++) for (let x = 0; x < SPRITE; x++) {
      if (get(x, y) === base && inEllipse(x, y, cx, cy, rx, ry) && !inEllipse(x, y, cx - dx, cy - dy, rx, ry)) set(x, y, dark)
    }
  }
  /** A one-pixel outline around the whole figure. */
  const outline = () => {
    const filled = grid.map((c) => c !== null)
    for (let y = 0; y < SPRITE; y++) for (let x = 0; x < SPRITE; x++) {
      if (filled[y * SPRITE + x]) continue
      const near = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => {
        const nx = x + dx, ny = y + dy
        return nx >= 0 && ny >= 0 && nx < SPRITE && ny < SPRITE && filled[ny * SPRITE + nx]
      })
      if (near) set(x, y, OUT)
    }
  }
  return { grid, set, get, ellipse, rect, dots, pair, tri, shade, outline, inEllipse }
}

function face(c: ReturnType<typeof canvas>, mood: Mood, mouthY: number, beard: boolean) {
  const cheer = mood === 'cheer' || mood === 'cheer2'
  // Eyes on the same line for both mentors.
  if (cheer) {
    c.pair(OUT, [25, 31], [26, 30], [27, 30], [28, 31])
  } else {
    c.pair(OUT, [26, 30], [27, 30], [26, 31], [27, 31])
    c.pair(WHITE, [26, 30])
  }
  // Nose, lit from the left.
  c.dots(SKIN_SH, [32, 33], [32, 34], [33, 35])
  c.dots(SKIN_HI, [31, 33])
  const y = mouthY
  if (cheer) {
    c.rect(28, y, 8, 3, MOUTH)
    c.rect(29, y, 6, 1, TEETH)
    c.pair(MOUTH, [27, y - 1])
    if (!beard) c.pair(BLUSH, [23, 35], [24, 35])
  } else if (mood === 'cue') {
    c.rect(30, y, 4, 2, MOUTH)
    c.pair(LIP, [29, y])
  } else {
    c.pair(MOUTH, [28, y - 1], [29, y], [30, y], [31, y])
  }
}

function pip(mood: Mood): Grid {
  const c = canvas()
  const HOODIE = '#2d323a', HOODIE_SH = '#22262d', HOOD = '#3b414b', FRAME = '#e3e8ec'
  const { accent } = MENTOR_COLORS.pip
  // Shoulder-length hair behind the head, tucked back behind the ears.
  c.ellipse(32, 31, 17, 18, HAIR)
  c.rect(15, 31, 34, 17, HAIR)
  c.ellipse(32, 47, 17, 5, HAIR)
  // Hoodie, with the hood bunched round the neck and green drawstrings.
  c.ellipse(32, 73, 31, 19, HOODIE)
  c.shade(32, 73, 31, 19, HOODIE, HOODIE_SH, 4, 0)
  c.rect(28, 41, 8, 13, SKIN_SH)
  c.ellipse(32, 55, 13, 5, HOOD)
  c.ellipse(32, 53.5, 5, 3, SKIN_SH)
  c.rect(29, 57, 1, 5, accent)
  c.rect(34, 57, 1, 5, accent)
  c.dots(WHITE, [29, 62], [34, 62])
  // Head and ears.
  c.ellipse(32, 30, 12, 15, SKIN)
  c.shade(32, 30, 12, 15, SKIN, SKIN_SH)
  c.ellipse(20, 31, 2, 3, SKIN)
  c.ellipse(44, 31, 2, 3, SKIN_SH)
  // Hair over the top, parted a little to the left.
  const hairline = (x: number) => 19 + ((x + 0.5 - 30) / 12) ** 2 * 8
  c.ellipse(32, 25, 13.5, 12, HAIR, (x, y) => y + 0.5 < hairline(x))
  c.dots(HAIR_HI, [23, 17], [24, 16], [25, 15], [26, 15], [27, 14], [28, 14], [17, 30], [17, 34], [17, 38])
  c.dots(SKIN, [20, 29])
  // Brows.
  const browY = mood === 'cue' ? 25 : 26
  c.rect(24, browY, 4, 1, HAIR)
  c.rect(36, mood === 'cue' ? 24 : browY, 4, 1, HAIR)
  face(c, mood, 38, false)
  // Clear glasses: thin light frames that show against both skin and hair.
  for (const x0 of [23, 33]) {
    c.rect(x0, 27, 8, 1, FRAME); c.rect(x0, 33, 8, 1, FRAME)
    c.rect(x0, 28, 1, 5, FRAME); c.rect(x0 + 7, 28, 1, 5, FRAME)
    c.dots(WHITE, [x0 + 1, 28])
  }
  c.dots(FRAME, [31, 29], [32, 29], [21, 29], [22, 29], [41, 29], [42, 29])
  c.outline()
  if (mood === 'cheer' || mood === 'cheer2') sparkle(c, mood, accent)
  return c.grid
}

function dex(mood: Mood): Grid {
  const c = canvas()
  const SHIRT = '#253140', SHIRT_SH = '#1b2430', COLLAR = '#354457', FRAME = '#121016', LENS = '#5d6776', LENS_HI = '#a3aebb'
  const BEARD = '#2a211e'
  const { accent } = MENTOR_COLORS.dex
  // Dark collared shirt.
  c.ellipse(32, 73, 31, 19, SHIRT)
  c.shade(32, 73, 31, 19, SHIRT, SHIRT_SH, 4, 0)
  c.rect(28, 41, 8, 13, SKIN_SH)
  c.tri([23, 52], [31, 52], [29, 60], COLLAR)
  c.tri([33, 52], [41, 52], [35, 60], COLLAR)
  c.tri([29, 52], [35, 52], [32, 57], SKIN_SH)
  c.dots(accent, [32, 60], [32, 62])
  // Head and ears.
  c.ellipse(32, 31, 12, 15, SKIN)
  c.shade(32, 31, 12, 15, SKIN, SKIN_SH)
  c.ellipse(20, 31, 2, 3, SKIN)
  c.ellipse(44, 31, 2, 3, SKIN_SH)
  // Swept-up wavy hair: volume on top, short at the sides.
  const hairline = (x: number) => 21 + ((x + 0.5 - 32) / 12) ** 2 * 5
  c.ellipse(32, 21, 13.5, 10, HAIR, (x, y) => y + 0.5 < hairline(x))
  c.ellipse(31, 14, 14, 8, HAIR)
  c.ellipse(21, 13, 4, 4, HAIR)
  c.ellipse(28, 8, 5, 3.5, HAIR)
  c.ellipse(37, 8.5, 5, 3.5, HAIR)
  c.ellipse(43, 12, 3.5, 4, HAIR)
  c.dots(HAIR_HI, [23, 15], [24, 14], [25, 13], [26, 12], [30, 12], [31, 11], [32, 10], [33, 9], [36, 13], [37, 12], [38, 11])
  c.rect(20, 23, 2, 9, HAIR)
  c.rect(42, 23, 2, 9, HAIR)
  // Short beard along the jaw and chin, joined to the sideburns.
  for (let y = 31; y < 47; y++) for (let x = 19; x < 46; x++) {
    if (!c.inEllipse(x, y, 32, 31, 12, 15)) continue
    const jaw = y >= 37 || (y >= 32 && (x <= 22 || x >= 41))
    if (jaw) c.set(x, y, BEARD)
  }
  // Moustache.
  c.rect(27, 36, 10, 2, HAIR)
  c.dots(HAIR, [27, 38], [36, 38])
  c.dots(SKIN, [31, 38], [32, 38])
  // Brows, broad.
  const raise = mood === 'cue' ? 1 : 0
  c.rect(23, 25, 7, 1, HAIR)
  c.rect(34, 25 - raise, 7, 1, HAIR)
  face(c, mood, 39, true)
  // Broad dark glasses, thick on top.
  for (const x0 of [22, 33]) {
    c.rect(x0 + 1, 28, 7, 5, LENS)
    c.rect(x0, 26, 9, 2, FRAME); c.rect(x0, 33, 9, 1, FRAME)
    c.rect(x0, 28, 1, 5, FRAME); c.rect(x0 + 8, 28, 1, 5, FRAME)
    c.dots(LENS_HI, [x0 + 1, 28], [x0 + 2, 28])
  }
  if (mood === 'cheer' || mood === 'cheer2') c.pair(OUT, [25, 31], [26, 30], [27, 30], [28, 31])
  else c.pair(OUT, [26, 30], [27, 30], [26, 31], [27, 31])
  c.dots(FRAME, [31, 28], [32, 28], [20, 28], [21, 28], [42, 28], [43, 28])
  c.outline()
  if (mood === 'cheer' || mood === 'cheer2') sparkle(c, mood, accent)
  return c.grid
}

/** A small four-point star, in a different place on each celebration frame. */
function sparkle(c: ReturnType<typeof canvas>, mood: Mood, color: string) {
  const spots: [number, number][] = mood === 'cheer' ? [[9, 14], [55, 22]] : [[12, 8], [53, 12], [6, 30]]
  for (const [x, y] of spots) c.dots(color, [x, y], [x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1])
  for (const [x, y] of spots) c.dots(WHITE, [x, y])
}

const cache = new Map<string, Grid>()

/** The sprite as 64 × 64 colours (null is transparent), row by row. */
export function sprite(mentor: MentorId, mood: Mood): Grid {
  const key = `${mentor}-${mood}`
  let grid = cache.get(key)
  if (!grid) cache.set(key, grid = mentor === 'pip' ? pip(mood) : dex(mood))
  return grid
}

/** Runs of one colour on a row, for drawing as SVG rectangles. */
export function runs(grid: Grid): { x: number; y: number; w: number; color: string }[] {
  const out: { x: number; y: number; w: number; color: string }[] = []
  for (let y = 0; y < SPRITE; y++) {
    let x = 0
    while (x < SPRITE) {
      const color = grid[y * SPRITE + x]
      let w = 1
      while (x + w < SPRITE && grid[y * SPRITE + x + w] === color) w++
      if (color) out.push({ x, y, w, color })
      x += w
    }
  }
  return out
}
