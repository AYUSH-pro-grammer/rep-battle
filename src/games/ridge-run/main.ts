import './style.css'
import { reportCalories } from '../shared/calories'
import { BodyCamera, type BodyFrame } from '../shared/bodyCamera'
import { CameraError } from '../shared/camera'
import { MoveReader, type CalibrationHint, type Lane, type Moves } from './moves'
import { LIVES, Run, type RunEvent } from './run'
import { drawBody } from './selfview'
import { play } from './sounds'
import { setMuted, unlockSound } from '../shared/synth'
import { World } from './world'

type State = 'menu' | 'loading' | 'calibrating' | 'countdown' | 'playing' | 'paused' | 'lost' | 'over'
type Mode = 'camera' | 'keys'

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T

const video = $<HTMLVideoElement>('video')
const overlay = $<HTMLCanvasElement>('overlay')
const selfview = $('selfview')
const slot = $('slot')
const cue = $('cue')
const count = $('count')
const panels: Partial<Record<State, HTMLElement>> = {
  menu: $('menu'),
  loading: $('loading'),
  calibrating: $('calibrate'),
  paused: $('paused'),
  lost: $('paused'),
  over: $('summary'),
}

const world = new World($<HTMLCanvasElement>('world'))
const reader = new MoveReader()
const camera = new BodyCamera(video, onCameraFrame, onCameraError)

/** Seconds without seeing you before the run waits for you. */
const LOST_AFTER = 1.2
/** Seconds you must be seen again before it carries on. */
const BACK_AFTER = 0.8
const BEST_KEY = 'ridge-run-best'
const IDLE_SPEED = 3

let state: State = 'menu'
let mode: Mode = 'camera'
let run: Run | null = null
let idleD = 0
let countEnd = 0
let lastCount = 0
let last = performance.now()
let lastSteps = 0
let muted = false

// The latest from the camera.
let moves: Moves | null = null
let lastSeen = 0
let seenSince: number | null = null
let jumpWaiting = false

// The keys and swipes, when playing without the camera.
let keyLane: Lane = 0
let keyLow = false
let swipeLowUntil = 0

// ---- Saved best ----

function readBest(): number {
  try {
    return Number(localStorage.getItem(BEST_KEY)) || 0
  } catch {
    return 0
  }
}

function saveBest(score: number): void {
  try {
    localStorage.setItem(BEST_KEY, String(score))
  } catch {
    // Private browsing: the best just isn't kept.
  }
}

function showBest(): void {
  const best = readBest()
  $('best').textContent = best ? `Your best: ${best.toLocaleString()}. ` : ''
}

// ---- Screens ----

function setState(next: State): void {
  state = next
  document.body.dataset.state = next
  const shown = panels[next]
  for (const panel of new Set(Object.values(panels))) panel.hidden = panel !== shown
  const inRun = next === 'countdown' || next === 'playing' || next === 'paused' || next === 'lost'
  $('hud').hidden = !inRun
  count.hidden = next !== 'countdown'
  if (next !== 'playing') cue.hidden = true
  selfview.hidden = mode !== 'camera' || !(inRun || next === 'calibrating')
  // While standing still to start, your picture is big, inside the panel.
  if (next === 'calibrating') slot.append(selfview)
  else if (selfview.parentElement === slot) document.body.insertBefore(selfview, cue)
  $('recal').hidden = mode !== 'camera'
}

function announce(text: string): void {
  $('announce').textContent = text
}

function showError(message: string): void {
  const error = $('error')
  error.textContent = message
  error.hidden = false
}

async function startCamera(): Promise<void> {
  $('error').hidden = true
  setState('loading')
  try {
    if (!camera.running && !(await camera.start())) return
  } catch (err) {
    showError(err instanceof CameraError ? err.message : 'The camera could not start.')
    setState('menu')
    return
  }
  if (state !== 'loading') return
  calibrate()
}

function calibrate(): void {
  reader.reset()
  moves = null
  showCalibration(0, 'nobody')
  setState('calibrating')
}

const HINTS: Record<CalibrationHint, [string, string]> = {
  nobody: ['Step into the picture', 'Stand two or three steps back, facing the screen.'],
  hips: ['Step back a little', 'The camera needs to see you down to your hips, or lower.'],
  close: ['Step back a little', 'Leave room above your head so it still sees you when you jump.'],
  hold: ['Hold still', 'Stand in the middle of the picture. This spot is your middle lane.'],
  done: ['Ready', 'Step sideways to change lane, jump, and squat.'],
}

function showCalibration(progress: number, hint: CalibrationHint): void {
  const [title, text] = HINTS[hint]
  $('cal-title').textContent = title
  $('cal-hint').textContent = text
  $('cal-bar').style.width = `${Math.round(progress * 100)}%`
}

function startCountdown(): void {
  run ??= new Run(currentLane())
  jumpWaiting = false
  countEnd = performance.now() + 3000
  lastCount = 0
  setState('countdown')
  updateHud()
}

function pause(title = 'Paused', text = 'The run waits here until you are ready.'): void {
  if (state !== 'playing' && state !== 'countdown') return
  $('paused-title').textContent = title
  $('paused-text').textContent = text
  setState('paused')
}

function lose(): void {
  $('paused-title').textContent = 'Where did you go?'
  $('paused-text').textContent = 'Step back into the picture and the run carries on.'
  setState('lost')
  announce('Step back into the picture.')
}

function toMenu(): void {
  camera.stop()
  run = null
  moves = null
  showBest()
  setState('menu')
}

function finish(): void {
  if (!run) return
  const best = readBest()
  const score = run.score
  if (score > best) saveBest(score)
  const minutes = Math.floor(run.t / 60)
  const seconds = Math.floor(run.t % 60)
  $('summary-kicker').textContent = score > best ? 'New best run' : 'Run over'
  $('summary-title').textContent = score.toLocaleString()
  $('summary-text').textContent =
    score > best ? (best ? `Beat your old best of ${best.toLocaleString()}.` : 'Your first run is on the board.') : `Your best is ${best.toLocaleString()}.`
  const stats: [string, string | number][] = [
    ['Metres', Math.floor(run.d)],
    ['Orbs', run.orbs],
    ['Time', `${minutes}:${String(seconds).padStart(2, '0')}`],
    ['Jumps', run.jumps],
    ['Squats', run.squats],
    ['Lane changes', run.moves],
  ]
  $('stats').replaceChildren(
    ...stats.map(([label, value]) => {
      const div = document.createElement('div')
      const dt = document.createElement('dt')
      const dd = document.createElement('dd')
      dt.textContent = label
      dd.textContent = String(value)
      div.append(dt, dd)
      return div
    }),
  )
  // Only runs played with the camera count, for the time actually running.
  reportCalories('ridge-run', run.t, mode === 'camera')
  // Behind the scores the land keeps drifting by, without the obstacles.
  idleD = run.d
  setState('over')
  announce(`Run over. ${score} points.`)
}

// ---- Camera ----

function currentLane(): Lane {
  return mode === 'camera' ? (moves?.lane ?? 0) : keyLane
}

function onCameraFrame(frame: BodyFrame): void {
  drawBody(overlay, frame.landmarks, moves?.low ?? false)
  if (state === 'calibrating') {
    const { progress, hint } = reader.calibrate(frame.landmarks, frame.aspect, frame.t)
    showCalibration(progress, hint)
    if (hint === 'done') {
      play('ready')
      lastSeen = frame.t
      startCountdown()
    }
    return
  }
  if (!reader.calibrated) return
  moves = reader.read(frame.landmarks, frame.aspect, frame.t)
  if (moves.jumped && state === 'playing') jumpWaiting = true
  if (moves.seen) {
    lastSeen = frame.t
    seenSince ??= frame.t
  } else {
    seenSince = null
  }
  showPose(moves, frame.t)
  if (state === 'playing' && frame.t - lastSeen > LOST_AFTER) lose()
  if (state === 'lost' && seenSince !== null && frame.t - seenSince > BACK_AFTER) startCountdown()
}

let jumpShownUntil = 0

function showPose(m: Moves, t: number): void {
  $('lanes').querySelectorAll('li').forEach((li, i) => li.classList.toggle('on', m.seen && i - 1 === m.lane))
  if (m.jumped) jumpShownUntil = t + 0.5
  const pose = $('pose')
  const [text, kind] = !m.seen ? ['Not seen', 'lost'] : t < jumpShownUntil ? ['Jump', 'jump'] : m.low ? ['Squat', 'low'] : ['Standing', '']
  if (pose.textContent !== text) {
    pose.textContent = text
    pose.className = kind
  }
}

function onCameraError(error: CameraError): void {
  if (state === 'playing' || state === 'countdown') pause('The camera stopped', `${error.message} Resume to start it again.`)
  else if (state === 'calibrating' || state === 'lost') {
    showError(error.message)
    toMenu()
  }
}

// ---- The run ----

function input() {
  const jump = jumpWaiting
  jumpWaiting = false
  if (mode === 'camera') return { lane: moves?.lane ?? run!.lane, jump, low: moves?.low ?? false }
  return { lane: keyLane, jump, low: keyLow || performance.now() < swipeLowUntil }
}

let flashTimer = 0

function onEvent(event: RunEvent): void {
  play(event)
  if (event === 'hit') {
    const flash = $('flash')
    flash.classList.remove('on')
    void flash.offsetWidth
    flash.classList.add('on')
    clearTimeout(flashTimer)
    flashTimer = window.setTimeout(() => flash.classList.remove('on'), 700)
    announce(run && run.lives > 0 ? `Hit. ${run.lives} ${run.lives === 1 ? 'life' : 'lives'} left.` : 'Hit.')
  }
  if (event === 'over') finish()
}

let shown = { score: -1, d: -1, orbs: -1, lives: -1 }

function updateHud(): void {
  if (!run) return
  const d = Math.floor(run.d)
  if (run.score !== shown.score) $('score').textContent = run.score.toLocaleString()
  if (d !== shown.d) $('dist').textContent = `${d} m`
  if (run.orbs !== shown.orbs) $('orbs').textContent = `${run.orbs} ${run.orbs === 1 ? 'orb' : 'orbs'}`
  if (run.lives !== shown.lives) {
    $('lives').replaceChildren(
      ...Array.from({ length: LIVES }, (_, i) => {
        const li = document.createElement('li')
        if (i >= run!.lives) li.className = 'gone'
        return li
      }),
    )
    $('lives').setAttribute('aria-label', `${run.lives} of ${LIVES} lives`)
  }
  shown = { score: run.score, d, orbs: run.orbs, lives: run.lives }
}

const CUES = {
  jump: ['↑', 'Jump'],
  squat: ['↓', 'Squat'],
  left: ['←', 'Step left'],
  right: ['→', 'Step right'],
} as const

function updateCue(): void {
  const next = run?.cue()
  if (!next) {
    cue.hidden = true
    return
  }
  const [mark, text] = CUES[next.move]
  if (cue.className !== next.move) {
    cue.className = next.move
    $('cue-mark').textContent = mark
    $('cue-text').textContent = mode === 'keys' ? text.replace('Step ', '') : text
  }
  cue.style.setProperty('--grow', String(0.92 + next.soon * 0.12))
  cue.hidden = false
}

function tickCountdown(now: number): void {
  const left = Math.ceil((countEnd - now) / 1000)
  if (left <= 0) {
    // A new run starts in whichever lane you are standing in.
    if (run && run.t === 0) {
      run.lane = currentLane()
      run.x = run.lane
    }
    play('go')
    setState('playing')
    return
  }
  if (left !== lastCount) {
    lastCount = left
    count.textContent = String(left)
    count.classList.remove('tick')
    void count.offsetWidth
    count.classList.add('tick')
    play('count')
  }
}

function frame(now: number): void {
  requestAnimationFrame(frame)
  const dt = Math.min((now - last) / 1000, 0.05)
  last = now
  if (state === 'countdown') tickCountdown(now)
  if (state === 'playing' && run) {
    for (const event of run.step(dt, input())) onEvent(event)
    updateHud()
    if (state === 'playing') updateCue()
    if (world.steps !== lastSteps) {
      lastSteps = world.steps
      play('step')
    }
  }
  if (run && state !== 'menu' && state !== 'loading' && state !== 'calibrating' && state !== 'over') {
    const moving = state === 'playing'
    world.render(
      { d: run.d, x: run.x, air: run.air, low: run.low, hitAge: run.t - run.hitAt, rows: run.rows, orbs: run.orbList },
      moving ? dt : 0,
    )
  } else {
    idleD += IDLE_SPEED * dt
    world.render({ d: idleD, x: 0, air: 0, low: false, hitAge: 99, rows: [], orbs: [] }, dt)
  }
}

// ---- Buttons ----

$('play-camera').addEventListener('click', () => {
  unlockSound()
  mode = 'camera'
  run = null
  void startCamera()
})

$('play-keys').addEventListener('click', () => {
  unlockSound()
  mode = 'keys'
  keyLane = 0
  keyLow = false
  run = null
  $('error').hidden = true
  startCountdown()
})

$('cancel').addEventListener('click', toMenu)
$('cal-back').addEventListener('click', toMenu)
$('quit').addEventListener('click', toMenu)
$('to-menu').addEventListener('click', toMenu)
$('pause').addEventListener('click', () => pause())

$('resume').addEventListener('click', () => {
  unlockSound()
  if (mode === 'camera' && !camera.running) {
    void startCamera()
    return
  }
  startCountdown()
})

$('recal').addEventListener('click', () => {
  if (!camera.running) void startCamera()
  else calibrate()
})

$('again').addEventListener('click', () => {
  unlockSound()
  run = null
  keyLane = 0
  if (mode === 'camera' && !camera.running) void startCamera()
  else startCountdown()
})

$('mute').addEventListener('click', () => {
  muted = !muted
  setMuted(muted)
  $('mute').setAttribute('aria-pressed', String(muted))
  $('mute').textContent = muted ? 'Unmute' : 'Mute'
})

// ---- Keys and swipes ----

addEventListener('keydown', (e) => {
  if (e.key === 'Escape' || e.key === 'p' || e.key === 'P') {
    if (state === 'playing' || state === 'countdown') pause()
    else if (state === 'paused') $('resume').click()
    return
  }
  if (mode !== 'keys' || (state !== 'playing' && state !== 'countdown')) return
  const key = e.key.length === 1 ? e.key.toLowerCase() : e.key
  if (key === 'ArrowLeft' || key === 'a') keyLane = Math.max(-1, keyLane - 1) as Lane
  else if (key === 'ArrowRight' || key === 'd') keyLane = Math.min(1, keyLane + 1) as Lane
  else if ((key === 'ArrowUp' || key === 'w' || key === ' ') && state === 'playing') jumpWaiting = true
  else if (key === 'ArrowDown' || key === 's') keyLow = true
  else return
  e.preventDefault()
})

addEventListener('keyup', (e) => {
  const key = e.key.length === 1 ? e.key.toLowerCase() : e.key
  if (key === 'ArrowDown' || key === 's') keyLow = false
})

let swipe: { x: number; y: number } | null = null
const canvas = $('world')
canvas.addEventListener('pointerdown', (e) => {
  swipe = { x: e.clientX, y: e.clientY }
})
canvas.addEventListener('pointerup', (e) => {
  if (!swipe || mode !== 'keys' || state !== 'playing') return
  const dx = e.clientX - swipe.x
  const dy = e.clientY - swipe.y
  swipe = null
  if (Math.max(Math.abs(dx), Math.abs(dy)) < 30) return
  if (Math.abs(dx) > Math.abs(dy)) keyLane = Math.max(-1, Math.min(1, keyLane + Math.sign(dx))) as Lane
  else if (dy < 0) jumpWaiting = true
  else swipeLowUntil = performance.now() + 150
})

document.addEventListener('visibilitychange', () => {
  if (document.hidden) pause()
})
addEventListener('resize', () => world.resize())

showBest()
setState('menu')
requestAnimationFrame(frame)
