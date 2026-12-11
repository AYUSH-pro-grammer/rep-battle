import { useState } from 'react'
import { Avatar } from '../app/Avatar'
import { ArrowLeft, Check, Users } from '../app/icons'
import { Link, navigate } from '../app/router'
import type { Battle } from '../battle/useBattle'
import type { Exercise } from '../engine/types'
import { EXERCISES } from '../pages/Home'
import { createChallenge, getFriends } from './api'
import { useSocial } from './Friends'
import { CHALLENGE_DEFAULTS, challengeTerms, DURATIONS, MAX_FRIENDS_PER_CHALLENGE, TARGETS, validZone, ZONES, zoneName } from './shared'

const browserZone = () => {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone } catch { return '' }
}

export function NewChallenge({ battle }: { battle: Battle }) {
  const { data } = useSocial(getFriends, battle)
  const preset = new URLSearchParams(location.search).get('with')
  const [picked, setPicked] = useState<string[]>(preset ? [preset] : [])
  const [exercise, setExercise] = useState<Exercise>(CHALLENGE_DEFAULTS.exercise)
  const [target, setTarget] = useState(CHALLENGE_DEFAULTS.target)
  const [days, setDays] = useState(CHALLENGE_DEFAULTS.days)
  const [tz, setTz] = useState(CHALLENGE_DEFAULTS.tz)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const mine = browserZone()
  const zones = validZone(mine) && !ZONES.includes(mine) ? [mine, ...ZONES] : ZONES
  const toggle = (id: string) => setPicked((all) => (all.includes(id) ? all.filter((x) => x !== id) : [...all, id]))

  async function create() {
    setBusy(true)
    setProblem('')
    try {
      const c = await createChallenge({ friends: picked, exercise, target, days, tz })
      navigate(`/challenges/${c.id}`)
    } catch (e) {
      setProblem((e as Error).message)
      setBusy(false)
    }
  }

  return <main className="page social">
    <Link to="/friends" className="back-link"><ArrowLeft /> Friends</Link>
    <header className="page-head">
      <div className="text">
        <span className="eyebrow">Group challenge</span>
        <h1 className="page-title">Create challenge</h1>
        <p className="muted">Everyone sees these terms before they join.</p>
      </div>
    </header>
    <div className="stack" style={{ gap: 16 }}>
      <section className="card stack" aria-label="Friends">
        <h2 className="card-title">Who’s in</h2>
        {!data ? <p className="muted small">Loading your friends…</p>
          : data.friends.length === 0 ? <div className="empty"><Users /><span>Add a friend first, then invite them here.</span>
            <Link to="/friends?add" className="btn small">Add friend</Link></div>
          : <div className="pick-friends">{data.friends.map((f) => <button key={f.id} type="button" className="pick-friend"
            aria-pressed={picked.includes(f.id)} onClick={() => toggle(f.id)}>
            <Avatar name={f.name} avatar={f.avatar} color={f.color} size={36} />
            <span className="ellipsis">{f.name}</span>
            <span className="tick" aria-hidden="true">{picked.includes(f.id) && <Check />}</span>
          </button>)}</div>}
      </section>

      <section className="card stack" aria-label="The deal">
        <h2 className="card-title">The deal</h2>
        <div className="field">
          <span className="label" id="c-ex">Exercise</span>
          <div className="segmented" role="group" aria-labelledby="c-ex">
            {EXERCISES.map((e) => <button key={e.id} type="button" aria-pressed={exercise === e.id} onClick={() => setExercise(e.id)}>{e.label}</button>)}
          </div>
        </div>
        <div className="field">
          <span className="label" id="c-target">Reps a day</span>
          <div className="chips" role="group" aria-labelledby="c-target">
            {TARGETS.map((n) => <button key={n} type="button" className="chip" aria-pressed={target === n} onClick={() => setTarget(n)}>{n}</button>)}
          </div>
        </div>
        <div className="field">
          <span className="label" id="c-days">How many days</span>
          <div className="chips" role="group" aria-labelledby="c-days">
            {DURATIONS.map((n) => <button key={n} type="button" className="chip" aria-pressed={days === n} onClick={() => setDays(n)}>{n} days</button>)}
          </div>
        </div>
        <label className="field">
          <span className="label">Each day ends at midnight in</span>
          <select className="input" value={tz} onChange={(e) => setTz(e.target.value)}>
            {zones.map((z) => <option key={z} value={z}>{zoneName(z)}{z === mine ? ' (yours)' : ''}</option>)}
          </select>
        </label>
      </section>

      <section className="card stack terms-card" aria-label="Preview">
        <span className="eyebrow">What everyone agrees to</span>
        <ul className="terms">{challengeTerms({ exercise, target, days, tz }).map((line) => <li key={line}>{line}</li>)}</ul>
      </section>
      {problem && <p className="note bad" role="alert">{problem}</p>}
      <button type="button" className="btn primary big block" disabled={busy || picked.length === 0 || picked.length > MAX_FRIENDS_PER_CHALLENGE}
        onClick={() => void create()}>
        {picked.length === 0 ? 'Pick at least one friend' : `Send to ${picked.length} ${picked.length === 1 ? 'friend' : 'friends'}`}
      </button>
    </div>
  </main>
}
