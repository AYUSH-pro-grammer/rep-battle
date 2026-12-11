import { useEffect, useRef, useState } from 'react'
import { formatKcal, repsKcal, weightFor } from '../account/health'
import type { Me, RecordSummary } from '../account/types'
import { getRecords, saveSet } from '../app/api'
import { getChallenge } from '../social/api'
import type { ChallengeView } from '../social/shared'
import { ChevronRight } from '../app/icons'
import { Link } from '../app/router'
import { MentorPortrait } from '../mentors/Mentor'
import { MENTORS } from '../mentors/mentors'
import { Camera, Flame, Flip, Medal, Trophy } from '../app/icons'
import { navigate } from '../app/router'
import { clearSkeleton, drawSkeleton } from '../camera/drawSkeleton'
import { toCameraError } from '../camera/errors'
import { CameraSession, type StartedCamera } from '../camera/session'
import { describeEvent, reviewSet } from '../engine/feedback'
import { RepEngine } from '../engine/repEngine'
import type { EngineOutput, Exercise, RepEvent } from '../engine/types'
import { unlockSound } from '../sound'
import { SIGNAL_COLOR, signalFor, trackingStatus, type Status } from '../status'
import { useWakeLock } from '../useWakeLock'
import { EXERCISES, exerciseLabel, Stat } from './Home'

type CameraState = { state: 'off' } | { state: 'starting' } | ({ state: 'on' } & StartedCamera)
type Finished = { reps: number; review: ReturnType<typeof reviewSet>; best: boolean }

export const trainPath = (exercise: Exercise) => (exercise === 'pushup' ? '/train' : '/train/squats')

export function Train({ exercise, me, onSaved }: { exercise: Exercise; me: Me; onSaved: (text: string) => void }) {
  const kg = weightFor(me.body)
  const video = useRef<HTMLVideoElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const session = useRef<CameraSession | null>(null)
  const [engine] = useState(() => new RepEngine(exercise))
  // Runs alongside squats only to notice push-ups done in the wrong mode.
  const [pushupWatcher] = useState(() => new RepEngine('pushup'))
  const [didPushups, setDidPushups] = useState(false)
  const [out, setOut] = useState<EngineOutput>(() => engine.snapshot())
  const [events, setEvents] = useState<RepEvent[]>([])
  const [camera, setCamera] = useState<CameraState>({ state: 'off' })
  const [error, setError] = useState<string | null>(null)
  const [records, setRecords] = useState<RecordSummary | null>(null)
  const [finished, setFinished] = useState<Finished | null>(null)
  const set = useRef({ key: crypto.randomUUID(), started: 0 })
  const live = useRef({ count: 0, exercise, events: [] as RepEvent[], records: null as RecordSummary | null })
  live.current = { count: out.count, exercise: out.exercise, events, records }
  const on = camera.state === 'on'
  useWakeLock(on)

  // Opened from a challenge's Finish my N button: show how far today's target is.
  const [challengeId] = useState(() => new URLSearchParams(location.search).get('challenge'))
  const [challenge, setChallenge] = useState<ChallengeView | null>(null)
  useEffect(() => {
    if (!challengeId) return
    let current = true
    getChallenge(challengeId).then((c) => current && c.exercise === exercise && setChallenge(c)).catch(() => {})
    return () => { current = false }
  }, [challengeId, exercise, records])

  useEffect(() => {
    let current = true
    setRecords(null)
    getRecords(exercise).then((r) => current && setRecords(r)).catch(() => {})
    return () => { current = false }
  }, [exercise])

  /** Saves the set so far, if it has any reps, and starts a new one. */
  function finishSet(quiet = false) {
    const { count, exercise: kind, events: done, records: before } = live.current
    if (count > 0) {
      const seconds = set.current.started ? (performance.now() - set.current.started) / 1000 : 0
      const best = before?.best ? count > before.best.reps : false
      saveSet({ key: set.current.key, exercise: kind, reps: count, seconds })
        .then((next) => { if (kind === live.current.exercise) setRecords(next) })
        .catch(() => !quiet && onSaved('Couldn’t save that set. Check your connection.'))
      if (!quiet) {
        setFinished({ reps: count, review: reviewSet(done), best })
        onSaved(best ? `New best set: ${count} ${kind === 'pushup' ? 'push-ups' : 'squats'}` : `Saved ${count} ${count === 1 ? 'rep' : 'reps'}`)
      }
    }
    set.current = { key: crypto.randomUUID(), started: 0 }
    engine.reset()
    pushupWatcher.reset()
    setDidPushups(false)
    setOut(engine.snapshot())
    setEvents([])
  }
  const finishRef = useRef(finishSet)
  finishRef.current = finishSet

  useEffect(() => {
    const element = canvas.current!
    const stream = new CameraSession(video.current!, {
      onFrame({ t, landmarks, width, height }) {
        const frame = { t, landmarks, aspect: width / height }
        const next = engine.update(frame)
        drawSkeleton(element, landmarks, width, height, SIGNAL_COLOR[signalFor(next.phase)])
        if (next.events.some((e) => e.type === 'rep-completed') && !set.current.started) set.current.started = performance.now()
        setOut(next)
        if (next.exercise === 'squat') {
          const seen = pushupWatcher.update(frame)
          if (next.events.some((e) => e.type === 'rep-completed')) pushupWatcher.reset()
          setDidPushups(seen.count > 0 && next.phase === 'setup')
        }
        if (next.events.length) setEvents((all) => [...all, ...next.events])
      },
      onError(failure) {
        stream.stop()
        stream.forgetChoice()
        clearSkeleton(element)
        engine.interrupt()
        setOut(engine.snapshot())
        setCamera({ state: 'off' })
        setError(failure.message)
      },
    })
    session.current = stream
    const leave = () => finishRef.current(true)
    window.addEventListener('pagehide', leave)
    return () => {
      window.removeEventListener('pagehide', leave)
      finishRef.current(true)
      stream.stop()
    }
  }, [engine, pushupWatcher])

  async function open(how: 'start' | 'flip') {
    const stream = session.current!
    unlockSound()
    setError(null)
    setFinished(null)
    setCamera({ state: 'starting' })
    engine.interrupt()
    setOut(engine.snapshot())
    clearSkeleton(canvas.current!)
    try {
      const started = await stream[how]()
      if (started) setCamera({ state: 'on', ...started })
      else setCamera({ state: 'off' })
    } catch (failure) {
      stream.forgetChoice()
      setCamera({ state: 'off' })
      setError(toCameraError(failure).message)
    }
  }

  function stop() {
    session.current!.stop()
    clearSkeleton(canvas.current!)
    engine.interrupt()
    setCamera({ state: 'off' })
    finishSet()
  }

  /** The page is keyed by exercise, so this saves the set and starts fresh. */
  function switchTo(next: Exercise) {
    if (next !== exercise) navigate(trainPath(next), { replace: true })
  }

  const status = currentStatus()
  function currentStatus(): Status {
    if (error) return { title: 'Camera problem', hint: error, tone: 'bad' }
    if (camera.state === 'starting') return { title: 'Starting camera', hint: 'Allow the camera if your browser asks.', tone: 'idle' }
    if (!on) return { title: 'Camera is off', hint: 'Prop up your phone, then start the camera.', tone: 'idle' }
    return trackingStatus(out, didPushups)
  }
  const note = events.length ? describeEvent(events.at(-1)!) : null
  const best = records?.best?.reps ?? 0
  const newBest = best > 0 && out.count > best
  const label = exerciseLabel(exercise)

  return <main className="page">
    <header className="page-head">
      <div className="text">
        <span className="eyebrow">Train</span>
        <h1 className="page-title">{label}</h1>
      </div>
      <div className="segmented" role="group" aria-label="Exercise" style={{ alignSelf: 'center' }}>
        {EXERCISES.map((e) => <button key={e.id} type="button" aria-pressed={exercise === e.id}
          onClick={() => switchTo(e.id)}>{e.label}</button>)}
      </div>
    </header>

    {challenge && <ChallengeBanner challenge={challenge} me={me} />}
    {!challenge && <Link to="/programs" className="card program-banner">
      {me.mentor ? <MentorPortrait mentor={me.mentor} size={48} /> : <span className="duo"><MentorPortrait mentor="pip" size={40} /><MentorPortrait mentor="dex" size={40} /></span>}
      <span className="stack" style={{ gap: 2, flex: 1 }}>
        <span>Programs: learn a handstand, or build push-up consistency</span>
        <span className="small muted">Guided lessons that start where you are{me.mentor ? `, with ${MENTORS[me.mentor].name}` : ', with Pip or Dex'}.</span>
      </span>
      <ChevronRight />
    </Link>}

    <div className="train-grid">
      <div className="train">
        <section className={`stage ${on ? 'live' : ''}`} aria-label="Camera">
          <div className={`feed ${on && camera.mirrored ? 'mirrored' : ''}`}>
            <video ref={video} muted playsInline />
            <canvas ref={canvas} aria-hidden="true" />
          </div>
          {!on && <div className="stage-cover">
            <Placement exercise={exercise} />
            <p>{exercise === 'pushup'
              ? 'Put your phone on the floor, facing you or side-on. Keep your shoulders, elbows and hands in view.'
              : 'Stand side-on to the camera with your whole body in view, head to feet.'}</p>
          </div>}
          {on && <>
            <div className="stage-count num" aria-hidden="true" key={out.count}>{out.count}</div>
            <div className={`stage-pill ${status.tone}`} role="status"><span className="dot" />{status.title}</div>
            {camera.canFlip && <div className="stage-tools">
              <button type="button" className="icon-btn" onClick={() => void open('flip')} aria-label="Flip camera"><Flip /></button>
            </div>}
          </>}
        </section>
        {newBest && <div className="pr-banner" role="status">
          <Trophy />
          <span><span style={{ fontWeight: 500 }}>New personal record.</span> {out.count} beats your best set of {best}.</span>
        </div>}
      </div>

      <div className="train-side">
        <section className="card stack" aria-label="This set">
          <div className="counter">
            <output className="count bump" key={out.count} aria-label={`${label} counted`}>{out.count}</output>
            <div className="status" role={error ? 'alert' : undefined}>
              <span className={`title ${status.tone}`}>{status.title}</span>
              <span className="hint">{status.hint}</span>
            </div>
          </div>
          {out.count > 0 && <p className="kcal-line"><Flame /> About <span className="num">{formatKcal(repsKcal(exercise, out.count, kg))}</span> kcal this set</p>}
          {on && <p className={`feedback ${note && !note.counted ? 'missed' : ''}`} aria-live="polite">
            {note?.text ?? 'Feedback on each rep shows up here.'}</p>}
          <div className="actions">
            {camera.state === 'starting' ? <button type="button" className="btn primary big" disabled><span className="spinner" /> Starting</button>
              : on ? <button type="button" className="btn primary big" onClick={stop}>Finish set</button>
              : <button type="button" className="btn primary big" onClick={() => void open('start')}>
                <Camera /> {error ? 'Try again' : 'Start camera'}</button>}
            {on && out.count > 0 && <button type="button" className="btn big" onClick={() => finishSet()}>Save and restart</button>}
          </div>
        </section>

        {finished && !on && <section className="card stack" aria-label="Last set">
          <div className="records-head">
            <h2 className="card-title">Last set: {finished.reps} {finished.reps === 1 ? 'rep' : 'reps'}</h2>
            {finished.best && <span className="badge accent"><Medal /> Best</span>}
          </div>
          <p className="muted small">
            {finished.review.counted} counted, {finished.review.notCounted} not counted
            {finished.review.averageSeconds !== null && `, ${finished.review.averageSeconds.toFixed(1)} s per rep`}
            {`, about ${formatKcal(repsKcal(exercise, finished.reps, kg))} kcal`}
          </p>
          {finished.review.tips.length > 0
            ? <ul className="review-list">{finished.review.tips.map((tip) => <li key={tip}>{tip}</li>)}</ul>
            : <p className="small muted">Every attempt reached full range.</p>}
        </section>}

        <Records records={records} label={label} goal={me.goals[exercise]} />
        <p className="fine" style={{ textAlign: 'left' }}>
          Tracks range of motion only. It can’t tell whether your form is correct or safe. Video stays on this device.
        </p>
      </div>
    </div>
  </main>
}

function ChallengeBanner({ challenge: c, me }: { challenge: ChallengeView; me: Me }) {
  const mine = c.members.find((m) => m.id === me.id)
  const today = mine?.today ?? 0
  const left = Math.max(0, c.target - today)
  return <section className={`card challenge-banner ${left === 0 ? 'done' : ''}`} aria-label="Group challenge" role="status">
    <span className="stack" style={{ gap: 4, flex: 1 }}>
      <span className="small muted">{c.title}</span>
      <span>{left > 0 ? `${today}/${c.target} today. ${left} to go.` : `${today}/${c.target} today. Target hit.`}</span>
      <span className="meter"><span style={{ width: `${Math.min(1, today / c.target) * 100}%` }} /></span>
    </span>
    <Link to={`/challenges/${c.id}`} className={`btn small ${left === 0 ? 'primary' : ''}`}>{left === 0 ? 'Back to challenge' : 'Challenge'}</Link>
  </section>
}

export function Records({ records, label, goal }: { records: RecordSummary | null; label: string; goal?: number }) {
  const most = Math.max(1, ...(records?.week.map((d) => d.reps) ?? [1]))
  const offset = new Date().getTimezoneOffset() * 60_000
  const weekday = (day: number) => new Date(day * 86_400_000 + offset + 12 * 3_600_000)
    .toLocaleDateString(undefined, { weekday: 'narrow' })
  const today = records?.week.at(-1)?.day
  return <section className="card stack" aria-label={`Your ${label.toLowerCase()} records`} style={{ gap: 18 }}>
    <div className="records-head">
      <h2 className="card-title">Personal records</h2>
      {records && records.streak > 1 && <span className="badge"><Flame /> {records.streak}-day streak</span>}
    </div>
    <div className="trio">
      <Stat label="Today" value={records?.today} />
      <Stat label="Best set" value={records?.best?.reps} />
      <Stat label="All time" value={records?.total} />
    </div>
    {goal !== undefined && goal > 0 && records && <div className="goal-row">
      <div className="goal-text">
        <span className="small">Today’s goal</span>
        <span className="num muted small">{records.today} / {goal}{records.today >= goal ? ' · done' : ''}</span>
      </div>
      <div className={`meter ${records.today >= goal ? 'done' : ''}`} role="progressbar" aria-label="Today’s goal"
        aria-valuemin={0} aria-valuemax={goal} aria-valuenow={Math.min(records.today, goal)}>
        <span style={{ width: `${Math.min(1, records.today / goal) * 100}%` }} />
      </div>
    </div>}
    <div className="week" aria-label="Reps in the last seven days">
      {(records?.week ?? Array.from({ length: 7 }, (_, i) => ({ day: i, reps: 0 }))).map((d) =>
        <div key={d.day} className={`bar ${d.reps ? 'on' : ''} ${d.day === today ? 'today' : ''}`}
          title={`${d.reps} reps`}>
          <span style={{ height: `${Math.max(6, (d.reps / most) * 62)}px` }} />
          <span>{records ? weekday(d.day) : ''}</span>
        </div>)}
    </div>
    <p className="tiny faint">{records?.best
      ? `Best set of ${records.best.reps} on ${new Date(records.best.at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}, in ${records.best.source === 'match' ? 'a match' : 'training'}. ${records.sets} ${records.sets === 1 ? 'set' : 'sets'} in all.`
      : records ? 'Finish a set to start your records.' : 'Loading your records…'}</p>
  </section>
}

/** Where to put the phone, drawn side-on: the phone, what its camera sees, and the player. */
function Placement({ exercise }: { exercise: Exercise }) {
  const push = exercise === 'pushup'
  return <svg className="placement-art" viewBox="0 0 240 124" aria-hidden="true">
    <defs>
      <linearGradient id={`view-${exercise}`} x1="0" x2="1">
        <stop offset="0" stopColor="#c9f04f" stopOpacity=".55" /><stop offset="1" stopColor="#c9f04f" stopOpacity=".08" />
      </linearGradient>
    </defs>
    <ellipse cx={push ? 136 : 150} cy="108" rx={push ? 86 : 34} ry="4" className="shadow" />
    <path d="M6 108H234" className="ground" />
    {/* What the camera sees. */}
    <path d={push ? 'M27 86 L226 44 L226 108 L27 92Z' : 'M27 84 L196 6 L196 108 L27 90Z'} fill={`url(#view-${exercise})`} />
    {/* The phone, propped up and facing the player. */}
    <path d="M14 108 L22 108 L30 98" className="stand" />
    <rect x="18" y="70" width="14" height="30" rx="3.5" className="phone" />
    <rect x="20.5" y="73.5" width="9" height="21" rx="1.5" className="screen" />
    <circle cx="25" cy="88" r="2.2" className="lens" />
    {push ? <g className="figure">
      {/* Far arm and leg, a shade lighter, then the near side. */}
      <path d="M84 70 L80 105" className="limb far" />
      <path d="M150 80 L210 101" className="limb far" />
      <path d="M78 69 L150 81" className="torso" />
      <path d="M150 81 L214 102 L222 106" className="limb" />
      <path d="M78 70 L74 106" className="limb" />
      <path d="M68 106 H82" className="hand" />
      <circle cx="62" cy="64" r="9" className="head" />
      <path d="M57 58 a9 9 0 0 1 13 -1" className="hair" />
    </g> : <g className="figure">
      <path d="M160 70 L134 76 L142 104" className="limb far" />
      <path d="M146 40 L110 50" className="limb far" />
      <path d="M144 38 L166 70" className="torso" />
      <path d="M166 71 L138 79 L146 105 L132 106" className="limb" />
      <path d="M145 44 L108 56" className="limb" />
      <circle cx="138" cy="26" r="9" className="head" />
      <path d="M131 21 a9 9 0 0 1 14 -2" className="hair" />
    </g>}
    <text x={push ? 132 : 112} y="121" className="label">{push ? 'Side-on, about 1.5 m away' : '2 to 3 m away, whole body in view'}</text>
  </svg>
}
