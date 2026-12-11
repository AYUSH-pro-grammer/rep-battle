import { useEffect, useState } from 'react'
import type { Me } from '../account/types'
import { getProgram, getPrograms, programAction, type ProgramReply } from '../app/api'
import { ArrowLeft, ArrowRight, Check, Info, Pencil } from '../app/icons'
import { Link } from '../app/router'
import { MentorPortrait, MentorSays } from '../mentors/Mentor'
import { MENTORS } from '../mentors/mentors'
import {
  allowed, doseFor, drillById, FEELING_LABEL, MINUTES, nextDay, PROGRAMS, type Dose, type Enrollment, type Minutes, type ProgramId,
} from '../programs/curriculum'
import { PoseArt } from '../programs/PoseArt'

export const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
export const DAY_PRESETS: Record<number, number[]> = { 1: [3], 2: [1, 4], 3: [1, 3, 5], 4: [1, 2, 4, 5], 5: [1, 2, 3, 4, 5], 6: [1, 2, 3, 4, 5, 6] }

export function describeDose(dose: Dose) {
  const amount = dose.reps ? `${dose.reps} reps` : `${dose.seconds} s hold`
  return `${dose.sets} × ${amount}, ${dose.rest} s rest`
}

export function Disclaimer() {
  return <p className="tiny faint disclaimer"><Info /> These lessons are a starting template for this prototype and haven’t been reviewed by a coach.
    The camera and your counts can’t judge safe technique or readiness for freestanding handstands. Stop if anything hurts.</p>
}

function Back({ to, label }: { to: string; label: string }) {
  return <Link to={to} className="back-link"><ArrowLeft />{label}</Link>
}

/** /programs: the skill programs, and where the player is in each. */
export function Programs({ me }: { me: Me }) {
  const [enrolled, setEnrolled] = useState<Enrollment[] | null>(null)
  useEffect(() => { getPrograms().then(setEnrolled).catch(() => setEnrolled([])) }, [])
  return <main className="page">
    <Back to="/train" label="Train" />
    <header className="page-head">
      <div className="text">
        <span className="eyebrow">Train · Programs</span>
        <h1 className="page-title">Learn a skill</h1>
        <p className="lede">Guided lessons that start where you are, one drill a session.</p>
      </div>
      {me.mentor && <Link to="/mentor?back=/programs" className="mentor-chip">
        <MentorPortrait mentor={me.mentor} size={32} />{MENTORS[me.mentor].name}<span className="tiny faint">Change</span>
      </Link>}
    </header>
    <div className="program-grid">
      {(Object.keys(PROGRAMS) as ProgramId[]).map((id) => {
        const p = PROGRAMS[id]
        const e = enrolled?.find((x) => x.program === id)
        const drill = e ? drillById(e.drill) : null
        return <Link key={id} to={`/programs/${id}`} className="card program-card">
          <PoseArt pose={id === 'handstand' ? 'handstand' : 'pushup'} label="" />
          <div className="stack" style={{ gap: 6 }}>
            <h2>{p.title}</h2>
            <p className="muted">{p.short}</p>
            {e && drill
              ? <span className="badge accent">Next: {drill.title}{e.easier ? ' (easier)' : ''} · {e.sessions} {e.sessions === 1 ? 'session' : 'sessions'} done</span>
              : <span className="badge">{p.drills.length} lessons · {p.time}</span>}
          </div>
          <span className="btn primary small" style={{ justifySelf: 'start' }}>{e ? 'Continue' : 'See the program'} <ArrowRight /></span>
        </Link>
      })}
    </div>
  </main>
}

/** /programs/:id: what the program teaches, and the player's place in it. */
export function ProgramDetail({ id, me, onToast }: { id: ProgramId; me: Me; onToast: (text: string) => void }) {
  const program = PROGRAMS[id]
  const [data, setData] = useState<ProgramReply | null>(null)
  const [failed, setFailed] = useState(false)
  const [editing, setEditing] = useState(false)
  const load = () => getProgram(id).then(setData).catch(() => setFailed(true))
  useEffect(() => { load() }, [id])

  if (failed) return <main className="page"><Back to="/programs" label="Programs" /><p className="muted">Couldn’t load this program. <button type="button" className="btn tiny" onClick={() => { setFailed(false); load() }}>Try again</button></p></main>
  if (!data) return <main className="page"><Back to="/programs" label="Programs" /><span className="spinner" role="status" aria-label="Loading" /></main>
  const e = data.enrollment
  const mentor = me.mentor ?? 'pip'

  return <main className="page">
    <Back to="/programs" label="Programs" />
    <header className="page-head">
      <div className="text">
        <span className="eyebrow">Train · Programs</span>
        <h1 className="page-title">{program.title}</h1>
        <p className="lede">{program.short}</p>
      </div>
      {me.mentor && <Link to={`/mentor?back=/programs/${id}`} className="mentor-chip">
        <MentorPortrait mentor={me.mentor} size={32} />{MENTORS[me.mentor].name}<span className="tiny faint">Change mentor</span>
      </Link>}
    </header>

    {e ? <Enrolled id={id} e={e} data={data} me={me} editing={editing} setEditing={setEditing}
      onChange={(next) => { setData(next); onToast('Schedule saved') }} />
      : <section className="card ranked program-hero">
        <MentorSays mentor={mentor} mood="neutral">{me.mentor ? MENTORS[mentor].sample : 'Pick a mentor, answer a few questions, and your first lesson fits what you can do today.'}</MentorSays>
        <Link to={`/programs/${id}/start`} className="btn accent big">Start the assessment <ArrowRight /></Link>
        <span className="tiny" style={{ color: 'rgb(255 255 255 / 70%)' }}>About two minutes. Weight is optional.</span>
      </section>}

    <div className="program-columns">
      <section className="card stack">
        <h2 className="card-title">What you’ll learn</h2>
        <ul className="ticks">{program.learn.map((l) => <li key={l}><Check />{l}</li>)}</ul>
        <dl className="facts">
          <div><dt>Before you start</dt><dd>{program.prerequisites.join('. ')}.</dd></div>
          <div><dt>Equipment</dt><dd>{program.equipment}</dd></div>
          <div><dt>Time</dt><dd>{program.time}</dd></div>
          <div><dt>Easier options</dt><dd>{program.regressions}</dd></div>
        </dl>
      </section>
      <section className="card stack">
        <h2 className="card-title">Lessons</h2>
        <ol className="lessons">
          {program.drills.map((d, i) => {
            const at = e ? program.drills.findIndex((x) => x.id === e.drill) : -1
            const state = !e ? '' : d.id === e.drill ? 'current' : at > i ? 'done' : !allowed(d, e.assessment.answers) ? 'locked' : ''
            return <li key={d.id} className={state}>
              <span className="num lesson-no">{state === 'done' ? <Check /> : i + 1}</span>
              <span className="stack" style={{ gap: 2 }}>
                <span>{d.title}{d.inversion && <span className="tiny faint"> · against a wall</span>}</span>
                <span className="tiny faint">{state === 'locked' ? 'Needs a clear wall, a raised surface or a known exit you don’t have yet' : d.plain}</span>
              </span>
            </li>
          })}
        </ol>
      </section>
    </div>
    <Disclaimer />
  </main>
}

function Enrolled({ id, e, data, me, editing, setEditing, onChange }: {
  id: ProgramId; e: Enrollment; data: ProgramReply; me: Me; editing: boolean; setEditing: (v: boolean) => void; onChange: (r: ProgramReply) => void
}) {
  const drill = drillById(e.drill)!
  const mentor = me.mentor ?? 'pip'
  const today = new Date().getDay()
  const next = nextDay(e.assessment.days, today)
  const dose = doseFor(drill, e.easier, e.assessment.minutes)
  const [days, setDays] = useState(e.assessment.days)
  const [minutes, setMinutes] = useState<Minutes>(e.assessment.minutes)
  const [error, setError] = useState('')
  const save = async () => {
    try {
      onChange(await programAction(id, 'schedule', { days, minutes }))
      setEditing(false)
    } catch (err) { setError((err as Error).message) }
  }
  return <>
    <section className="card ranked program-hero">
      <MentorSays mentor={mentor} mood={e.drill === 'mobility' ? 'neutral' : 'cue'}>
        {e.sessions ? `${MENTORS[mentor].welcome} ${e.reason ?? ''}` : `${e.placement.reason}`}
      </MentorSays>
      <div className="next-lesson">
        <PoseArt pose={e.easier ? drill.easier.pose : drill.pose} label={`${drill.title} setup`} />
        <div className="stack" style={{ gap: 4 }}>
          <span className="tiny" style={{ color: 'rgb(255 255 255 / 65%)' }}>{e.sessions ? 'Next lesson' : `First lesson · ${e.placement.title}`}</span>
          <h2>{e.easier ? drill.easier.title : drill.title}</h2>
          <span className="small" style={{ color: 'rgb(255 255 255 / 75%)' }}>{describeDose(dose)}</span>
        </div>
      </div>
      <div className="row" style={{ flexWrap: 'wrap', gap: 10 }}>
        <Link to={`/programs/${id}/session`} className="btn accent big">Start lesson <ArrowRight /></Link>
        <span className="small" style={{ color: 'rgb(255 255 255 / 75%)' }}>
          {e.assessment.days.includes(today) ? 'Today is a training day.' : `Rest day today. Next session ${WEEKDAYS[next]}, or train anyway.`}
        </span>
      </div>
    </section>

    <section className="card stack">
      <div className="records-head">
        <h2 className="card-title">Your week</h2>
        {!editing && <button type="button" className="btn tiny ghost" onClick={() => setEditing(true)}><Pencil />Move days</button>}
      </div>
      {!editing ? <div className="week-strip" aria-label="Training days">
        {WEEKDAYS.map((name, d) => <span key={name} className={`${e.assessment.days.includes(d) ? 'train' : 'rest'} ${d === today ? 'today' : ''}`}>
          <span className="tiny">{name}</span><span className="small">{e.assessment.days.includes(d) ? 'Lesson' : 'Rest'}</span>
        </span>)}
      </div> : <div className="stack">
        <DayPicker days={days} onChange={setDays} />
        <div className="chips">{MINUTES.map((m) => <button key={m} type="button" className="chip" aria-pressed={minutes === m} onClick={() => setMinutes(m)}>{m} min</button>)}</div>
        {error && <p className="form-error">{error}</p>}
        <div className="row" style={{ gap: 8 }}>
          <button type="button" className="btn primary small" onClick={save} disabled={!days.length}>Save days</button>
          <button type="button" className="btn ghost small" onClick={() => { setEditing(false); setDays(e.assessment.days) }}>Cancel</button>
        </div>
      </div>}
      <p className="tiny faint">{e.assessment.minutes} minutes a session. Rest days are part of the plan.</p>
    </section>

    <section className="card stack">
      <div className="records-head">
        <h2 className="card-title">Why you started here</h2>
        <Link to={`/programs/${id}/start`} className="btn tiny ghost">Retake the assessment</Link>
      </div>
      <p><span className="badge">{e.placement.title}</span></p>
      <p className="muted">{e.placement.reason}</p>
      <ul className="ticks small">{e.placement.changes.map((c) => <li key={c}><Check />{c}</li>)}</ul>
    </section>

    {data.logs.length > 0 && <section className="card stack">
      <h2 className="card-title">History</h2>
      <ul className="history">
        {data.logs.map((log) => <li key={log.key}>
          <span>{drillById(log.drill)?.title}{log.easier ? ' (easier)' : ''}</span>
          <span className="tiny faint">{new Date(log.at).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })} · {log.sets.length} {log.sets.length === 1 ? 'set' : 'sets'}
            {log.sets.some((s) => s.reps) ? ` · ${log.sets.reduce((n, s) => n + (s.reps ?? 0), 0)} reps` : log.sets.some((s) => s.seconds) ? ` · ${log.sets.reduce((n, s) => n + (s.seconds ?? 0), 0)} s held` : ''}
            {' · '}{FEELING_LABEL[log.feeling]}</span>
        </li>)}
      </ul>
    </section>}
  </>
}

export function DayPicker({ days, onChange }: { days: number[]; onChange: (days: number[]) => void }) {
  return <div className="stack" style={{ gap: 10 }}>
    <div className="segmented" role="group" aria-label="Days a week">
      {[2, 3, 4, 5].map((n) => <button key={n} type="button" aria-pressed={days.length === n} onClick={() => onChange(DAY_PRESETS[n])}>{n} days</button>)}
    </div>
    <div className="chips" role="group" aria-label="Which days">
      {[1, 2, 3, 4, 5, 6, 0].map((d) => {
        const on = days.includes(d)
        return <button key={d} type="button" className="chip" aria-pressed={on}
          onClick={() => onChange(on ? days.filter((x) => x !== d) : [...days, d].sort((a, b) => a - b))}>{WEEKDAYS[d]}</button>
      })}
    </div>
  </div>
}

