import { useEffect, useState, type FormEvent } from 'react'
import { App } from '../App'
import { QrCode } from '../duel/QrCode'
import type { Exercise } from '../engine/types'
import { MatchCamera } from './MatchCamera'
import { LEVELS, type Board, type Level, type MatchView, type Profile, type Rating } from './protocol'
import { useBattle } from './useBattle'
import './battle.css'

const EXERCISES = [
  { id: 'pushup', title: 'Push-up Battle', label: 'Push-ups', line: 'Get low. Push strong.' },
  { id: 'squat', title: 'Squat Battle', label: 'Squats', line: 'Find depth. Stand tall.' },
] as const
const exerciseTitle = (exercise: Exercise) => EXERCISES.find(({ id }) => id === exercise)!.title
const settled = (match: MatchView) => ['result', 'cancelled', 'no-contest'].includes(match.phase)
type Screen = 'Battle' | 'Games' | 'Profile'
type Connection = ReturnType<typeof useBattle>

export function BattleApp() {
  const battle = useBattle()
  const { online, profile, search, match, board, error, send, act, serverNow } = battle
  const [screen, setScreen] = useState<Screen>('Battle')
  const [exercise, setExercise] = useState<Exercise>('pushup')
  const [practice, setPractice] = useState<Exercise | null>(null)
  const [inviting, setInviting] = useState(false)
  const [inviteExercise, setInviteExercise] = useState<Exercise>('pushup')
  const [code, setCode] = useState(() => new URLSearchParams(location.search).get('battle') ?? '')
  const [now, setNow] = useState(serverNow)
  useEffect(() => {
    if (!match && !search) return
    setNow(serverNow())
    const timer = setInterval(() => setNow(serverNow()), 100)
    return () => clearInterval(timer)
  }, [Boolean(match || search), serverNow])
  const showingBoard = screen === 'Battle' && Boolean(profile) && !practice && !match && !search
  useEffect(() => {
    if (!showingBoard || !online) return
    const refresh = () => send({ type: 'board', exercise })
    refresh()
    const timer = window.setInterval(refresh, 10_000)
    return () => window.clearInterval(timer)
  }, [showingBoard, exercise, online, send])

  function leave() {
    act({ type: 'leave' })
    setScreen('Battle')
  }

  if (practice) return <App initialExercise={practice} practiceOnly onBack={() => setPractice(null)} />

  return <main className="battle-shell">
    {error && <p className="battle-alert" role="alert">{error}</p>}
    {!online && <p className="battle-alert" role="status">{match ? 'Reconnecting… The match clock keeps running.' : 'Connecting to Battle…'}</p>}
    {profile === undefined ? null : profile === null ?
      <ProfileForm online={online} onSave={(name, level) => act({ type: 'profile', name, level })} /> :
      match ? <MatchScreen battle={battle} match={match} now={now} onLeave={leave} /> :
      search ? <section className="battle-card search-card">
        <p className="eyebrow">{exerciseTitle(search.exercise)}</p>
        <h1>Finding a match</h1>
        <output className="battle-clock" aria-label="Elapsed search time">{elapsed(Math.max(0, now - search.since))}</output>
        <p role="status">Active range · {search.range === 'any' ? 'Any rating' : `±${search.range} Elo`}</p>
        {now - search.since >= 30_000 && <div className="range-actions">
          <button disabled={!online} onClick={() => act({ type: 'range', range: 100 })}>Keep ±100</button>
          <button disabled={!online} onClick={() => act({ type: 'range', range: 500 })}>Widen to ±500</button>
          <button disabled={!online} onClick={() => act({ type: 'range', range: 'any' })}>Any rating</button>
        </div>}
        <button disabled={!online} onClick={leave}>Cancel</button>
      </section> : <>
        {screen === 'Battle' && <>
          <header className="battle-heading"><p className="eyebrow">{profile.name} · {profile.level}</p>
            <h1>Battle</h1><p>One opponent. 30 seconds.</p>
          </header>
          <Leaderboard board={board} exercise={exercise} select={setExercise} />
          <div className="exercise-grid">{EXERCISES.map((item) => <article className={`battle-card exercise-card ${item.id}`} key={item.id}>
            <div className="exercise-intro"><div><h2>{item.title}</h2><p>{item.line}</p></div><ExerciseArt exercise={item.id} /></div>
            <RatingLabel rating={profile.ratings[item.id]} />
            <div className="battle-actions">
              <button className="battle-primary" disabled={!online} onClick={() => act({ type: 'queue', exercise: item.id })}>Find match</button>
              <button onClick={() => setPractice(item.id)}>Practice</button>
            </div>
          </article>)}</div>
          <section className="battle-card private-card">
            <div className="private-header"><div><h2>Private match</h2><p>Play a friend · Unranked</p></div>
              <button aria-expanded={inviting || Boolean(code)} onClick={() => {
                if (code) {
                  setCode('')
                  history.replaceState(null, '', location.pathname)
                }
                setInviting(!(inviting || code))
              }}>{inviting || code ? 'Close' : 'Invite or join'}</button>
            </div>
            {(inviting || code) && <div className="private-tools">
              <ExerciseToggle exercise={inviteExercise} select={setInviteExercise} />
              <button disabled={!online} onClick={() => act({ type: 'invite', exercise: inviteExercise })}>Create invite</button>
              <form onSubmit={(event) => { event.preventDefault(); act({ type: 'join', code }) }}>
                <label htmlFor="invite-code">Invite code</label>
                <div className="battle-actions"><input id="invite-code" maxLength={6} value={code} onChange={(e) => {
                  if (code && !inviting) setInviting(true)
                  setCode(e.target.value.toUpperCase())
                }} />
                  <button className="battle-primary" disabled={!online || code.trim().length !== 6}>Join</button></div>
              </form>
            </div>}
          </section>
        </>}
        {screen === 'Games' && <>
          <header className="battle-heading"><h1>Games</h1></header>
          <section className="arcade"><h2>Cardio Arcade</h2>
            <div className="arcade-grid">
              <article><span className="arcade-icon" aria-hidden="true">↗</span><h3>Step Dash</h3><p>Quick feet set the pace.</p><small>Coming soon</small></article>
              <article><span className="arcade-icon" aria-hidden="true">✳</span><h3>Reach Rush</h3><p>Reach to hit targets.</p><small>Coming soon</small></article>
            </div>
          </section>
        </>}
        {screen === 'Profile' && <SavedProfile profile={profile} />}
        <nav className="battle-nav" aria-label="Main navigation">
          {(['Battle', 'Games', 'Profile'] as const).map((page, index) => <button key={page}
            aria-current={screen === page ? 'page' : undefined} onClick={() => setScreen(page)}>
            <span aria-hidden="true">{['◇', '▤', '◉'][index]}</span>{page}
          </button>)}
        </nav>
      </>}
  </main>
}

function Leaderboard({ board, exercise, select }: {
  board: Board | null; exercise: Exercise; select: (exercise: Exercise) => void
}) {
  const [expanded, setExpanded] = useState(false)
  const current = board?.exercise === exercise ? board : null
  return <section className="battle-card home-rank" aria-label="Leaderboard">
    <h2>Leaderboard</h2>
    <ExerciseToggle exercise={exercise} select={select} />
    {current ? <>
      <div className="rank-summary"><span>Your rank</span><strong>{current.yours ? '#' + current.yours.rank : 'Unranked'}</strong></div>
      {current.rows.length === 0 ? <p>Complete a ranked match to join the leaderboard.</p> :
        <div>
          <table className="rank-table">
            <thead><tr><th>Rank</th><th>Name</th><th>Elo</th><th>Played</th></tr></thead>
            <tbody>{(expanded ? current.rows : current.rows.slice(0, 3)).map(row => <tr key={row.rank}><td>{row.rank}</td><th scope="row">{row.name}
              {current.yours?.rank === row.rank && ' (you)'}</th><td>{row.elo}</td><td>{row.matches}</td></tr>)}</tbody>
          </table>
          {current.yours && current.yours.rank > current.rows.length && <p className="your-rank">Your rank · #{current.yours.rank} · {current.yours.elo} Elo · {current.yours.matches} played</p>}
          {current.rows.length > 3 && <button type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
            {expanded ? 'Show top three' : 'Show more standings'}
          </button>}
        </div>}
    </> : <p role="status">Loading rankings…</p>}
  </section>
}

function SavedProfile({ profile }: { profile: Profile }) {
  const level = LEVELS.find(([name]) => name === profile.level)!
  return <>
    <header className="battle-heading"><h1>Profile</h1><p>{profile.name}</p></header>
    <section className="battle-card saved-level">
      <p>Training level</p><h2>{level[0]} / {level[1]}</h2><p>{level[2]}</p>
    </section>
  </>
}

function ProfileForm({ online, onSave }: {
  online: boolean; onSave: (name: string, level: Level) => void
}) {
  const [name, setName] = useState('')
  const [level, setLevel] = useState<Level>('Starter')
  function submit(event: FormEvent) {
    event.preventDefault()
    if (name.trim()) onSave(name.trim(), level)
  }
  return <>
    <header className="battle-heading"><h1>Set up your profile</h1><p>Your name and training level are saved once.</p></header>
    <form className="profile-form" onSubmit={submit}>
      <label htmlFor="display-name">Display name</label>
      <input id="display-name" required maxLength={16} value={name} onChange={(e) => setName(e.target.value)} autoComplete="nickname" />
      <fieldset><legend>Training level</legend>
        {LEVELS.map(([value, experience, description]) => <label key={value}>
          <input type="radio" name="level" value={value} checked={value === level} onChange={() => setLevel(value)} />
          <span><strong>{value} / {experience}</strong><small>{description}</small></span>
        </label>)}
      </fieldset>
      <button className="battle-primary" disabled={!online || !name.trim()}>
        Enter Battle
      </button>
    </form>
  </>
}

function RatingLabel({ rating }: { rating: Rating }) {
  return <div className="exercise-rating">
    <strong>{rating.matches ? `${rating.elo} Elo` : 'Unranked · 500 starting Elo'}</strong>
    <span>{rating.matches} {rating.matches === 1 ? 'match' : 'matches'}</span>
  </div>
}

function ExerciseToggle({ exercise, select }: { exercise: Exercise; select: (exercise: Exercise) => void }) {
  return <div className="battle-toggle" role="group" aria-label="Exercise">
    {EXERCISES.map(({ id, label }) => <button key={id} type="button" aria-pressed={exercise === id} onClick={() => select(id)}>{label}</button>)}
  </div>
}

const elapsed = (ms: number) => {
  const seconds = Math.floor(ms / 1000)
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

function MatchScreen({ battle, match, now, onLeave }: { battle: Connection; match: MatchView; now: number; onLeave: () => void }) {
  const { online, send, act, serverNow } = battle
  const { players, phase, you } = match
  const left = (deadline: number) => Math.max(0, Math.ceil((deadline - now) / 1000))
  const mismatch = players.length === 2 && Math.abs(players[0].elo - players[1].elo) > 100
  const invite = `${location.origin}${location.pathname}?battle=${match.code}`
  const [copied, setCopied] = useState(false)
  const terminal = settled(match)
  return <>
    <header className="battle-heading match-heading">
      <p className="eyebrow">{match.ranked ? 'Ranked match' : 'Private match · Unranked'}</p>
      <h1>{exerciseTitle(match.exercise)}</h1>
    </header>
    {phase === 'waiting' ? <section className="battle-card invite-card">
      <h2>Waiting for your friend</h2><p>Share this invite code</p>
      <strong className="battle-clock">{match.code}</strong><QrCode text={invite} />
      <a href={invite}>{invite}</a>
      <button onClick={async () => { try { await navigator.clipboard.writeText(invite); setCopied(true) } catch { setCopied(false) } }}>
        {copied ? 'Link copied' : 'Copy invite link'}
      </button>
    </section> : <>
      {!terminal && <section className="battle-match-clock" aria-label="Match time">
        <p>{phase === 'ready' ? 'Ready time left' : phase === 'countdown' ? 'Get set' : 'Time left'}</p>
        <output className="battle-clock">{phase === 'ready' ? left(match.readyBy) :
          phase === 'countdown' ? Math.max(1, left(match.startsAt)) : elapsed(left(match.endsAt) * 1000)}</output>
      </section>}
      {terminal && <section className="battle-card result-card" role="status">
        <h2>{phase === 'cancelled' ? 'Match cancelled' : phase === 'no-contest' ? 'No contest' :
          match.winner === null ? 'Draw' : match.winner === you ? 'You won' : 'Opponent won'}</h2>
        {match.reason && <p>{match.reason}</p>}
      </section>}
      {mismatch && phase === 'ready' && <p className="battle-alert">Large rating mismatch · {Math.abs(players[0].elo - players[1].elo)} Elo apart</p>}
      <div className="match-scores">{players.map((player, i) => {
        const next = match.ratings[i] ?? player.elo
        return <article className="battle-card" key={i}>
          <strong>{player.name}{i === you ? ' (you)' : ''}</strong>
          <output aria-label={`${player.name} score`}>{player.score}</output>
          <p>{terminal && match.ranked ? `${player.elo} → ${next} Elo (${next >= player.elo ? '+' : ''}${next - player.elo})` :
            match.ranked ? `${player.elo} Elo` : 'Unranked'}</p>
          {!terminal && <small>{!player.connected ? 'Reconnecting…' : player.ready ? 'Ready' : 'Getting ready'}</small>}
        </article>
      })}</div>
      {!terminal && <MatchCamera key={match.id} {...{ match, online, send, serverNow }} />}
    </>}
    <div className="battle-actions">
      <button disabled={!online} onClick={onLeave}>{terminal ? 'Back to Battle' : 'Leave match'}</button>
      {terminal && <button className="battle-primary" disabled={!online}
        onClick={() => act({ type: 'queue', exercise: match.exercise })}>Find another match</button>}
    </div>
  </>
}

function ExerciseArt({ exercise }: { exercise: Exercise }) {
  return <svg className="exercise-art" viewBox="0 0 96 64" aria-hidden="true">
    <path d="M5 57h86" className="art-floor" />
    {exercise === 'pushup' ? <>
      <circle cx="19" cy="18" r="6" /><path d="m27 27 5 13-8 15m3-28 25 8 23 13 11 7M52 35l22 20h9" />
    </> : <>
      <circle cx="54" cy="9" r="6" /><path d="m49 19-13 22 27 2-10 13h12M48 22l17 9 15-3M36 41l13 5-8 10h10" />
    </>}
  </svg>
}
