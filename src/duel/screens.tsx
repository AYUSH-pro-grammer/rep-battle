import { useState, type FormEvent } from 'react'
import type { Exercise } from '../engine/types'
import { load, save } from '../storage'
import type { DuelState, Entry } from './client'
import { MAX_NAME, type PlayerView, type RoomView } from './protocol'
import { QrCode } from './QrCode'

const NAME_KEY = 'duel-name'
const LABEL: Record<Exercise, string> = { pushup: 'push-up', squat: 'squat' }

interface LobbyProps {
  duel: DuelState
  exercise: Exercise
  /** Set when the page was opened from a duel link. */
  linkCode: string | null
  onEnter(entry: Entry): void
  onBack(): void
}

export function Lobby({ duel, exercise, linkCode, onEnter, onBack }: LobbyProps) {
  const [name, setName] = useState(() => load('localStorage', NAME_KEY) ?? '')
  const [code, setCode] = useState('')
  const busy = duel.connection === 'connecting'

  function enter(e: FormEvent, joinCode: string | null) {
    e.preventDefault()
    save('localStorage', NAME_KEY, name.trim())
    onEnter(
      joinCode ? { type: 'join', code: joinCode, name } : { type: 'create', name, exercise },
    )
  }

  return (
    <section className="lobby">
      <h1>{linkCode ? "You've been challenged" : `Start a ${LABEL[exercise]} duel`}</h1>
      <p>
        {linkCode
          ? 'Most reps when the time runs out wins.'
          : 'Your friend scans a code to join. Most reps when the time runs out wins.'}
      </p>
      <form onSubmit={(e) => enter(e, linkCode)}>
        <label>
          Your name
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={MAX_NAME}
            autoComplete="nickname"
            placeholder="Optional"
          />
        </label>
        <button type="submit" className="primary" disabled={busy}>
          {busy ? 'Connecting' : linkCode ? 'Join duel' : 'Create duel'}
        </button>
      </form>
      {duel.error && (
        <p className="problem" role="alert">
          {duel.error}
        </p>
      )}
      {!linkCode && (
        <form className="by-code" onSubmit={(e) => enter(e, code.trim())}>
          <label>
            Have a code?
            <input
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              maxLength={5}
              autoCapitalize="characters"
              autoComplete="off"
              spellCheck={false}
            />
          </label>
          <button type="submit" disabled={busy || code.trim().length < 5}>
            Join
          </button>
        </form>
      )}
      <button type="button" onClick={onBack}>
        {linkCode ? 'Practice alone instead' : 'Back'}
      </button>
    </section>
  )
}

/** The address to share, or null when only this computer could open it. */
function shareOrigin(publicOrigin: string | null): string | null {
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname)
  return local ? publicOrigin : window.location.origin
}

export function Invite({ duel, room }: { duel: DuelState; room: RoomView }) {
  const [shared, setShared] = useState(false)
  const origin = shareOrigin(duel.publicOrigin)
  const link = `${origin ?? window.location.origin}${window.location.pathname}?duel=${room.code}`

  async function share() {
    try {
      if (origin && navigator.share) await navigator.share({ title: 'Rep duel', url: link })
      else {
        await navigator.clipboard.writeText(link)
        setShared(true)
      }
    } catch {
      // Cancelled or not allowed; the code is still on screen.
    }
  }

  return (
    <div className="invite">
      {origin ? (
        <QrCode text={link} />
      ) : (
        <p className="local-only">
          Phones can't open this page yet, because it only runs on this computer. In a terminal, run{' '}
          <code>ngrok http {window.location.port}</code> and a QR code will appear here.
        </p>
      )}
      <p className="code" aria-label={`Duel code ${room.code}`}>
        {room.code}
      </p>
      <button type="button" onClick={share}>
        {shared ? 'Link copied' : origin ? 'Share link' : 'Copy link for this computer'}
      </button>
    </div>
  )
}

function playerNote(p: PlayerView, phase: RoomView['phase']): string {
  if (p.left) return 'Left'
  if (!p.connected) return 'Reconnecting'
  if (phase === 'position') return p.inPosition ? 'In position' : 'Getting set'
  if (phase === 'finished' && p.wantsRematch) return 'Wants a rematch'
  return ''
}

/** You on the left, your opponent on the right. */
export function Scoreboard({ room, myReps }: { room: RoomView; myReps: number }) {
  const me = room.players[room.you]
  const them = room.players[1 - room.you]
  return (
    <div className="board">
      {[me, them].map((p, i) => (
        <div key={i} className={p?.inPosition && room.phase === 'position' ? 'set' : ''}>
          <span className="name">{p ? (i === 0 ? `${p.name} (you)` : p.name) : 'Opponent'}</span>
          <output aria-label={i === 0 ? 'Your reps' : "Opponent's reps"}>
            {i === 0 && room.phase === 'live' ? myReps : (p?.reps ?? 0)}
          </output>
          <span className="player-note">{p ? playerNote(p, room.phase) : 'Not here yet'}</span>
        </div>
      ))}
    </div>
  )
}

export function resultTitle(room: RoomView): string {
  const them = room.players[1 - room.you]
  const myReps = room.players[room.you]?.reps ?? 0
  if (room.winner === null) return "It's a draw"
  if (room.winner !== room.you) return `${them?.name ?? 'Your opponent'} wins`
  // Without more reps, the win came from the other player giving up.
  return them?.left && them.reps >= myReps ? `You win, ${them.name} left` : 'You win'
}

export function Reviews({ room }: { room: RoomView }) {
  return (
    <div className="reviews">
      {[room.you, 1 - room.you].map((seat) => {
        const p = room.players[seat]
        if (!p) return null
        return (
          <section key={seat} className="review">
            <h2>{seat === room.you ? 'Your set' : `${p.name}'s set`}</h2>
            {p.review ? (
              <>
                <p>
                  {p.reps} counted, {p.review.notCounted} not counted
                  {p.review.averageSeconds !== null &&
                    `, ${p.review.averageSeconds.toFixed(1)} seconds per rep`}
                </p>
                {p.review.tips.length > 0 && (
                  <ul>
                    {p.review.tips.map((tip) => (
                      <li key={tip}>{tip}</li>
                    ))}
                  </ul>
                )}
              </>
            ) : (
              <p>{p.reps} counted</p>
            )}
          </section>
        )
      })}
    </div>
  )
}
