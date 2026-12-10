import { CameraError, HandCamera, type HandFrame } from '../shared/handCamera'
import { HandTracker, type Point, type TrackedHand } from '../shared/handTracker'
import { HandJoiner, type JoinedHands } from '../shared/joinedHands'
import { setMuted, unlockSound } from '../shared/synth'
import { BALLS } from './balls'
import { Match, summarize, type MatchEvent } from './match'
import { MODES, TOTAL_SERVES, type ModeId } from './modes'
import { Renderer } from './renderer'
import { play } from './sounds'

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T

const court = $<HTMLCanvasElement>('court')
const overlay = $<HTMLCanvasElement>('overlay')
const video = $<HTMLVideoElement>('video')
const panels = ['menu', 'loading', 'paused', 'summary'].map((id) => $(id))

const renderer = new Renderer(court)
const tracker = new HandTracker()
const joiner = new HandJoiner()
const camera = new HandCamera(video, onCameraFrame, (error) => pause(`${error.message} Resume to try again.`))

let match: Match | null = null
let modeId: ModeId = 'easy'
let input: 'camera' | 'mouse' = 'camera'
let running = false
let muted = false
let pointer: { x: number; y: number } | null = null
let last = performance.now()
let wakeLock: WakeLockSentinel | null = null

// ---- Saved scores ----

const bestKey = (id: ModeId) => `volleyball-best-${id}`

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

// ---- Hands ----

/** The middle part of the camera picture covers the whole court, so nobody has to
 *  reach the very edge of the frame, where tracking is worst. */
function toCourt<T extends Point>(hand: T): T {
  const { halfW, halfH } = renderer.arena
  const limit = (v: number, max: number) => Math.max(-max, Math.min(max, v))
  return {
    ...hand,
    x: limit(((hand.x - 0.5) / 0.36) * halfW, halfW),
    y: limit(((0.48 - hand.y) / 0.36) * halfH, halfH),
  }
}

/** Each hand, for drawing, and both joined into the one point that plays. */
function currentHands(now: number): { hands: TrackedHand[]; joined: JoinedHands | null } {
  if (input === 'mouse') {
    if (!pointer) return { hands: [], joined: null }
    return { hands: [{ id: 0, ...pointer, lostFor: 0 }], joined: { ...pointer, lostFor: 0, apart: false } }
  }
  const hands = tracker.hands(now)
  const aspect = video.videoWidth / video.videoHeight || 4 / 3
  const joined = joiner.update(hands, aspect, now)
  return { hands: hands.map(toCourt), joined: joined && toCourt(joined) }
}

function onCameraFrame({ t, hands }: HandFrame): void {
  tracker.update(hands, t)
  // Mark the hands on the small camera picture too.
  overlay.width = overlay.clientWidth * 2
  overlay.height = overlay.clientHeight * 2
  const ctx = overlay.getContext('2d')!
  ctx.lineWidth = 6
  ctx.strokeStyle = '#ffd129'
  for (const hand of hands) {
    ctx.beginPath()
    ctx.arc(hand.x * overlay.width, hand.y * overlay.height, overlay.width * 0.07, 0, Math.PI * 2)
    ctx.stroke()
  }
}

function movePointer(event: PointerEvent): void {
  const { halfW, halfH } = renderer.arena
  pointer = {
    x: (event.clientX / window.innerWidth) * 2 * halfW - halfW,
    y: halfH - (event.clientY / window.innerHeight) * 2 * halfH,
  }
}
window.addEventListener('pointermove', movePointer)
window.addEventListener('pointerdown', movePointer)

// ---- Screens ----

function show(id: 'menu' | 'loading' | 'paused' | 'summary' | null): void {
  for (const panel of panels) panel.hidden = panel.id !== id
  $('hud').hidden = !match || id === 'menu' || id === 'summary' || id === 'loading'
  $('selfview').hidden = input !== 'camera' || id === 'menu' || id === 'summary'
  document.body.classList.toggle('mouse', input === 'mouse' && id === null)
  if (id) $(id).querySelector<HTMLElement>('.primary, button')?.focus({ preventScroll: true })
}

function showError(message: string): void {
  $('error').textContent = message
  $('error').hidden = !message
}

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

function updateHud(): void {
  if (!match) return
  $('serve-count').textContent =
    match.phase === 'warmup' ? 'Warm-up' : `${Math.min(match.index + 1, TOTAL_SERVES)} / ${TOTAL_SERVES}`
  $('score').textContent = String(match.score)
  $('streak').textContent = match.streak > 1 ? `${match.streak} in a row` : ''
  const pips = $('pips')
  while (pips.children.length < TOTAL_SERVES) pips.append(document.createElement('li'))
  for (const [i, pip] of [...pips.children].entries()) {
    pip.className = match.results[i]?.verdict ?? (i === match.index && match.phase !== 'warmup' ? 'now' : '')
  }
}

// ---- Match flow ----

async function keepAwake(): Promise<void> {
  try {
    wakeLock ??= (await navigator.wakeLock?.request('screen')) ?? null
    wakeLock?.addEventListener('release', () => (wakeLock = null))
  } catch {
    // Not supported or refused, for example on low battery.
  }
}

async function start(kind: 'camera' | 'mouse'): Promise<void> {
  unlockSound()
  showError('')
  input = kind
  match = null
  tracker.reset()
  joiner.reset()
  if (kind === 'camera') {
    show('loading')
    try {
      if (!(await camera.start())) return
    } catch (err) {
      show('menu')
      showError(err instanceof CameraError ? err.message : 'The camera could not start.')
      return
    }
  }
  begin()
}

function begin(): void {
  match = new Match(modeId, renderer.arena)
  running = true
  show(null)
  updateHud()
  void keepAwake()
}

function pause(message = 'The current ball will be served again.'): void {
  if (!match || !running) return
  running = false
  match.replay()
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
      $('paused-text').textContent = err instanceof CameraError ? err.message : 'The camera could not start.'
      return
    }
  }
  running = true
  show(null)
  void keepAwake()
}

function toMenu(): void {
  running = false
  match = null
  camera.stop()
  void wakeLock?.release()
  buildModes()
  show('menu')
}

function finish(): void {
  if (!match) return
  running = false
  const result = summarize(match.results)
  const before = readBest(modeId)
  if (match.score > before) saveBest(modeId, match.score)
  const ms = (seconds: number | null) => (seconds === null ? 'None' : `${Math.round(seconds * 1000)} ms`)
  $('summary-mode').textContent = `${MODES[modeId].name} mode`
  $('rank').textContent = result.rank
  $('comment').textContent =
    match.score > before && before > 0 ? `${result.comment} New best score.` : result.comment
  $('stats').replaceChildren(
    ...(
      [
        ['Score', String(match.score)],
        ['Received', `${result.received} / ${TOTAL_SERVES}`],
        ['Perfect', String(result.perfect)],
        ['Average reaction', ms(result.averageReaction)],
        ['Best reaction', ms(result.bestReaction)],
        ['Longest streak', String(match.bestStreak)],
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
  show('summary')
}

function handle(event: MatchEvent): void {
  play(event)
  if (!match) return
  if (event === 'perfect' || event === 'good' || event === 'miss') {
    $('announce').textContent = `${event}, ${BALLS[match.serve.type].name}`
  }
  if (event === 'apart') $('announce').textContent = 'Paused. Bring your hands together to continue.'
  if (event === 'done') finish()
}

function frame(): void {
  requestAnimationFrame(frame)
  const now = performance.now()
  // A long gap means the page was frozen. Never let a ball skip ahead through it.
  const dt = Math.min(0.05, (now - last) / 1000)
  last = now
  const { hands, joined } = currentHands(now / 1000)
  if (match && running) {
    const events = match.update(dt, joined)
    for (const event of events) handle(event)
    if (events.length || match.time < dt * 2) updateHud()
  }
  renderer.draw(match, hands, now / 1000)
}

$('play-camera').addEventListener('click', () => void start('camera'))
$('play-mouse').addEventListener('click', () => void start('mouse'))
$('cancel').addEventListener('click', toMenu)
$('pause').addEventListener('click', () => pause())
$('resume').addEventListener('click', () => void resume())
$('quit').addEventListener('click', toMenu)
$('again').addEventListener('click', begin)
$('change').addEventListener('click', toMenu)
$('mute').addEventListener('click', () => {
  muted = !muted
  setMuted(muted)
  $('mute').setAttribute('aria-pressed', String(muted))
  $('mute').textContent = muted ? 'Unmute' : 'Mute'
})
window.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape') return
  if (running) pause()
  else if (!$('paused').hidden) void resume()
})
document.addEventListener('visibilitychange', () => {
  if (document.hidden) pause()
})
window.addEventListener('resize', () => {
  renderer.resize()
  match?.resize(renderer.arena)
})

buildModes()
show('menu')
frame()
