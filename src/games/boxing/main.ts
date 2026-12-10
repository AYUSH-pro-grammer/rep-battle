import { BodyCamera, type BodyFrame } from '../shared/bodyCamera'
import { reportCalories } from '../shared/calories'
import { CameraError } from '../shared/camera'
import { say, setMuted, stopSpeaking, unlockSound } from './synth'
import { LEVELS } from './levels'
import { MOVE_IDS, MOVES, type MoveId } from './moves'
import { gloves, MoveDetector, readBody, type Body, type Joint } from './punches'
import { COLORS, Renderer } from './renderer'
import { Round, summarize, TRIES, type RoundEvent } from './round'
import { Music, playEvent, tick } from './sounds'

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T

const overlay = $<HTMLCanvasElement>('overlay')
const video = $<HTMLVideoElement>('video')
const panels = ['menu', 'loading', 'paused', 'summary'].map((id) => $(id))

const renderer = new Renderer($<HTMLCanvasElement>('ring'))
const detector = new MoveDetector()
const music = new Music()
const camera = new BodyCamera(video, onBody, (error) => pause(`${error.message} Resume to try again.`))
const debug = new URLSearchParams(location.search).has('debug')

/** Roughly how old a camera picture is by the time its body points are known. */
const CAMERA_DELAY = 0.08
/** After this long without seeing anybody, the game says so. */
const LOST_AFTER = 0.6
const RESUME_COUNT = 3

let round: Round | null = null
let levelIndex = 0
let input: 'camera' | 'keys' = 'camera'
let running = false
let muted = false
let musicOn = false
let body: Body | null = null
let seenAt = -Infinity
/** Moves not yet given to the round, with the time they happened. */
let pending: { move: MoveId; t: number }[] = []
let last = performance.now() / 1000
let wakeLock: WakeLockSentinel | null = null

// ---- Saved progress ----

function read(key: string): number {
  try {
    return Number(localStorage.getItem(`boxing-${key}`)) || 0
  } catch {
    return 0
  }
}

function write(key: string, value: number): void {
  try {
    localStorage.setItem(`boxing-${key}`, String(value))
  } catch {
    // Private windows may refuse storage. The game works without it.
  }
}

/** The highest level that can be played. Clearing a level opens the next. */
const unlocked = () => Math.min(LEVELS.length - 1, read('unlocked'))
const starText = (stars: number) => '★'.repeat(stars) + '☆'.repeat(3 - stars)

// ---- Camera ----

function onBody({ t, aspect, landmarks }: BodyFrame): void {
  body = readBody(landmarks, aspect, t)
  if (body) seenAt = t
  for (const action of detector.update(body)) pending.push({ move: action.move, t: action.t - CAMERA_DELAY })
  if (debug) $('debug').textContent = detector.debug
  drawSkeleton(aspect)
}

/** Arms on the small camera picture, so the player can see what is tracked. */
function drawSkeleton(aspect: number): void {
  overlay.width = overlay.clientWidth * 2
  overlay.height = overlay.clientHeight * 2
  const ctx = overlay.getContext('2d')!
  if (!body) return
  const { joints } = body
  const at = (name: Joint) => {
    const p = joints[name]
    return p && { x: (p.x / aspect) * overlay.width, y: (1 - p.y) * overlay.height }
  }
  ctx.lineCap = ctx.lineJoin = 'round'
  ctx.lineWidth = 8
  for (const [side, color] of [['L', COLORS.left], ['R', COLORS.right]] as const) {
    const points = [at(`shoulder${side}`), at(`elbow${side}`), at(`wrist${side}`)]
    ctx.strokeStyle = color
    ctx.beginPath()
    let drawing = false
    for (const p of points) {
      if (!p) {
        drawing = false
        continue
      }
      if (drawing) ctx.lineTo(p.x, p.y)
      else ctx.moveTo(p.x, p.y)
      drawing = true
    }
    ctx.stroke()
    const wrist = points[2]
    if (wrist) {
      ctx.fillStyle = color
      ctx.beginPath()
      ctx.arc(wrist.x, wrist.y, 14, 0, Math.PI * 2)
      ctx.fill()
    }
  }
  const sL = at('shoulderL')
  const sR = at('shoulderR')
  if (sL && sR) {
    ctx.strokeStyle = '#ffffff'
    ctx.beginPath()
    ctx.moveTo(sL.x, sL.y)
    ctx.lineTo(sR.x, sR.y)
    ctx.stroke()
  }
}

const seen = (now: number) => input === 'keys' || now - seenAt < LOST_AFTER

// ---- Keyboard ----

/** So Space ducks instead of pressing the last button clicked. */
const blur = () => (document.activeElement as HTMLElement | null)?.blur()

window.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    if (running) pause()
    else if (!$('paused').hidden) void resume()
    return
  }
  if (!running || input !== 'keys' || event.repeat || event.metaKey || event.ctrlKey || event.altKey) return
  const move = MOVE_IDS.find((id) => MOVES[id].key === event.key.toLowerCase())
  if (!move) return
  event.preventDefault()
  // Key events carry the moment the key went down, on the same clock as the frames.
  pending.push({ move, t: event.timeStamp / 1000 })
})
window.addEventListener('keyup', (event) => {
  if (running && input === 'keys' && MOVE_IDS.some((id) => MOVES[id].key === event.key.toLowerCase())) event.preventDefault()
})

// ---- Screens ----

type Screen = 'menu' | 'loading' | 'paused' | 'summary' | null

function show(id: Screen): void {
  for (const panel of panels) panel.hidden = panel.id !== id
  $('hud').hidden = !round || id === 'menu' || id === 'summary' || id === 'loading'
  $('selfview').hidden = input !== 'camera' || id === 'menu' || id === 'summary'
  $('debug').hidden = !debug
  if (id !== null) $('coach').hidden = true
  if (id) $(id).querySelector<HTMLElement>('.primary:not([hidden]), button:not([hidden])')?.focus({ preventScroll: true })
}

function showError(message: string): void {
  $('error').textContent = message
  $('error').hidden = !message
}

function buildLevels(): void {
  const list = $('levels')
  for (const label of list.querySelectorAll('label')) label.remove()
  levelIndex = Math.min(levelIndex, unlocked())
  for (const [i, level] of LEVELS.entries()) {
    const open = i <= unlocked()
    const label = document.createElement('label')
    label.className = 'choice'
    const radio = document.createElement('input')
    radio.type = 'radio'
    radio.name = 'level'
    radio.value = String(i)
    radio.checked = i === levelIndex
    radio.disabled = !open
    radio.addEventListener('change', () => (levelIndex = i))
    const name = document.createElement('b')
    name.textContent = `${i + 1}. ${level.name}`
    const best = document.createElement('span')
    best.className = 'best'
    const stars = read(`stars-${i}`)
    best.textContent = !open ? 'Locked' : read(`best-${i}`) ? `${starText(stars)} ${read(`best-${i}`)}` : ''
    best.setAttribute('aria-label', !open ? 'Locked' : stars ? `${stars} of 3 stars, best ${read(`best-${i}`)}` : '')
    const blurb = document.createElement('span')
    blurb.className = 'blurb'
    const teaches = level.teach.map((id) => MOVES[id].name.toLowerCase()).join(' and ')
    blurb.textContent = open
      ? `${level.blurb}${teaches ? ` Teaches the ${teaches}.` : ''}`
      : `Win a star on level ${i} to open this.`
    label.append(radio, name, best, blurb)
    list.append(label)
  }
}

function updateHud(): void {
  if (!round) return
  $('level-name').textContent = `Level ${round.index + 1} · ${round.level.name}`
  $('progress').style.width = `${round.progress * 100}%`
  $('score').textContent = String(round.score)
  $('combo').textContent = round.combo > 1 ? `${round.combo} in a row` : ''
}

/** "left jab" becomes "left jabs", "right cross" "right crosses". */
const plural = (name: string) => (/(s|sh|ch|x)$/.test(name) ? `${name}es` : `${name}s`)

let coachKey = ''

/** The card at the bottom during the guard check and the lessons. */
function updateCoach(now: number): void {
  const coach = $('coach')
  const active = round && running && (round.phase === 'guard' || round.phase === 'lesson')
  coach.hidden = !active
  if (!active || !round) return
  const visible = seen(now)
  let key: string
  if (round.phase === 'guard') {
    const up = gloves(body)
    key = `guard ${visible} ${up.left} ${up.right}`
    if (key === coachKey) return
    coachKey = key
    setCoach({
      step: 'Get ready',
      title: 'Gloves up',
      tone: '',
      how: 'Stand back until the camera sees you from the waist up. Then raise both fists to your chin and hold them there.',
      task: 'Left glove, right glove',
      dots: [up.left, up.right],
      feedback: visible ? (up.left || up.right ? 'Hold them up…' : '') : 'The camera can’t see you yet.',
      good: false,
      skip: false,
    })
    return
  }
  const move = round.lessonMove!
  const spec = MOVES[move]
  const learned = round.learnedAt !== null
  const hint = round.hint && round.time - round.hint.at < 2.5 ? round.hint.value : ''
  key = `lesson ${move} ${round.tries} ${learned} ${hint} ${visible}`
  if (key === coachKey) return
  coachKey = key
  const task = input === 'keys' ? `Your turn: press ${spec.keyName}, ${TRIES} times.` : `Your turn: throw ${TRIES} ${plural(spec.name.toLowerCase())}.`
  setCoach({
    step: `New move · ${round.lessonIndex + 1} of ${round.lessons.length}`,
    title: spec.name,
    tone: spec.hand ?? 'duck',
    how: `${spec.hand ? `${spec.hand === 'left' ? 'Red' : 'Blue'} pad with this sign. ` : 'Yellow bar. '}${spec.how}`,
    task: spec.kind === 'duck' && input !== 'keys' ? `Your turn: duck ${TRIES} times.` : task,
    dots: Array.from({ length: TRIES }, (_, i) => i < round!.tries),
    feedback: learned
      ? round.lessonIndex + 1 < round.lessons.length ? 'Got it! Next move…' : 'Got it! Here comes the music…'
      : hint || (round.tries > 0 ? 'Nice! Once more.' : visible ? '' : 'The camera can’t see you.'),
    good: learned || (!hint && round.tries > 0),
    skip: !learned,
  })
}

function setCoach(c: {
  step: string; title: string; tone: string; how: string; task: string
  dots: boolean[]; feedback: string; good: boolean; skip: boolean
}): void {
  $('coach-step').textContent = c.step
  $('coach-title').textContent = c.title
  $('coach-title').className = c.tone
  $('coach-how').textContent = c.how
  $('coach-task').textContent = c.task
  $('coach-dots').replaceChildren(...c.dots.map((on) => {
    const dot = document.createElement('li')
    if (on) dot.className = 'on'
    return dot
  }))
  $('coach-feedback').textContent = c.feedback
  $('coach-feedback').className = c.feedback ? (c.good ? 'good' : 'bad') : ''
  $('skip').hidden = !c.skip
}

// ---- Level flow ----

async function keepAwake(): Promise<void> {
  try {
    wakeLock ??= (await navigator.wakeLock?.request('screen')) ?? null
    wakeLock?.addEventListener('release', () => (wakeLock = null))
  } catch {
    // Not supported or refused, for example on low battery.
  }
}

async function start(kind: 'camera' | 'keys'): Promise<void> {
  unlockSound()
  showError('')
  input = kind
  round = null
  if (kind === 'camera' && !camera.running) {
    show('loading')
    try {
      if (!(await camera.start())) return
    } catch (err) {
      show('menu')
      showError(err instanceof CameraError ? err.message : 'The camera could not start.')
      return
    }
  } else if (kind === 'keys') {
    camera.stop()
  }
  begin(levelIndex, true)
}

function begin(index: number, lessons: boolean): void {
  levelIndex = index
  music.stop()
  musicOn = false
  detector.reset()
  pending = []
  coachKey = ''
  round = new Round(index, { lessons, guard: input === 'camera' })
  running = true
  show(null)
  blur()
  updateHud()
  void keepAwake()
}

function pause(message = 'A short count-in plays before the music goes on.'): void {
  if (!round || !running) return
  running = false
  music.stop()
  musicOn = false
  stopSpeaking()
  $('paused-text').textContent = message
  show('paused')
}

async function resume(): Promise<void> {
  unlockSound()
  if (input === 'camera' && !camera.running) {
    show('loading')
    try {
      if (!(await camera.start())) return
    } catch (err) {
      show('paused')
      $('paused-text').textContent = err instanceof CameraError ? err.message : 'The camera could not start.'
      return
    }
  }
  if (!round) return
  round.holdFor(RESUME_COUNT)
  pending = []
  running = true
  last = performance.now() / 1000
  show(null)
  void keepAwake()
}

function toMenu(): void {
  running = false
  round = null
  music.stop()
  musicOn = false
  stopSpeaking()
  camera.stop()
  void wakeLock?.release()
  buildLevels()
  show('menu')
}

function finish(): void {
  if (!round) return
  running = false
  const result = summarize(round)
  const { index } = round
  const best = read(`best-${index}`)
  if (round.score > best) write(`best-${index}`, round.score)
  if (result.stars > read(`stars-${index}`)) write(`stars-${index}`, result.stars)
  const opened = result.passed && index + 1 < LEVELS.length && unlocked() < index + 1
  if (result.passed) write('unlocked', Math.max(unlocked(), index + 1))
  $('summary-level').textContent = `Level ${index + 1} · ${round.level.name}`
  $('summary-title').textContent = result.title
  $('stars').textContent = starText(result.stars)
  $('stars').setAttribute('aria-label', `${result.stars} of 3 stars`)
  const extra = opened ? ` Level ${index + 2} is open.` : round.score > best && best > 0 ? ' New best score.' : ''
  $('summary-comment').textContent = result.comment + extra
  const { perfect, good, close, miss } = round.counts
  $('stats').replaceChildren(
    ...(
      [
        ['Score', String(round.score)],
        ['Accuracy', `${Math.round(result.accuracy * 100)}%`],
        ['Best combo', String(round.bestCombo)],
        ['Perfect', String(perfect)],
        ['Good', String(good + close)],
        ['Missed', String(miss)],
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
  $('next').hidden = !result.passed || index + 1 >= LEVELS.length
  // Only the time the music played counts, not the lessons.
  reportCalories('boxing', round.song, input === 'camera')
  show('summary')
}

function handle(event: RoundEvent): void {
  playEvent(event)
  switch (event.type) {
    case 'lesson':
      say(MOVES[event.move].name)
      $('announce').textContent = `New move: ${MOVES[event.move].name}. ${MOVES[event.move].how}`
      break
    case 'learned':
      say('Got it')
      break
    case 'guard':
      $('announce').textContent = 'Gloves up. Here we go.'
      break
    case 'count':
      if (event.resume) tick(event.n === 0)
      break
    case 'verdict':
      $('announce').textContent = `${event.cue.verdict}, ${MOVES[event.cue.move].name}`
      break
    case 'done': {
      const finished = round
      setTimeout(() => {
        if (round === finished && round?.phase === 'done') finish()
      }, 1600)
      break
    }
    case 'try':
    case 'hint':
    case 'swing':
      break
  }
}

function frame(): void {
  requestAnimationFrame(frame)
  const now = performance.now() / 1000
  // A long gap means the page was frozen. The song never jumps ahead through it.
  const dt = Math.min(0.25, Math.max(0, now - last))
  last = now
  if (round && running) {
    const playing = round.phase === 'play' && round.hold === 0
    if (playing && !musicOn) music.start(round.song, round.beat, round.end)
    if (!playing && musicOn) music.stop()
    musicOn = playing
    const attempts = pending.map((p) => ({ move: p.move, age: Math.max(0, now - p.t) }))
    pending = []
    const up = gloves(body)
    const guard = input === 'keys' || (seen(now) && up.left && up.right)
    for (const event of round.update(dt, { attempts, guard })) handle(event)
    if (musicOn) music.update(round.song)
    updateHud()
  } else {
    pending = []
  }
  updateCoach(now)
  renderer.draw(round, { seen: !round || !running || seen(now), keys: input === 'keys' }, now)
}

$('play-camera').addEventListener('click', () => void start('camera'))
$('play-keys').addEventListener('click', () => void start('keys'))
$('cancel').addEventListener('click', toMenu)
$('pause').addEventListener('click', () => pause())
$('resume').addEventListener('click', () => void resume())
$('quit').addEventListener('click', toMenu)
$('retry').addEventListener('click', () => round && begin(round.index, false))
$('next').addEventListener('click', () => round && begin(round.index + 1, true))
$('to-levels').addEventListener('click', toMenu)
$('skip').addEventListener('click', () => {
  round?.skipLesson()
  coachKey = ''
  blur()
})
$('mute').addEventListener('click', () => {
  muted = !muted
  setMuted(muted)
  if (muted) stopSpeaking()
  $('mute').setAttribute('aria-pressed', String(muted))
  $('mute').textContent = muted ? 'Unmute' : 'Mute'
})
document.addEventListener('visibilitychange', () => {
  if (document.hidden) pause()
})
window.addEventListener('resize', () => renderer.resize())

buildLevels()
show('menu')
frame()
