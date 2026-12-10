import { useEffect, useRef, useState } from 'react'
import { clearSkeleton, drawSkeleton } from './camera/drawSkeleton'
import { toCameraError } from './camera/errors'
import { CameraSession, type StartedCamera } from './camera/session'
import { DuelClient, IDLE, type DuelState } from './duel/client'
import { RoundTracker } from './duel/round'
import { Invite, Lobby, resultTitle, Reviews, Scoreboard } from './duel/screens'
import { useClock } from './duel/useClock'
import { describeEvent, reviewSet } from './engine/feedback'
import { RepEngine } from './engine/repEngine'
import type { EngineOutput, Exercise, RepEvent } from './engine/types'
import { unlockSound } from './sound'
import { SIGNAL_COLOR, signalFor, trackingStatus, type Status } from './status'
import { useWakeLock } from './useWakeLock'

const MODES: { id: Exercise; label: string; joint: string }[] = [
  { id: 'pushup', label: 'Push-ups', joint: 'Elbow' },
  { id: 'squat', label: 'Squats', joint: 'Knee' },
]

type Camera = { state: 'off' } | { state: 'starting' } | ({ state: 'on' } & StartedCamera)

const codeFromLink = () =>
  new URLSearchParams(window.location.search).get('duel')?.trim().toUpperCase() || null

export function App({ initialExercise = 'pushup', practiceOnly = false, onBack }: { initialExercise?: Exercise; practiceOnly?: boolean; onBack?: () => void }) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const sessionRef = useRef<CameraSession | null>(null)
  const [engine] = useState(() => new RepEngine(initialExercise))
  // Runs alongside squats only to notice push-ups done in the wrong mode.
  const [pushupWatcher] = useState(() => new RepEngine('pushup'))
  const [didPushups, setDidPushups] = useState(false)
  const [out, setOut] = useState<EngineOutput>(() => engine.snapshot())
  const [soloEvents, setSoloEvents] = useState<RepEvent[]>([])
  const [camera, setCamera] = useState<Camera>({ state: 'off' })
  const [error, setError] = useState<string | null>(null)

  const [linkCode, setLinkCode] = useState(codeFromLink)
  const [inLobby, setInLobby] = useState(linkCode !== null)
  const [duel, setDuel] = useState<DuelState>(IDLE)
  const [{ client, tracker }] = useState(() => {
    const client: DuelClient = new DuelClient((state) => {
      if (state.room && engine.snapshot().exercise !== state.room.exercise) {
        engine.setExercise(state.room.exercise)
        setOut(engine.snapshot())
      }
      tracker.sync(state)
      setDuel(state)
    })
    const tracker = new RoundTracker(
      (message) => client.send(message),
      () => {
        engine.reset()
        setOut(engine.snapshot())
      },
    )
    return { client, tracker }
  })

  useEffect(() => {
    if (!practiceOnly) client.resumeSaved(codeFromLink())
    return () => client.close()
  }, [client, practiceOnly])

  useEffect(() => {
    const video = videoRef.current!
    const canvas = canvasRef.current!
    const turnOff = () => {
      session.stop()
      clearSkeleton(canvas)
      engine.interrupt()
      tracker.cameraOff()
      setOut(engine.snapshot())
      setCamera({ state: 'off' })
    }
    const session = new CameraSession(video, {
      onFrame({ t, landmarks, width, height }) {
        const frame = { t, landmarks, aspect: width / height }
        const next = engine.update(frame)
        drawSkeleton(canvas, landmarks, width, height, SIGNAL_COLOR[signalFor(next.phase)])
        setOut(next)
        if (client.state.room) {
          tracker.frame(next, t, client.state.endsAt)
          return
        }
        if (next.exercise === 'squat') {
          const seen = pushupWatcher.update(frame)
          if (next.events.some((e) => e.type === 'rep-completed')) pushupWatcher.reset()
          setDidPushups(seen.count > 0 && next.phase === 'setup')
        }
        if (next.events.length) setSoloEvents((all) => [...all, ...next.events])
      },
      onError(err) {
        turnOff()
        session.forgetChoice()
        setError(err.message)
      },
    })
    sessionRef.current = session
    window.addEventListener('pagehide', turnOff)
    return () => {
      window.removeEventListener('pagehide', turnOff)
      session.stop()
    }
  }, [engine, pushupWatcher, client, tracker])

  async function open(how: 'start' | 'flip') {
    const session = sessionRef.current!
    unlockSound()
    setError(null)
    setCamera({ state: 'starting' })
    engine.interrupt()
    tracker.cameraOff()
    setOut(engine.snapshot())
    clearSkeleton(canvasRef.current!)
    try {
      const started = await session[how]()
      if (started) setCamera({ state: 'on', ...started })
    } catch (err) {
      session.forgetChoice()
      setCamera({ state: 'off' })
      setError(toCameraError(err).message)
    }
  }

  function stop() {
    sessionRef.current!.stop()
    clearSkeleton(canvasRef.current!)
    engine.interrupt()
    tracker.cameraOff()
    setOut(engine.snapshot())
    setCamera({ state: 'off' })
  }

  function clearSet(exercise: Exercise) {
    engine.setExercise(exercise)
    pushupWatcher.reset()
    setDidPushups(false)
    setOut(engine.snapshot())
    setSoloEvents([])
  }

  function leaveDuel() {
    client.leave()
    if (linkCode) window.history.replaceState(null, '', window.location.pathname)
    setLinkCode(null)
    setInLobby(false)
    clearSet(out.exercise)
  }

  const { room } = duel
  const seconds = useClock(duel)
  const on = camera.state === 'on'
  useWakeLock(on || room !== null)

  const mode = MODES.find((m) => m.id === out.exercise)!
  const opponent = room?.players[1 - room.you]
  const events = room ? tracker.events : soloEvents
  const lastEvent = events.at(-1)
  const note = lastEvent && describeEvent(lastEvent)
  const status = currentStatus()

  function currentStatus(): Status {
    if (room?.phase === 'finished') {
      return {
        title: resultTitle(room),
        hint: room.players[room.you]?.wantsRematch
          ? `Waiting for ${opponent?.name} to accept a rematch.`
          : '',
        tone: room.winner === room.you ? 'good' : 'idle',
      }
    }
    if (room && duel.connection === 'connecting') {
      return {
        title: 'Reconnecting',
        hint: room.phase === 'live' ? 'Keep going, your reps still count.' : 'Hold on a moment.',
        tone: 'bad',
      }
    }
    if (room?.phase === 'waiting') {
      return {
        title: 'Waiting for your opponent',
        hint: 'Ask them to scan the code, or share the link.',
        tone: 'idle',
      }
    }
    if (error) return { title: 'Camera problem', hint: error, tone: 'bad' }
    if (camera.state === 'starting') {
      return { title: 'Loading model', hint: 'Allow the camera if your browser asks.', tone: 'idle' }
    }
    if (!on) {
      return {
        title: 'Camera is off',
        hint: `Set up for ${mode.label.toLowerCase()}, then start the camera.`,
        tone: 'idle',
      }
    }
    if (room?.phase === 'countdown') {
      return { title: 'Hold it', hint: 'Start on the long beep.', tone: 'good' }
    }
    if (room?.phase === 'live' && seconds === 0) return { title: 'Time', hint: '', tone: 'idle' }
    if (room?.phase === 'live' && out.phase === 'top') {
      return { title: 'Go', hint: 'Full reps only. Shallow ones don\'t count.', tone: 'good' }
    }
    if (room?.phase === 'position' && out.phase !== 'setup') {
      return {
        title: 'Hold the start position',
        hint: opponent?.inPosition
          ? 'The countdown starts in a moment.'
          : `Waiting for ${opponent?.name} to get set.`,
        tone: signalFor(out.phase),
      }
    }
    return trackingStatus(out, !room && didPushups)
  }

  const statusBlock = (
    <div className="status" role={error ? 'alert' : 'status'}>
      <strong style={status.tone === 'idle' ? undefined : { color: practiceOnly ? { good: '#246444', down: '#795407', bad: '#9c382c' }[status.tone] : SIGNAL_COLOR[status.tone] }}>
        {status.title}
      </strong>
      <span>{status.hint}</span>
    </div>
  )
  const noteLine = (
    <p className={`note ${note && !note.counted ? 'missed' : ''}`} aria-live="polite">
      {note?.text ?? 'Feedback on each rep shows up here.'}
    </p>
  )
  const startButton = (
    <button type="button" className="primary" onClick={() => open('start')}>
      {error ? 'Try again' : 'Start camera'}
    </button>
  )
  const flipButton = on && camera.canFlip && (
    <button type="button" onClick={() => open('flip')}>
      Flip camera
    </button>
  )

  return (
    <main className={practiceOnly ? 'app practice-shell' : 'app'}>
      {practiceOnly && <header className="practice-header">
        <button onClick={onBack}>← Back to Battle</button>
        <div><p>Solo training</p><h1>Practice</h1></div>
      </header>}
      {room ? (
        <div className="duel-bar">
          <span>{mode.label} duel</span>
          {room.phase === 'live' && (
            <span className="clock" role="timer">
              {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}
            </span>
          )}
        </div>
      ) : (
        <div className="modes" role="group" aria-label="Exercise" hidden={inLobby && !!linkCode}>
          {MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              aria-pressed={m.id === out.exercise}
              onClick={() => m.id !== out.exercise && clearSet(m.id)}
            >
              {m.label}
            </button>
          ))}
        </div>
      )}

      <section
        className={`stage ${on ? 'live' : ''}`}
        aria-label="Camera"
        hidden={inLobby && !room}
      >
        <div className={`feed ${on && camera.mirrored ? 'mirrored' : ''}`}>
          <video ref={videoRef} muted playsInline />
          <canvas ref={canvasRef} aria-hidden="true" />
        </div>
        {!on && (
          <div className="placement">
            <PlacementSketch exercise={out.exercise} />
            <p>
              {out.exercise === 'pushup'
                ? 'Prop the camera up low, facing you or side-on. Keep your shoulders, elbows and hands in frame. Your legs can be out of view.'
                : 'Prop up the camera and turn side-on. Keep your whole body in frame, head to feet.'}
            </p>
          </div>
        )}
        {room?.phase === 'waiting' && <Invite duel={duel} room={room} />}
        {room?.phase === 'countdown' && <div className="countdown">{Math.max(1, seconds)}</div>}
      </section>

      {room ? (
        <section className="panel">
          <Scoreboard room={room} myReps={tracker.reps} />
          {statusBlock}
          {room.phase === 'live' && noteLine}
          <div className="controls">
            {room.phase === 'finished' && !room.players[room.you]?.wantsRematch && (
              <button
                type="button"
                className="primary"
                onClick={() => {
                  unlockSound()
                  client.send({ type: 'rematch' })
                }}
              >
                {opponent?.left ? 'Invite someone new' : 'Rematch'}
              </button>
            )}
            {camera.state === 'off' && ['position', 'countdown', 'live'].includes(room.phase) && startButton}
            {room.phase === 'position' && flipButton}
            <button type="button" onClick={leaveDuel}>
              {room.phase === 'live' ? 'Give up' : 'Leave duel'}
            </button>
          </div>
          {room.phase === 'finished' && <Reviews room={room} />}
        </section>
      ) : inLobby ? (
        <Lobby
          duel={duel}
          exercise={out.exercise}
          linkCode={linkCode}
          onEnter={(entry) => {
            unlockSound()
            setSoloEvents([])
            client.enter(entry)
          }}
          onBack={leaveDuel}
        />
      ) : (
        <section className="panel">
          <div className="score">
            <output className="count" aria-label={`${mode.label} counted`}>
              {out.count}
            </output>
            {statusBlock}
          </div>
          {(!practiceOnly || note) && noteLine}
          <div className="controls">
            {camera.state === 'starting' ? <button disabled>Starting camera…</button> : camera.state === 'off' ? (
              startButton
            ) : (
              <button type="button" className="primary" onClick={stop}>
                Stop camera
              </button>
            )}
            {flipButton}
            <button type="button" onClick={() => clearSet(out.exercise)}>
              Reset count
            </button>
            {!practiceOnly && <button type="button" className="wide" onClick={() => setInLobby(true)}>
              Challenge a friend
            </button>}
          </div>
          {on && (
            <p className="angle">
              {mode.joint} angle {out.angle === null ? 'not measured' : `${Math.round(out.angle)}°`}
            </p>
          )}
          {camera.state === 'off' && events.length > 0 && <SoloReview events={events} />}
          <p className="fine">
            Tracks range of motion only. It can't tell you whether your form is correct or safe.
            Video stays on this device.
          </p>
        </section>
      )}
    </main>
  )
}

function SoloReview({ events }: { events: RepEvent[] }) {
  const review = reviewSet(events)
  return (
    <section className="review" aria-label="Set review">
      <h2>Set review</h2>
      <p>
        {review.counted} counted, {review.notCounted} not counted
        {review.averageSeconds !== null && `, ${review.averageSeconds.toFixed(1)} seconds per rep`}
      </p>
      {review.tips.length > 0 ? (
        <ul>
          {review.tips.map((tip) => (
            <li key={tip}>{tip}</li>
          ))}
        </ul>
      ) : (
        <p>Every attempt reached full range.</p>
      )}
    </section>
  )
}

/** Where to put the phone: a side-on body with the camera facing it. */
function PlacementSketch({ exercise }: { exercise: Exercise }) {
  return (
    <svg viewBox="0 0 240 110" aria-hidden="true">
      <path className="floor" d="M10 100H230" />
      {exercise === 'pushup' ? (
        <>
          <circle cx="50" cy="42" r="9" />
          <path d="M66 52 L64 76 L66 98 M66 52 L124 70 L196 94 L202 98" />
        </>
      ) : (
        <>
          <circle cx="124" cy="17" r="9" />
          <path d="M116 32 L100 64 L130 70 L118 98 L130 98 M116 36 L136 44 L156 40" />
        </>
      )}
    </svg>
  )
}
