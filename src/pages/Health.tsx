import { useEffect, useState, type FormEvent } from 'react'
import {
  bmi, bmiZone, EFFORT, GAMES, formatHeight, formatKcal, formatWeight, GOAL_MAX, kcalPerMinute, repsKcal, restingKcal,
  SEXES, type Activity, type Goals, type HealthSummary,
} from '../account/health'
import type { Me } from '../account/types'
import { api, getHealth, type UserReply } from '../app/api'
import { Flame, Heart, Info, Pencil } from '../app/icons'
import { Link } from '../app/router'
import { BodyFields, bodyFrom, draftFrom } from '../health/BodyForm'

type Props = { me: Me; onUser: (user: Me) => void; onToast: (text: string) => void }

const ACTIVITIES: Activity[] = ['pushup', 'squat', ...GAMES]

export function Health({ me, onUser, onToast }: Props) {
  const [health, setHealth] = useState<HealthSummary | null>(null)
  const [failed, setFailed] = useState(false)
  const weight = me.body?.weightKg ?? null
  useEffect(() => {
    let current = true
    getHealth().then((h) => current && setHealth(h)).catch(() => current && setFailed(true))
    return () => { current = false }
  }, [weight])

  async function save(changes: Record<string, unknown>, done: string) {
    const { user } = await api<UserReply>('/api/profile', changes)
    if (user) onUser(user)
    onToast(done)
  }

  return <main className="page">
    <header className="page-head">
      <div className="text">
        <span className="eyebrow">Health</span>
        <h1 className="page-title">Your health zone</h1>
        <p className="lede">Calories, daily goals and body details. Every number here is an estimate, and you can see how it’s worked out.</p>
      </div>
    </header>
    {failed && !health && <p className="form-error" role="alert">Couldn’t load your health summary. Check your connection.</p>}
    <div className="health-grid">
      <Today me={me} health={health} />
      <GoalsCard me={me} health={health} onSave={(goals) => save({ goals }, 'Goals saved')} />
      <Week health={health} />
      <BodyCard me={me} onSave={(body) => save({ body }, 'Details saved')} />
      <HowItWorks me={me} />
    </div>
  </main>
}

function Today({ me, health }: { me: Me; health: HealthSummary | null }) {
  const total = health?.today.total ?? 0
  const share = Math.min(1, me.goals.kcal ? total / me.goals.kcal : 0)
  const r = 52
  const length = 2 * Math.PI * r
  return <section className="card ranked kcal-hero" aria-label="Calories today">
    <div className="kcal-ring">
      <svg viewBox="0 0 120 120" aria-hidden="true">
        <circle cx="60" cy="60" r={r} className="track" />
        <circle cx="60" cy="60" r={r} className="fill" strokeDasharray={length} strokeDashoffset={length * (1 - share)} />
      </svg>
      <div className="kcal-ring-text">
        <Flame />
        <span className="num big">{health ? formatKcal(total) : '–'}</span>
        <span className="small">of {me.goals.kcal} kcal</span>
      </div>
    </div>
    <div className="stack" style={{ gap: 12, flex: 1, minWidth: 0 }}>
      <div>
        <span className="eyebrow">Burned today, about</span>
        <h2>{health ? `${formatKcal(total)} kcal` : 'Loading…'}</h2>
      </div>
      <ul className="kcal-list">
        {ACTIVITIES.map((a) => {
          const kcal = health?.today.kcal[a] ?? 0
          const detail = a === 'pushup' || a === 'squat' ? `${health?.today.reps[a] ?? 0} reps` : kcal ? 'camera play' : 'not played'
          return <li key={a} className={kcal ? '' : 'none'}>
            <span>{EFFORT[a].label}</span>
            <span className="muted small">{detail}</span>
            <span className="num">{formatKcal(kcal)} kcal</span>
          </li>
        })}
      </ul>
      {health && !health.weightKnown && <p className="small on-dark-muted">
        Worked out for 70 kg, since you haven’t added your weight.</p>}
    </div>
  </section>
}

function GoalsCard({ me, health, onSave }: { me: Me; health: HealthSummary | null; onSave: (goals: Goals) => Promise<void> }) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState({ pushup: '', squat: '', kcal: '' })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  function start() {
    setDraft({ pushup: String(me.goals.pushup), squat: String(me.goals.squat), kcal: String(me.goals.kcal) })
    setError('')
    setEditing(true)
  }
  async function submit(event: FormEvent) {
    event.preventDefault()
    const goals = { pushup: Number(draft.pushup), squat: Number(draft.squat), kcal: Number(draft.kcal) }
    for (const key of ['pushup', 'squat', 'kcal'] as const) {
      if (!Number.isInteger(goals[key]) || goals[key] < 0 || goals[key] > GOAL_MAX[key]) {
        return setError(`Use whole numbers: up to ${GOAL_MAX.pushup} reps and ${GOAL_MAX.kcal} kcal.`)
      }
    }
    setBusy(true)
    try {
      await onSave(goals)
      setEditing(false)
    } catch (failure) {
      setError((failure as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const rows = [
    { key: 'pushup', label: 'Push-ups', done: health?.today.reps.pushup ?? 0, goal: me.goals.pushup, unit: '' },
    { key: 'squat', label: 'Squats', done: health?.today.reps.squat ?? 0, goal: me.goals.squat, unit: '' },
    { key: 'kcal', label: 'Calories', done: Math.round(health?.today.total ?? 0), goal: me.goals.kcal, unit: ' kcal' },
  ]
  return <section className="card stack" aria-label="Daily goals" style={{ gap: 16 }}>
    <div className="records-head">
      <h2 className="card-title">Daily goals</h2>
      {!editing && <button type="button" className="btn tiny" onClick={start}><Pencil /> Edit</button>}
    </div>
    {editing ? <form className="stack" onSubmit={submit} style={{ gap: 12 }}>
      <div className="goal-fields">
        {([['pushup', 'Push-ups', 'reps'], ['squat', 'Squats', 'reps'], ['kcal', 'Calories', 'kcal']] as const).map(([key, label, unit]) =>
          <label key={key} className="field">
            <span>{label}</span>
            <span className="unit-input">
              <input className="input" inputMode="numeric" value={draft[key]}
                onChange={(e) => setDraft({ ...draft, [key]: e.target.value })} />
              <span className="unit">{unit}</span>
            </span>
          </label>)}
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="row" style={{ gap: 8 }}>
        <button className="btn primary small" disabled={busy}>{busy ? <span className="spinner" /> : 'Save goals'}</button>
        <button type="button" className="btn ghost small" onClick={() => setEditing(false)}>Cancel</button>
      </div>
    </form> : <div className="stack" style={{ gap: 14 }}>
      {rows.map((row) => {
        const share = row.goal ? Math.min(1, row.done / row.goal) : 0
        const reached = row.goal > 0 && row.done >= row.goal
        return <div key={row.key} className="goal-row">
          <div className="goal-text">
            <span>{row.label}</span>
            <span className="num muted small">{row.done} / {row.goal}{row.unit}{reached && ' · done'}</span>
          </div>
          <div className={`meter ${reached ? 'done' : ''}`} role="progressbar" aria-label={`${row.label} goal`}
            aria-valuemin={0} aria-valuemax={row.goal} aria-valuenow={Math.min(row.done, row.goal)}>
            <span style={{ width: `${share * 100}%` }} />
          </div>
        </div>
      })}
      <p className="tiny faint">Battle and training reps both count. Goals reset at midnight.</p>
    </div>}
  </section>
}

function Week({ health }: { health: HealthSummary | null }) {
  const days = health?.week ?? Array.from({ length: 7 }, (_, i) => ({ day: i, kcal: 0 }))
  const most = Math.max(1, ...days.map((d) => d.kcal))
  const offset = new Date().getTimezoneOffset() * 60_000
  const weekday = (day: number) => new Date(day * 86_400_000 + offset + 12 * 3_600_000).toLocaleDateString(undefined, { weekday: 'narrow' })
  const week = days.reduce((sum, d) => sum + d.kcal, 0)
  const today = days.at(-1)?.day
  return <section className="card stack" aria-label="Calories this week" style={{ gap: 18 }}>
    <div className="records-head">
      <h2 className="card-title">This week</h2>
      <span className="badge"><Flame /> {formatKcal(week)} kcal</span>
    </div>
    <div className="week kcal-week" aria-label="Calories in the last seven days">
      {days.map((d) => <div key={d.day} className={`bar ${d.kcal ? 'on' : ''} ${d.day === today ? 'today' : ''}`}
        title={`${formatKcal(d.kcal)} kcal`}>
        <small className="amount num">{health && d.kcal ? formatKcal(d.kcal) : ''}</small>
        <span className="fill" style={{ height: `${Math.max(6, (d.kcal / most) * 80)}px` }} />
        <span>{health ? weekday(d.day) : ''}</span>
      </div>)}
    </div>
    <div className="trio quad">
      {GAMES.map((game) => <div key={game} className="stat"><span className="label">{EFFORT[game].label}</span>
        <span className="value">{health ? formatKcal(health.games[game].average) : '–'}<small> kcal avg</small></span></div>)}
      <div className="stat"><span className="label">All time</span>
        <span className="value">{health ? formatKcal(health.allTime) : '–'}<small> kcal</small></span></div>
    </div>
    <p className="tiny faint">Game averages are per camera game played. <Link to="/games">Play a cardio game</Link></p>
  </section>
}

function BodyCard({ me, onSave }: { me: Me; onSave: (body: unknown) => Promise<void> }) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(() => draftFrom(me.body))
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const body = me.body
  const value = bmi(body)
  const resting = restingKcal(body)
  const adult = !body?.age || body.age >= 18
  async function submit(event: FormEvent) {
    event.preventDefault()
    const result = bodyFrom(draft)
    if (typeof result === 'string') return setError(result)
    setBusy(true)
    try {
      await onSave(result)
      setEditing(false)
    } catch (failure) {
      setError((failure as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const details = [
    ['Weight', body ? formatWeight(body) : null],
    ['Height', body ? formatHeight(body) : null],
    ['Age', body?.age ? `${body.age}` : null],
    ['Gender', body?.sex ? SEXES.find(([id]) => id === body.sex)![1] : null],
  ] as const
  return <section className="card stack body-card" aria-label="Body and BMI" style={{ gap: 16 }}>
    <div className="records-head">
      <h2 className="card-title">Body and BMI</h2>
      {!editing && <button type="button" className="btn tiny" onClick={() => { setDraft(draftFrom(me.body)); setError(''); setEditing(true) }}>
        <Pencil /> {body ? 'Edit' : 'Add details'}</button>}
    </div>
    {editing ? <form className="stack" onSubmit={submit} style={{ gap: 14 }}>
      <BodyFields draft={draft} onChange={(d) => { setError(''); setDraft(d) }} />
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="row" style={{ gap: 8 }}>
        <button className="btn primary small" disabled={busy}>{busy ? <span className="spinner" /> : 'Save details'}</button>
        <button type="button" className="btn ghost small" onClick={() => setEditing(false)}>Cancel</button>
      </div>
      <p className="tiny faint">Leave anything empty that you’d rather not share. Only you see these.</p>
    </form> : <>
      <dl className="body-list">
        {details.map(([label, text]) => <div key={label}><dt>{label}</dt><dd className={text ? '' : 'faint'}>{text ?? 'Not shared'}</dd></div>)}
      </dl>
      {value !== null ? <BmiScale value={value} adult={adult} /> : <p className="small muted">
        Add your weight and height to see your BMI.</p>}
      {resting !== null && <p className="small muted">
        At rest your body burns about <span className="num">{resting.toLocaleString()}</span> kcal a day
        {body?.sex === 'male' || body?.sex === 'female' ? '' : ' (between the female and male formulas)'}.</p>}
      <details className="help">
        <summary><Info /> What is BMI?</summary>
        <p>Body mass index is your weight in kilograms divided by your height in metres, squared. It’s a quick screening
          number, not a diagnosis: it can’t tell muscle from fat, so strong, muscular people often score high.</p>
        <p>The ranges are the WHO ones for adults 18 and over. For younger people BMI is read against charts for age and
          sex, so we don’t label a range. Resting burn uses the Mifflin–St Jeor formula. None of this is medical advice.</p>
      </details>
    </>}
  </section>
}

function BmiScale({ value, adult }: { value: number; adult: boolean }) {
  const [min, max] = [15, 35]
  const at = (n: number) => `${((Math.min(max, Math.max(min, n)) - min) / (max - min)) * 100}%`
  const zone = bmiZone(value)
  const zones = [
    { from: min, to: 18.5, className: 'under' }, { from: 18.5, to: 25, className: 'healthy' },
    { from: 25, to: 30, className: 'over' }, { from: 30, to: max, className: 'obese' },
  ]
  return <div className="bmi">
    <div className="bmi-head">
      <span className="num bmi-value">{value}</span>
      <span className="muted">{adult ? zone.label : 'BMI'}</span>
    </div>
    <div className="bmi-scale" aria-hidden="true">
      {zones.map((z) => <span key={z.className} className={z.className}
        style={{ left: at(z.from), width: `calc(${at(z.to)} - ${at(z.from)})` }} />)}
      <i style={{ left: at(value) }} />
    </div>
    <div className="bmi-ticks tiny faint" aria-hidden="true">
      {[18.5, 25, 30].map((n) => <span key={n} style={{ left: at(n) }}>{n}</span>)}
    </div>
  </div>
}

function HowItWorks({ me }: { me: Me }) {
  const kg = me.body?.weightKg ?? 70
  return <section className="card stack how" aria-label="How calories are estimated" style={{ gap: 12 }}>
    <div className="records-head">
      <h2 className="card-title">How we estimate calories</h2>
      <Heart />
    </div>
    <p className="small muted">
      Each activity has a MET value: how much harder it is than sitting still. We count only the extra burn:
      <span className="formula"> (MET − 1) × your weight in kg × hours</span>.
      {me.body?.weightKg ? ` We use your weight, ${formatWeight(me.body)}.` : ' Without your weight we use 70 kg, so add it for a closer number.'}
    </p>
    <table className="how-table">
      <thead><tr><th>Activity</th><th>MET</th><th>For you</th></tr></thead>
      <tbody>
        {ACTIVITIES.map((a) => <tr key={a}>
          <td>{EFFORT[a].label}<span className="tiny faint">{EFFORT[a].basis}</span></td>
          <td className="num">{EFFORT[a].met}</td>
          <td className="num">{a === 'pushup' || a === 'squat'
            ? `${formatKcal(repsKcal(a, 10, kg))} kcal / 10 reps`
            : `${formatKcal(kcalPerMinute(a, kg))} kcal / min`}</td>
        </tr>)}
      </tbody>
    </table>
    <p className="tiny faint">
      MET values are averages from the Compendium of Physical Activities. Real burn varies with effort, fitness and
      body, often by 20% or more. Games count only when played with the camera, not the keyboard. Volleyball Receive
      isn’t counted: it’s mostly quick arm movements.
    </p>
  </section>
}
