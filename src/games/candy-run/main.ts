import { reportCalories } from '../shared/calories'
import { drawSkeleton } from '../../camera/drawSkeleton'
import { CameraError } from '../../camera/errors'
import { CameraSession, type CameraFrame } from '../../camera/session'
import { setMuted, unlockSound } from '../shared/synth'
import { drawShape } from './art'
import { matchLimbs, MotionMeter, readBody, StepCounter, type Body } from './body'
import { MODES, type ModeId } from './modes'
import { flip, LIMBS, POSES, type LimbId, type Pose } from './poses'
import { Renderer } from './renderer'
import { Run, summarize, type PlayerInput, type RunEvent, type Wall } from './run'
import { music, play } from './sounds'

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T

const video = $<HTMLVideoElement>('video')
const overlay = $<HTMLCanvasElement>('overlay')
const panels = ['menu', 'loading', 'paused', 'summary'].map((id) => $(id))

const renderer = new Renderer($<HTMLCanvasElement>('lane'))
const counter = new StepCounter()
const meter = new MotionMeter()
const camera = new CameraSession(video, {
  onFrame: onCameraFrame,
  onError: (error) => pause(`${error.message} Resume to try again.`),
})

const PAUSED_TEXT = 'You start again from the same spot.'
const NO_LIMBS: ReadonlySet<LimbId> = new Set()
/** Seconds a body position stays valid. */
const FRESH = 0.4

let run: Run | null = null
let modeId: ModeId = 'easy'
let input: 'camera' | 'keys' = 'camera'
let running = false
let muted = false
let last = performance.now()
let wakeLock: WakeLockSentinel | null = null

// What the player did since the last frame of the game.
let body: Body | null = null
let steps = 0
let motion = 0
let good = NO_LIMBS

// ---- Saved scores ----

const bestKey = (id: ModeId) => `candy-run-best-${id}`

function readBest(id: ModeId): number {
  try {
    return Number(localStorage.getItem(bestKey(id))) || 0
  } catch {
    return 0
  }
}

function saveBest(id: ModeId, score: number): void {
  try {
    localStorage.setItem(bestKey(id), String(score))
  } catch {
    // Private windows may refuse storage. The game works without it.
  }
}

// ---- Camera ----

function onCameraFrame({ t, landmarks, width, height }: CameraFrame): void {
  const seen = readBody(landmarks, width / height, t / 1000)
  if (seen) {
    body = seen
    steps += counter.update(seen)
    motion = meter.update(seen)
    const wall = run?.phase === 'wall' ? run.wall : null
    good = wall ? matchLimbs(seen, wall.pose, run!.mode.tolerance) : NO_LIMBS
  } else {
    counter.reset()
    good = NO_LIMBS
  }
  const color = !seen ? '#ffe14d' : run?.light === 'red' ? '#ff4d62' : '#5fe878'
  drawSkeleton(overlay, landmarks, width, height, color)
}

function setupHint(now: number): string {
  if (input === 'keys') return ''
  if (!body || now - body.t > FRESH) return 'Step back until the camera sees your knees'
  return body.headroom ? '' : 'Leave room above your head for your arms'
}

// ---- Keys ----

let foot = 0
let choices: Pose[] = []
let choice = -1

function press(side: -1 | 1): void {
  if (!running || !run || input !== 'keys') return
  // Any press on red is a movement. Running takes left and right in turn.
  if (run.watching) motion = Infinity
  else if (side !== foot) steps += 1
  foot = side
}

function choose(index: number): void {
  if (!running || run?.phase !== 'wall' || !choices[index]) return
  choice = index
  good = choices[index] === run.wall!.pose ? new Set(LIMBS.map((limb) => limb.id)) : NO_LIMBS
  for (const [i, button] of [...$('choices').children].entries()) {
    button.setAttribute('aria-pressed', String(i === choice))
  }
}

/** With keys, the player picks the shape out of three instead of copying it. */
function offerChoices(wall: Wall): void {
  const others = MODES[modeId].poses.filter((id) => id !== wall.id).sort(() => Math.random() - 0.5)
  choices = [wall.pose, ...others.slice(0, 2).map((id): Pose => (Math.random() < 0.5 ? POSES[id] : flip(POSES[id])))]
  choices.sort(() => Math.random() - 0.5)
  choice = -1
  good = NO_LIMBS
  $('choices').replaceChildren(
    ...choices.map((pose, i) => {
      const button = document.createElement('button')
      button.type = 'button'
      button.setAttribute('aria-pressed', 'false')
      button.setAttribute('aria-label', `${i + 1}: ${pose.name}`)
      const picture = document.createElement('canvas')
      picture.width = picture.height = 208
      drawShape(picture.getContext('2d')!, pose, 104, 190, 150, { fill: '#1d1440', outline: 'transparent' })
      button.append(picture, String(i + 1))
      button.addEventListener('click', () => choose(i))
      return button
    }),
  )
}

// ---- Screens ----

function show(id: 'menu' | 'loading' | 'paused' | 'summary' | null): void {
  for (const panel of panels) panel.hidden = panel.id !== id
  $('hud').hidden = !run || (id !== null && id !== 'paused')
  $('selfview').hidden = input !== 'camera' || id === 'menu' || id === 'summary'
  $('keys').hidden = input !== 'keys' || id !== null
  if (id) $(id).querySelector<HTMLElement>('.primary, button')?.focus({ preventScroll: true })
}

function showError(message: string): void {
  $('error').textContent = message
  $('error').hidden = !message
}

const errorText = (err: unknown) => (err instanceof CameraError ? err.message : 'The camera could not start.')

function buildModes(): void {
  const list = $('modes')
  for (const label of list.querySelectorAll('label')) label.remove()
  for (const [id, mode] of Object.entries(MODES) as [ModeId, (typeof MODES)[ModeId]][]) {
    const label = document.createElement('label')
    label.className = 'mode'
    const radio = document.createElement('input')
    radio.type = 'radio'
    radio.name = 'mode'
    radio.value = id
    radio.checked = id === modeId
    radio.addEventListener('change', () => (modeId = id))
    const name = document.createElement('b')
    name.textContent = mode.name
    const best = document.createElement('span')
    best.className = 'best'
    best.textContent = readBest(id) ? `Best ${readBest(id)}` : ''
    const blurb = document.createElement('span')
    blurb.className = 'blurb'
    blurb.textContent = mode.blurb
    label.append(radio, name, best, blurb)
    list.append(label)
  }
}

function setText(id: string, value: string): void {
  const element = $(id)
  if (element.textContent !== value) element.textContent = value
}

const minutes = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`

function updateHud(): void {
  if (!run) return
  setText('clock', minutes(Math.ceil(run.clock)))
  setText('score', String(run.score))
  setText('to-go', `${Math.ceil(run.mode.length - run.distance)} m to go`)
  const list = $('lives')
  while (list.children.length < run.mode.lives) list.append(document.createElement('li'))
  while (list.children.length > run.mode.lives) list.lastChild!.remove()
  for (const [i, life] of [...list.children].entries()) life.className = i < run.lives ? '' : 'lost'
  list.setAttribute('aria-label', `${run.lives} of ${run.mode.lives} lives left`)
  const choosing = run.phase === 'wall'
  $('choices').hidden = !choosing
  $('feet').hidden = choosing
}

// ---- Run flow ----

async function keepAwake(): Promise<void> {
  try {
    wakeLock ??= (await navigator.wakeLock?.request('screen')) ?? null
    wakeLock?.addEventListener('release', () => (wakeLock = null))
  } catch {
    // Not supported or refused, for example on low battery.
  }
}

function forgetPlayer(): void {
  counter.reset()
  meter.reset()
  body = null
  steps = motion = foot = 0
  good = NO_LIMBS
}

async function start(kind: 'camera' | 'keys'): Promise<void> {
  unlockSound()
  showError('')
  input = kind
  run = null
  if (kind === 'camera') {
    show('loading')
    try {
      if (!(await camera.start())) return
    } catch (err) {
      show('menu')
      showError(errorText(err))
      return
    }
  }
  begin()
}

function begin(): void {
  forgetPlayer()
  run = new Run(modeId)
  running = true
  updateHud()
  show(null)
  void keepAwake()
}

function pause(message = PAUSED_TEXT): void {
  if (!run || !running) return
  running = false
  run.hold()
  music(false)
  $('paused-text').textContent = message
  show('paused')
}

async function resume(): Promise<void> {
  unlockSound()
  if (input === 'camera' && !video.srcObject) {
    show('loading')
    try {
      if (!(await camera.start())) return
    } catch (err) {
      show('paused')
      $('paused-text').textContent = errorText(err)
      return
    }
  }
  forgetPlayer()
  running = true
  show(null)
  void keepAwake()
}

function toMenu(): void {
  running = false
  run = null
  camera.stop()
  void wakeLock?.release()
  buildModes()
  show('menu')
}

function finish(): void {
  if (!run) return
  running = false
  const result = summarize(run)
  const before = readBest(modeId)
  if (run.score > before) saveBest(modeId, run.score)
  $('summary-mode').textContent = `${MODES[modeId].name} mode`
  $('title').textContent = result.title
  $('comment').textContent = run.score > before && before > 0 ? `${result.comment} New best score.` : result.comment
  $('stats').replaceChildren(
    ...(
      [
        ['Score', String(run.score)],
        ['Distance', `${Math.floor(run.distance)} m`],
        ['Time', minutes(run.mode.time - run.clock)],
        ['Steps', String(run.steps)],
        ['Red lights passed', `${run.freezes} / ${run.freezes + run.caught}`],
        ['Walls copied', `${result.copied} / ${run.mode.walls}`],
      ] as const
    ).map(([name, value]) => {
      const row = document.createElement('div')
      const dt = document.createElement('dt')
      const dd = document.createElement('dd')
      dt.textContent = name
      dd.textContent = value
      row.append(dt, dd)
      return row
    }),
  )
  reportCalories('candy-run', run.mode.time - run.clock, input === 'camera')
  show('summary')
}

const SPOKEN: Partial<Record<RunEvent, string>> = {
  go: 'Run', clear: 'Run', watch: 'Stop', caught: 'It saw you', perfect: 'Perfect fit', good: 'You fit', splat: 'Splat',
}

function handle(event: RunEvent): void {
  play(event)
  if (!run) return
  if (SPOKEN[event]) $('announce').textContent = SPOKEN[event]
  if (event === 'watch') {
    // Only what happens from now on counts as moving.
    meter.reset()
    motion = steps = 0
  }
  if (event === 'wall') {
    $('announce').textContent = `Copy the shape: ${run.wall!.pose.name}`
    good = NO_LIMBS
    if (input === 'keys') offerChoices(run.wall!)
  }
  if (event === 'done') finish()
}

function readInput(now: number): PlayerInput {
  const inPicture = input === 'keys' || (body !== null && now - body.t < FRESH)
  const result = {
    // Headroom only matters for getting set. Nobody is thrown out for stepping closer.
    present: inPicture && (run?.phase !== 'setup' || !setupHint(now)),
    steps,
    motion,
    matched: good.size === LIMBS.length,
  }
  steps = 0
  return result
}

function frame(): void {
  requestAnimationFrame(frame)
  const time = performance.now()
  // A long gap means the page was frozen. Never let the game skip ahead through it.
  const dt = Math.min(0.05, (time - last) / 1000)
  last = time
  const now = time / 1000
  if (run && running) {
    for (const event of run.update(dt, readInput(now))) handle(event)
    updateHud()
    music(running && run.phase === 'run' && run.light === 'green')
  }
  renderer.draw({ run, modeId, good, picking: input === 'keys', hint: setupHint(now), now })
}

$('play-camera').addEventListener('click', () => void start('camera'))
$('play-keys').addEventListener('click', () => void start('keys'))
$('cancel').addEventListener('click', toMenu)
$('pause').addEventListener('click', () => pause())
$('resume').addEventListener('click', () => void resume())
$('quit').addEventListener('click', toMenu)
$('again').addEventListener('click', begin)
$('change').addEventListener('click', toMenu)
$('left').addEventListener('pointerdown', () => press(-1))
$('right').addEventListener('pointerdown', () => press(1))
$('mute').addEventListener('click', () => {
  muted = !muted
  setMuted(muted)
  $('mute').setAttribute('aria-pressed', String(muted))
  $('mute').textContent = muted ? 'Unmute' : 'Mute'
})
window.addEventListener('keydown', (event) => {
  if (event.repeat) return
  if (event.key === 'Escape') {
    if (running) pause()
    else if (!$('paused').hidden) void resume()
  } else if (event.key === 'ArrowLeft' || event.key.toLowerCase() === 'a') press(-1)
  else if (event.key === 'ArrowRight' || event.key.toLowerCase() === 'd') press(1)
  else if (event.key >= '1' && event.key <= '3') choose(Number(event.key) - 1)
})
document.addEventListener('visibilitychange', () => {
  if (document.hidden) pause()
})
window.addEventListener('resize', () => renderer.resize())

buildModes()
show('menu')
frame()
