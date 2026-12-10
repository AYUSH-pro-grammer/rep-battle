import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Camera, Check, Flip } from '../app/icons'
import { clearSkeleton, drawSkeleton } from '../camera/drawSkeleton'
import { toCameraError } from '../camera/errors'
import { CameraSession, type StartedCamera } from '../camera/session'
import { describeEvent } from '../engine/feedback'
import { RepEngine } from '../engine/repEngine'
import type { RepEvent } from '../engine/types'
import { unlockSound } from '../sound'
import { SIGNAL_COLOR, signalFor, trackingStatus } from '../status'
import { useWakeLock } from '../useWakeLock'
import type { Command, MatchView } from './protocol'

type Props = {
  match: MatchView
  online: boolean
  now: number
  serverNow: () => number
  send: (command: Command) => void
}

/** The player's own camera during a match: counts reps and sends them to the server. */
export function MatchCamera({ match, online, now, serverNow, send }: Props) {
  const video = useRef<HTMLVideoElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const session = useRef<CameraSession | null>(null)
  const current = useRef({ match, online })
  useLayoutEffect(() => { current.current = { match, online } }, [match, online])
  const [engine] = useState(() => new RepEngine(match.exercise))
  const [output, setOutput] = useState(() => engine.snapshot())
  const [last, setLast] = useState<RepEvent | null>(null)
  const [camera, setCamera] = useState<StartedCamera | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const id = match.id
  useWakeLock(Boolean(camera))

  useEffect(() => {
    let started = false
    const overlay = canvas.current!
    const stream = new CameraSession(video.current!, {
      onFrame({ t, landmarks, width, height }) {
        const { match: room, online: connected } = current.current
        const at = serverNow()
        const active = room.startsAt > 0 && at >= room.startsAt && at < room.endsAt
        if (active && !started) {
          engine.reset()
          started = true
        }
        const next = engine.update({ t, landmarks, aspect: width / height })
        drawSkeleton(overlay, landmarks, width, height, SIGNAL_COLOR[signalFor(next.phase)])
        setOutput(next)
        if (active && next.events.length) setLast(next.events.at(-1)!)
        if (active && connected && (room.phase === 'live' || room.phase === 'countdown')) {
          for (const event of next.events) {
            if (event.type === 'rep-completed') send({ type: 'rep', id, rep: crypto.randomUUID() })
          }
        }
      },
      onError(failure) {
        engine.interrupt()
        clearSkeleton(overlay)
        setCamera(null)
        setError(failure.message)
        send({ type: 'ready', id, camera: false })
      },
    })
    session.current = stream
    const hide = () => {
      stream.stop()
      engine.interrupt()
      setCamera(null)
      setBusy(false)
      send({ type: 'ready', id, camera: false })
    }
    window.addEventListener('pagehide', hide)
    return () => {
      window.removeEventListener('pagehide', hide)
      stream.stop()
      session.current = null
    }
  }, [engine, id, send, serverNow])

  async function start(method: 'start' | 'flip') {
    const stream = session.current
    if (!stream) return
    unlockSound()
    setError('')
    setBusy(true)
    setCamera(null)
    engine.interrupt()
    clearSkeleton(canvas.current!)
    if (match.phase === 'ready') send({ type: 'ready', id, camera: false })
    try {
      const next = await stream[method]()
      if (next) setCamera(next)
    } catch (failure) {
      stream.forgetChoice()
      setError(toCameraError(failure).message)
    } finally {
      if (session.current === stream) setBusy(false)
    }
  }

  const me = match.players[match.you]
  const them = match.players[1 - match.you]
  const ready = me.ready
  const cue = trackingStatus(output, false)
  const startsIn = Math.ceil((match.startsAt - now) / 1000)
  const sinceStart = now - match.startsAt
  const note = last ? describeEvent(last) : null
  const readyLeft = Math.max(0, Math.ceil((match.readyBy - now) / 1000))

  let title = cue.title
  let hint = cue.hint
  if (!camera) {
    title = busy ? 'Starting your camera' : error ? 'Camera problem' : 'Turn on your camera'
    hint = error || (match.exercise === 'pushup'
      ? 'Put your phone on the floor. Keep your shoulders, elbows and hands in view.'
      : 'Stand side-on with your whole body in view.')
  } else if (match.phase === 'ready' && ready) {
    title = them?.ready ? 'Starting' : `Waiting for ${them?.bot ? 'Rep Bot' : them?.name ?? 'your opponent'}`
    hint = 'Hold your start position.'
  } else if (match.phase === 'ready' && output.phase !== 'setup') {
    title = 'Looking good'
    hint = 'Tap Ready when you’re in position.'
  } else if (match.phase === 'countdown') {
    title = 'Get set'
    hint = 'Start on GO. Only full reps count.'
  } else if (match.phase === 'live' && note) {
    title = note.counted ? 'Counted' : 'Not counted'
    hint = note.text
  }

  return <>
    <section className={`stage ${camera ? 'live' : ''}`} aria-label="Your camera">
      <div className={`feed ${camera?.mirrored ? 'mirrored' : ''}`}>
        <video ref={video} muted playsInline />
        <canvas ref={canvas} aria-hidden="true" />
      </div>
      {!camera && <div className="stage-cover">
        <Camera width={30} height={30} />
        <p>{match.exercise === 'pushup'
          ? 'Your camera counts your push-ups. Video stays on your phone.'
          : 'Your camera counts your squats. Video stays on your phone.'}</p>
      </div>}
      {camera && <div className={`stage-pill ${match.phase === 'live' || match.phase === 'ready' ? cue.tone : 'idle'}`}>
        <span className="dot" />{cue.title}</div>}
      {camera?.canFlip && match.phase === 'ready' && !ready && <div className="stage-tools">
        <button type="button" className="icon-btn" aria-label="Flip camera" onClick={() => void start('flip')}><Flip /></button>
      </div>}
      {match.phase === 'countdown' && startsIn > 0 && <div className="countdown-overlay" aria-live="assertive">
        <span key={startsIn}>{Math.min(3, startsIn)}</span></div>}
      {match.phase === 'live' && sinceStart >= 0 && sinceStart < 800 && <div className="countdown-overlay" style={{ background: 'transparent' }}>
        <span className="go">GO</span></div>}
    </section>
    <section className="match-panel">
      <div className="match-hint" role={error ? 'alert' : 'status'}>
        <span className="title">{title}</span>
        <span className="hint">{hint}</span>
      </div>
      {match.phase === 'ready' && <div className="actions">
        {!camera && <button type="button" className="btn primary big" disabled={busy} onClick={() => void start('start')}>
          {busy ? <><span className="spinner" /> Starting camera</> : <><Camera /> {error ? 'Try again' : 'Turn on camera'}</>}
        </button>}
        {camera && <button type="button" className={`btn big ${ready ? '' : 'accent'}`} disabled={ready || !online}
          onClick={() => send({ type: 'ready', id, camera: true })}>
          {ready ? <><Check /> Ready</> : 'I’m ready'}
        </button>}
      </div>}
      {match.phase === 'ready' && <p className="fine">Both players must be ready within {readyLeft} s.</p>}
    </section>
  </>
}
