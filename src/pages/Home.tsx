import { useEffect, useState, type FormEvent } from 'react'
import type { Me, RecordSummary } from '../account/types'
import { getRecords } from '../app/api'
import { getFriends } from '../social/api'
import { Avatar } from '../app/Avatar'
import { ArrowRight, Flame, Robot, Trophy, Users } from '../app/icons'
import { Link } from '../app/router'
import type { Battle } from '../battle/useBattle'
import type { Board, Range } from '../battle/protocol'
import type { Exercise } from '../engine/types'

export const EXERCISES: { id: Exercise; label: string; one: string }[] = [
  { id: 'pushup', label: 'Push-ups', one: 'push-up' },
  { id: 'squat', label: 'Squats', one: 'squat' },
]
export const exerciseLabel = (exercise: Exercise) => EXERCISES.find((e) => e.id === exercise)!.label
const RANGES: { value: Range; label: string }[] = [
  { value: 100, label: 'Close' }, { value: 500, label: 'Wider' }, { value: 'any', label: 'Anyone' },
]
export const rangeText = (range: Range) => (range === 'any' ? 'any rating' : `within ${range} Elo`)

type Props = {
  me: Me
  battle: Battle
  exercise: Exercise
  setExercise: (exercise: Exercise) => void
  range: Range
  setRange: (range: Range) => void
}

export function Home({ me, battle, exercise, setExercise, range, setRange }: Props) {
  const first = me.name?.split(' ')[0] ?? 'there'
  const [waiting, setWaiting] = useState(0)
  useEffect(() => {
    let live = true
    getFriends().then((f) => live && setWaiting(f.incoming.length + f.invites.length)).catch(() => {})
    return () => { live = false }
  }, [battle.social])
  const pending = waiting + battle.invites.length
  return <main className="page">
    <header className="page-head">
      <div className="text">
        <span className="eyebrow">Hi, {first}</span>
        <h1 className="page-title">Ready to battle?</h1>
      </div>
      <div className="row head-actions">
        <Link to="/friends" className="btn friends-link">
          <Users /> Friends{pending > 0 && <span className="count-dot" aria-label={`${pending} waiting`}>{pending}</span>}
        </Link>
        <Link to="/profile" className="mobile-only" aria-label="Your profile">
          <Avatar name={me.name} avatar={me.avatar} color={me.color} size={44} />
        </Link>
      </div>
    </header>
    <div className="home-grid">
      <div className="col stack" style={{ gap: 16 }}>
        <RankedCard {...{ me, battle, exercise, setExercise, range, setRange }} />
        <FriendCard battle={battle} exercise={exercise} />
      </div>
      <div className="col stack" style={{ gap: 16 }}>
        <TodayCard />
        <Leaderboard battle={battle} />
      </div>
    </div>
  </main>
}

function RankedCard({ me, battle, exercise, setExercise, range, setRange }: Props) {
  const profile = battle.profile ?? me
  const rating = profile.ratings[exercise]
  const ready = battle.online && battle.profile
  return <section className="ranked" aria-label="Ranked battle">
    <div className="row" style={{ justifyContent: 'space-between' }}>
      <span className="eyebrow">Ranked battle</span>
      <span className="badge dark" style={{ background: 'rgb(255 255 255 / 10%)' }}>30 seconds</span>
    </div>
    <h2>One opponent. Most clean reps wins.</h2>
    <div className="segmented dark" role="group" aria-label="Exercise">
      {EXERCISES.map((e) => <button key={e.id} type="button" aria-pressed={exercise === e.id}
        onClick={() => setExercise(e.id)}>{e.label}</button>)}
    </div>
    <div className="ranked-rating">
      <div className="stack" style={{ gap: 4 }}>
        <span className="eyebrow">Your {EXERCISES.find((e) => e.id === exercise)!.one} rating</span>
        <span className="big-number">{rating.elo}</span>
        <span className="muted small">{rating.matches
          ? `${rating.matches} ranked ${rating.matches === 1 ? 'match' : 'matches'}`
          : 'Unranked until your first match'}</span>
      </div>
      {me.level && <span className="badge" style={{ background: 'rgb(255 255 255 / 10%)', color: '#fff' }}>{me.level}</span>}
    </div>
    <div className="range-field small">
      <span id="range-label">Who you can face</span>
      <div className="segmented dark" role="group" aria-labelledby="range-label">
        {RANGES.map((r) => <button key={r.label} type="button" aria-pressed={range === r.value}
          onClick={() => setRange(r.value)} title={r.value === 'any' ? 'Any rating' : `Within ${r.value} Elo`}>{r.label}</button>)}
      </div>
    </div>
    <button type="button" className="btn accent big block" disabled={!ready}
      onClick={() => battle.act({ type: 'queue', exercise, range })}>
      {ready ? 'Find a match' : <><span className="spinner" /> Connecting</>}
    </button>
    <button type="button" className="btn ghost ghost-light small" disabled={!ready}
      onClick={() => battle.act({ type: 'bot', exercise })}>
      <Robot /> Warm up against Rep Bot
    </button>
  </section>
}

function FriendCard({ battle, exercise }: { battle: Battle; exercise: Exercise }) {
  const fromLink = new URLSearchParams(location.search).get('battle')?.toUpperCase().slice(0, 6) ?? ''
  const [code, setCode] = useState(fromLink)
  const ready = battle.online && Boolean(battle.profile)
  function join(event: FormEvent) {
    event.preventDefault()
    battle.act({ type: 'join', code })
  }
  return <section className="card friend" aria-label="Play a friend">
    <div className="card-head" style={{ marginBottom: 0 }}>
      <div className="stack" style={{ gap: 2 }}>
        <h2 className="card-title">Play a friend</h2>
        <p className="muted small">Unranked. Send a code or a link.</p>
      </div>
      <span className="icon-btn" aria-hidden="true" style={{ borderColor: 'transparent', background: 'var(--surface-2)' }}><Users /></span>
    </div>
    {fromLink && <p className="note good">You were invited with code {fromLink}. Tap Join to accept.</p>}
    <button type="button" className="btn primary block" disabled={!ready}
      onClick={() => battle.act({ type: 'invite', exercise })}>
      Create a {EXERCISES.find((e) => e.id === exercise)!.one} invite
    </button>
    <form className="join-row" onSubmit={join}>
      <input className="input code" aria-label="Invite code" placeholder="Code" maxLength={6} value={code}
        autoComplete="off" autoCapitalize="characters" spellCheck={false}
        onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^0-9A-F]/g, ''))} />
      <button className="btn" disabled={!ready || code.length !== 6}>Join</button>
    </form>
  </section>
}

function TodayCard() {
  const [records, setRecords] = useState<RecordSummary | null>(null)
  useEffect(() => {
    let live = true
    getRecords('pushup').then((r) => live && setRecords(r)).catch(() => {})
    return () => { live = false }
  }, [])
  return <section className="card today" aria-label="Your push-ups">
    <div className="records-head">
      <h2 className="card-title">Your push-ups</h2>
      {records && records.streak > 1 && <span className="badge"><Flame /> {records.streak} days</span>}
    </div>
    <div className="trio">
      <Stat label="Today" value={records?.today} />
      <Stat label="Best set" value={records?.best?.reps} />
      <Stat label="All time" value={records?.total} />
    </div>
    <Link to="/train" className="btn block">Train push-ups <ArrowRight /></Link>
  </section>
}

export function Stat({ label, value, suffix }: { label: string; value: number | string | null | undefined; suffix?: string }) {
  return <div className="stat">
    <span className="label">{label}</span>
    <span className="value">{value ?? '–'}{suffix && value != null && <small>{suffix}</small>}</span>
  </div>
}

function Leaderboard({ battle }: { battle: Battle }) {
  const [exercise, setExercise] = useState<Exercise>('pushup')
  const [expanded, setExpanded] = useState(false)
  const { online, send } = battle
  const ready = online && Boolean(battle.profile)
  useEffect(() => {
    if (!ready) return
    const refresh = () => send({ type: 'board', exercise })
    refresh()
    const timer = window.setInterval(refresh, 10_000)
    return () => window.clearInterval(timer)
  }, [ready, exercise, send])
  const board: Board | null = battle.board?.exercise === exercise ? battle.board : null
  const rows = board ? (expanded ? board.rows : board.rows.slice(0, 5)) : []
  const mine = board?.yours
  return <section className="card" aria-label="Leaderboard">
    <div className="card-head">
      <h2 className="card-title">Leaderboard</h2>
      <div className="segmented" role="group" aria-label="Leaderboard exercise" style={{ padding: 3 }}>
        {EXERCISES.map((e) => <button key={e.id} type="button" aria-pressed={exercise === e.id}
          style={{ minHeight: 32, fontSize: '0.8125rem' }} onClick={() => setExercise(e.id)}>{e.label}</button>)}
      </div>
    </div>
    {!board ? <p className="muted small" role="status">Loading rankings…</p>
      : board.rows.length === 0 ? <div className="empty"><Trophy /><span>No ranked {EXERCISES.find((e) => e.id === exercise)!.one} matches yet. Win one to take the top spot.</span></div>
      : <>
        <div className="board-list">
          {rows.map((row) => <div key={row.rank} className={`board-row ${mine?.rank === row.rank ? 'you' : ''}`}>
            <span className="rank">{row.rank}</span>
            <Avatar name={row.name} avatar={row.avatar} color={row.color} size={34} />
            <span className="who"><span>{row.name}{mine?.rank === row.rank && ' (you)'}</span>
              <span>{row.matches} {row.matches === 1 ? 'match' : 'matches'}{row.best ? ` · best ${row.best} reps` : ''}</span></span>
            <span className="elo">{row.elo}</span>
          </div>)}
        </div>
        {mine && !rows.some((r) => r.rank === mine.rank) && <p className="small muted" style={{ marginTop: 10 }}>
          You are #{mine.rank} with {mine.elo} Elo.</p>}
        {!mine && <p className="small muted" style={{ marginTop: 10 }}>Finish a ranked match to get on the board.</p>}
        {board.rows.length > 5 && <button type="button" className="btn ghost small block" style={{ marginTop: 8 }}
          onClick={() => setExpanded(!expanded)}>{expanded ? 'Show top five' : `Show all ${board.rows.length}`}</button>}
      </>}
  </section>
}
