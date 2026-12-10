import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { clearSkeleton, drawSkeleton } from '../camera/drawSkeleton'
import { toCameraError } from '../camera/errors'
import { CameraSession, type StartedCamera } from '../camera/session'
import { RepEngine } from '../engine/repEngine'
import { SIGNAL_COLOR, signalFor, trackingStatus } from '../status'
import { useWakeLock } from '../useWakeLock'
import type { Command, MatchView } from './protocol'

type Props = {
  match: MatchView
  online: boolean
  serverNow: () => number
  send: (command: Command) => void
}

export function MatchCamera({ match, online, serverNow, send }: Props) {
  const video = useRef<HTMLVideoElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const session = useRef<CameraSession | null>(null)
  const current = useRef({ match, online })
  useLayoutEffect(() => { current.current = { match, online } }, [match, online])
  const [engine] = useState(() => new RepEngine(match.exercise))
  const [output, setOutput] = useState(() => engine.snapshot())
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
        const now = serverNow()
        const active = room.startsAt > 0 && now >= room.startsAt && now < room.endsAt
        if (active && !started) {
          engine.reset()
          started = true
        }
        const next = engine.update({ t, landmarks, aspect: width / height })
        drawSkeleton(overlay, landmarks, width, height, SIGNAL_COLOR[signalFor(next.phase)])
        setOutput(next)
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

  const ready = match.players[match.you].ready
  const cue = trackingStatus(output, false)
  return <>
    <section className={`stage battle-stage ${camera ? 'live' : ''}`} aria-label="Your camera">
      <div className={`feed ${camera?.mirrored ? 'mirrored' : ''}`}>
        <video ref={video} muted playsInline />
        <canvas ref={canvas} aria-hidden="true" />
      </div>
      {!camera && <div className="placement">
        <strong>Your camera</strong>
        <p>{match.exercise === 'pushup'
          ? 'Place your phone low. Keep your shoulders, elbows, and hands in view.'
          : 'Turn side-on and keep your whole body in view.'}</p>
      </div>}
    </section>
    {error && <p role="alert">{error}</p>}
    {camera && <p className="tracking-cue"><strong>{cue.title}</strong> {cue.hint}</p>}
    <div className="battle-actions">
      {!camera && <button className="battle-primary" disabled={busy} onClick={() => void start('start')}>
        {busy ? 'Starting camera…' : 'Enable camera'}
      </button>}
      {camera && match.phase === 'ready' && <button className="battle-primary"
        disabled={ready || !online} onClick={() => send({ type: 'ready', id, camera: true })}>
        {ready ? 'Ready ✓' : 'Ready'}
      </button>}
      {camera?.canFlip && match.phase === 'ready' && !ready &&
        <button onClick={() => void start('flip')}>Flip camera</button>}
    </div>
  </>
}
