import * as THREE from 'three'
import type { Kind, Orb, Row } from './run'

/** Metres between lane centres. */
export const LANE_W = 2.2
const TRACK_W = LANE_W * 3
const STAND_EYE = 1.6
const LOW_EYE = 0.78
/** Metres per footstep, for the head bob. */
const STRIDE = 1.15
/** Scenery repeats every this many metres. */
const SPAN = 170
const MAX_ORBS = 48

const C = {
  skyTop: '#86b4cf',
  skyMid: '#dbe7e4',
  horizon: '#f2eddc',
  track: '#ebe7da',
  seam: '#e1dccd',
  laneLine: '#d2ccb8',
  edge: '#1d3a2e',
  grassA: '#9cc27a',
  grassB: '#93ba71',
  foliage: '#3f6e4a',
  foliage2: '#55855a',
  trunk: '#6b5743',
  bush: '#6f9c5d',
  hill: '#7fa68b',
  hurdle: '#c9f04f',
  beam: '#ff7a59',
  block: '#24453a',
  post: '#1d3a2e',
  orb: '#ffd129',
}

/** One piece of scenery: metres along the run, place, size and turn. */
interface Item {
  at: number
  x: number
  y: number
  s: THREE.Vector3
  r: number
}

export interface View {
  /** Metres run. */
  d: number
  /** Lanes from the middle. */
  x: number
  /** Feet height of a jump, in metres. */
  air: number
  low: boolean
  /** Seconds since the last hit. */
  hitAge: number
  rows: readonly Row[]
  orbs: readonly Orb[]
}

function canvasTexture(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  draw(canvas.getContext('2d')!)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  return texture
}

const lambert = (color: string, extra: THREE.MeshLambertMaterialParameters = {}) =>
  new THREE.MeshLambertMaterial({ color, flatShading: true, ...extra })

/**
 * Draws the run from the runner's own eyes: the track, the land around it,
 * the obstacles and orbs. The runner is never drawn.
 */
export class World {
  private renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera = new THREE.PerspectiveCamera(70, 1, 0.05, 260)
  private trackTex: THREE.CanvasTexture
  private grassTex: THREE.CanvasTexture
  private box = new THREE.BoxGeometry(1, 1, 1)
  private shadowGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)
  private mats = {
    hurdle: lambert(C.hurdle, { emissive: C.hurdle, emissiveIntensity: 0.15 }),
    beam: lambert(C.beam, { emissive: C.beam, emissiveIntensity: 0.12 }),
    block: lambert(C.block),
    post: lambert(C.post),
    shadow: new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.1, depthWrite: false }),
  }
  private rowGroups = new Map<number, THREE.Group>()
  private scenery: { mesh: THREE.InstancedMesh; items: Item[] }[] = []
  private orbMesh: THREE.InstancedMesh
  private dummy = new THREE.Object3D()
  private eye = STAND_EYE
  private lastX = 0
  private roll = 0
  private clock = 0
  /** Footsteps taken, for footstep sounds. */
  steps = 0

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
    this.camera.rotation.order = 'YXZ'

    this.scene.background = canvasTexture(4, 512, (g) => {
      const grad = g.createLinearGradient(0, 0, 0, 512)
      grad.addColorStop(0, C.skyTop)
      grad.addColorStop(0.42, C.skyMid)
      grad.addColorStop(0.56, C.horizon)
      grad.addColorStop(1, C.horizon)
      g.fillStyle = grad
      g.fillRect(0, 0, 4, 512)
    })
    this.scene.fog = new THREE.Fog(C.horizon, 28, 125)

    this.scene.add(new THREE.HemisphereLight('#ffffff', '#93a77f', 2.2))
    const sun = new THREE.DirectionalLight('#fff6e0', 1.6)
    sun.position.set(-4, 9, 7)
    this.scene.add(sun)

    // The track: three lanes, with a tile seam every two metres so you can feel the speed.
    this.trackTex = canvasTexture(512, 512, (g) => {
      g.fillStyle = C.track
      g.fillRect(0, 0, 512, 512)
      g.fillStyle = C.seam
      g.fillRect(0, 0, 512, 3)
      g.fillRect(0, 256, 512, 3)
      g.fillStyle = C.laneLine
      for (const x of [512 / 3, (512 * 2) / 3]) g.fillRect(x - 2, 0, 4, 512)
    })
    this.trackTex.anisotropy = this.renderer.capabilities.getMaxAnisotropy()
    this.trackTex.repeat.set(1, 240 / 4)
    const track = new THREE.Mesh(new THREE.PlaneGeometry(TRACK_W, 240).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ map: this.trackTex }))
    track.position.set(0, 0, -110)
    this.scene.add(track)

    for (const side of [-1, 1]) {
      const edge = new THREE.Mesh(this.box, this.mats.post)
      edge.scale.set(0.22, 0.14, 240)
      edge.position.set(side * (TRACK_W / 2 + 0.11), 0.07, -110)
      this.scene.add(edge)
    }

    // Mown grass: stripes across the run, so they rush past.
    this.grassTex = canvasTexture(8, 64, (g) => {
      g.fillStyle = C.grassA
      g.fillRect(0, 0, 8, 32)
      g.fillStyle = C.grassB
      g.fillRect(0, 32, 8, 32)
    })
    this.grassTex.magFilter = THREE.NearestFilter
    this.grassTex.repeat.set(1, 260 / 7)
    const grass = new THREE.Mesh(new THREE.PlaneGeometry(400, 260).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ map: this.grassTex }))
    grass.position.set(0, -0.02, -120)
    this.scene.add(grass)

    // Far hills, softened by the haze.
    const hillGeo = new THREE.IcosahedronGeometry(1, 1)
    const hillMat = lambert(C.hill)
    for (const [x, z, w, h] of [
      [-80, -150, 55, 22], [-35, -175, 40, 14], [30, -170, 50, 18], [85, -140, 45, 26], [0, -200, 70, 20], [-120, -110, 40, 30], [125, -115, 45, 24],
    ]) {
      const hill = new THREE.Mesh(hillGeo, hillMat)
      hill.scale.set(w, h, w * 0.7)
      hill.position.set(x, -h * 0.25, z)
      this.scene.add(hill)
    }

    this.addScenery()

    this.orbMesh = new THREE.InstancedMesh(
      new THREE.OctahedronGeometry(0.2, 0),
      lambert(C.orb, { emissive: C.orb, emissiveIntensity: 0.45 }),
      MAX_ORBS,
    )
    this.orbMesh.frustumCulled = false
    this.scene.add(this.orbMesh)
    this.resize()
  }

  resize(): void {
    const w = innerWidth
    const h = innerHeight
    this.renderer.setSize(w, h, false)
    this.camera.aspect = w / h
    // A tall phone screen needs a wider view to see all three lanes.
    this.camera.fov = w / h >= 1 ? 68 : 84
    this.camera.updateProjectionMatrix()
  }

  render(view: View, dt: number): void {
    this.clock += dt
    const { d } = view
    this.trackTex.offset.y = d / 4
    this.grassTex.offset.y = d / 7
    this.placeScenery(d)
    this.placeRows(view)
    this.placeOrbs(view)

    // Your eyes: low when you squat, up when you jump, bobbing as you run.
    const k = 1 - Math.exp(-dt / 0.07)
    this.eye += ((view.low ? LOW_EYE : STAND_EYE) - this.eye) * k
    const phase = (d / STRIDE) * Math.PI
    const steps = Math.floor(d / STRIDE)
    if (view.air === 0 && steps !== this.steps) this.steps = steps
    const bob = view.air > 0 ? 0 : Math.abs(Math.sin(phase)) * 0.055
    const sway = view.air > 0 ? 0 : Math.cos(phase) * 0.025
    const shake = Math.max(0, 1 - view.hitAge / 0.45)
    const lateral = dt > 0 ? (view.x - this.lastX) / dt : 0
    this.lastX = view.x
    this.roll += (-lateral * 0.035 - this.roll) * (1 - Math.exp(-dt / 0.08))

    this.camera.position.set(
      view.x * LANE_W + sway + (Math.random() - 0.5) * 0.16 * shake,
      this.eye + view.air + bob + (Math.random() - 0.5) * 0.12 * shake,
      0,
    )
    this.camera.rotation.set(-0.09 - view.air * 0.03, 0, this.roll + sway * 0.15)
    this.renderer.render(this.scene, this.camera)
  }

  private addScenery(): void {
    const rand = (a: number, b: number) => a + Math.random() * (b - a)
    const add = (geo: THREE.BufferGeometry, mat: THREE.Material, items: Item[]) => {
      const mesh = new THREE.InstancedMesh(geo, mat, items.length)
      mesh.frustumCulled = false
      this.scene.add(mesh)
      this.scenery.push({ mesh, items })
    }
    const one = new THREE.Vector3(1, 1, 1)

    // Marker posts beside the track, one every ten metres.
    const posts: Item[] = []
    const caps: Item[] = []
    for (let at = 0; at < SPAN; at += 10) {
      for (const side of [-1, 1]) {
        const x = side * (TRACK_W / 2 + 0.75)
        posts.push({ at, x, y: 0.55, s: new THREE.Vector3(0.12, 1.1, 0.12), r: 0 })
        caps.push({ at, x, y: 1.16, s: new THREE.Vector3(0.18, 0.12, 0.18), r: 0 })
      }
    }
    add(this.box, this.mats.post, posts)
    add(this.box, this.mats.hurdle, caps)

    // Trees: a trunk and a cone of leaves.
    const trunks: Item[] = []
    const leaves: Item[] = []
    const leaves2: Item[] = []
    for (let i = 0; i < 70; i++) {
      const side = i % 2 ? 1 : -1
      const x = side * rand(7.5, 46)
      const at = rand(0, SPAN)
      const size = rand(0.8, 1.6)
      trunks.push({ at, x, y: 0.5 * size, s: new THREE.Vector3(0.22 * size, size, 0.22 * size), r: 0 })
      ;(i % 3 ? leaves : leaves2).push({ at, x, y: size * 2.1, s: new THREE.Vector3(size, size * 1.35, size), r: rand(0, 6) })
    }
    add(this.box, lambert(C.trunk), trunks)
    const cone = new THREE.ConeGeometry(1, 2.2, 6)
    add(cone, lambert(C.foliage), leaves)
    add(cone, lambert(C.foliage2), leaves2)

    // Low bushes near the track.
    const bushes: Item[] = []
    for (let i = 0; i < 46; i++) {
      const side = i % 2 ? 1 : -1
      const size = rand(0.35, 0.8)
      bushes.push({ at: rand(0, SPAN), x: side * rand(4.6, 12), y: size * 0.3, s: one.clone().multiplyScalar(size).setY(size * 0.7), r: rand(0, 6) })
    }
    add(new THREE.IcosahedronGeometry(1, 0), lambert(C.bush), bushes)
  }

  private placeScenery(d: number): void {
    for (const { mesh, items } of this.scenery) {
      items.forEach((item, i) => {
        const z = 12 - ((((item.at - d) % SPAN) + SPAN) % SPAN)
        this.dummy.position.set(item.x, item.y, z)
        this.dummy.scale.copy(item.s)
        this.dummy.rotation.set(0, item.r, 0)
        this.dummy.updateMatrix()
        mesh.setMatrixAt(i, this.dummy.matrix)
      })
      mesh.instanceMatrix.needsUpdate = true
    }
  }

  private placeRows(view: View): void {
    const live = new Set<number>()
    for (const row of view.rows) {
      live.add(row.id)
      let group = this.rowGroups.get(row.id)
      if (!group) {
        group = this.buildRow(row)
        this.rowGroups.set(row.id, group)
        this.scene.add(group)
      }
      group.position.z = -(row.at - view.d)
      // A row you ran into tips over.
      group.rotation.x = row.hit ? -Math.min(1.3, Math.max(0, view.d - row.at) * 0.9) : 0
    }
    for (const [id, group] of this.rowGroups) {
      if (live.has(id)) continue
      this.scene.remove(group)
      this.rowGroups.delete(id)
    }
  }

  private part(group: THREE.Group, mat: THREE.Material, w: number, h: number, depth: number, x: number, y: number): void {
    const mesh = new THREE.Mesh(mat === this.mats.shadow ? this.shadowGeo : this.box, mat)
    mesh.scale.set(w, mat === this.mats.shadow ? 1 : h, depth)
    mesh.position.set(x, y, 0)
    group.add(mesh)
  }

  private buildRow(row: Row): THREE.Group {
    const group = new THREE.Group()
    // Neighbouring lanes of the same kind join into one long bar.
    const spans: { kind: Kind; from: number; to: number }[] = []
    row.cells.forEach((kind, i) => {
      const last = spans.at(-1)
      if (!kind) return
      if (kind !== 'block' && last && last.kind === kind && last.to === i - 1) last.to = i
      else spans.push({ kind, from: i, to: i })
    })
    for (const { kind, from, to } of spans) {
      const cx = ((from + to) / 2 - 1) * LANE_W
      const width = (to - from + 1) * LANE_W
      const { hurdle, beam, block, post, shadow } = this.mats
      if (kind === 'hurdle') {
        for (const s of [-1, 1]) this.part(group, post, 0.1, 0.8, 0.1, cx + s * (width / 2 - 0.2), 0.4)
        this.part(group, hurdle, width - 0.3, 0.17, 0.1, cx, 0.72)
        this.part(group, post, width - 0.4, 0.05, 0.05, cx, 0.36)
        this.part(group, shadow, width - 0.2, 1, 0.5, cx, 0.012)
      } else if (kind === 'beam') {
        for (const s of [-1, 1]) this.part(group, post, 0.12, 1.66, 0.12, cx + s * (width / 2 - 0.14), 0.83)
        this.part(group, beam, width - 0.16, 0.38, 0.16, cx, 1.36)
        this.part(group, post, width - 0.16, 0.05, 0.17, cx, 1.15)
        this.part(group, shadow, width - 0.1, 1, 0.6, cx, 0.012)
      } else {
        const w = LANE_W * 0.8
        this.part(group, block, w, 2.3, 1.1, cx, 1.15)
        this.part(group, hurdle, w + 0.02, 0.08, 1.12, cx, 2.3)
        this.part(group, shadow, w + 0.5, 1, 1.7, cx, 0.012)
      }
    }
    return group
  }

  private placeOrbs(view: View): void {
    let n = 0
    for (const orb of view.orbs) {
      if (orb.taken || n >= MAX_ORBS) continue
      const z = -(orb.at - view.d)
      this.dummy.position.set(orb.lane * LANE_W, 0.95 + Math.sin(this.clock * 3 + orb.id) * 0.08, z)
      this.dummy.rotation.set(0, this.clock * 2.4 + orb.id, 0)
      this.dummy.scale.set(1, 1.3, 1)
      this.dummy.updateMatrix()
      this.orbMesh.setMatrixAt(n++, this.dummy.matrix)
    }
    this.orbMesh.count = n
    this.orbMesh.instanceMatrix.needsUpdate = true
  }
}
