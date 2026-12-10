import { useEffect, useMemo, useState } from 'react'
import { fromLb, LIMITS, toLb, type Units } from '../account/health'
import type { Me } from '../account/types'
import { api, getProgram, programAction, setMentor, type UserReply } from '../app/api'
import { ArrowLeft, ArrowRight, Check } from '../app/icons'
import { navigate } from '../app/router'
import { noBody } from '../health/BodyForm'
import { MentorPicker, MentorSays } from '../mentors/Mentor'
import { MENTORS } from '../mentors/mentors'
import { DAY_PRESETS, DayPicker, describeDose, Disclaimer } from '../pages/Programs'
import { doseFor, drillById, MINUTES, place, PROGRAMS, type Answers, type Minutes, type ProgramId } from './curriculum'
import { PoseArt } from './PoseArt'

type Step = { kind: 'mentor' } | { kind: 'question'; index: number } | { kind: 'schedule' } | { kind: 'weight' } | { kind: 'preview' }

/** /programs/:id/start: one question at a time, then a preview of the first lesson. */
export function ProgramSetup({ id, me, onUser }: { id: ProgramId; me: Me; onUser: (user: Me) => void }) {
  const program = PROGRAMS[id]
  const [askMentor] = useState(!me.mentor)
  const steps = useMemo<Step[]>(() => [
    ...(askMentor ? [{ kind: 'mentor' } as Step] : []),
    ...program.questions.map((_, index) => ({ kind: 'question', index }) as Step),
    { kind: 'schedule' }, { kind: 'weight' }, { kind: 'preview' },
  ], [askMentor, program])
  const [at, setAt] = useState(0)
  // Saved answers are shown pre-picked, so continuing confirms them.
  const [answers, setAnswers] = useState<Answers>((): Answers => id === 'pushup' && me.answers ? { band: me.answers.pushups } : {})
  const [reused, setReused] = useState<Set<string>>(() => new Set(id === 'pushup' && me.answers ? ['band'] : []))
  const [minutes, setMinutes] = useState<Minutes>(15)
  const [days, setDays] = useState<number[]>(DAY_PRESETS[3])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    getProgram(id).then(({ enrollment }) => {
      if (!enrollment) return
      setAnswers(enrollment.assessment.answers)
      setReused(new Set(Object.keys(enrollment.assessment.answers)))
      setMinutes(enrollment.assessment.minutes)
      setDays(enrollment.assessment.days)
    }).catch(() => {})
  }, [id])

  const step = steps[at]
  const mentor = me.mentor ?? 'pip'
  const go = (n: number) => { setError(''); setAt(Math.max(0, Math.min(steps.length - 1, n))); window.scrollTo({ top: 0 }) }
  const back = () => (at === 0 ? navigate(`/programs/${id}`) : go(at - 1))
  const placement = place(id, answers)
  const first = drillById(placement.drill)!

  async function begin() {
    setBusy(true)
    setError('')
    try {
      await programAction(id, 'enroll', { answers, minutes, days })
      navigate(`/programs/${id}`, { replace: true })
    } catch (err) {
      setError((err as Error).message)
      setBusy(false)
    }
  }

  return <main className="onboard">
    <header className="onboard-top">
      <button type="button" className="icon-btn" onClick={back} aria-label="Back"><ArrowLeft /></button>
      <div className="progress" role="progressbar" aria-valuemin={1} aria-valuemax={steps.length} aria-valuenow={at + 1}
        aria-label="Assessment progress"><span style={{ width: `${((at + 1) / steps.length) * 100}%` }} /></div>
      <span className="tiny faint num">{at + 1}/{steps.length}</span>
    </header>
    <div className="onboard-body">
      {step.kind === 'mentor' && <section className="step" key="mentor">
        <div className="step-head">
          <h1>Choose your mentor</h1>
          <p className="lede">Both teach the same lessons. You can switch at any time without losing anything.</p>
        </div>
        <MentorPicker value={me.mentor} onPick={async (m) => {
          try { onUser((await setMentor(m)).user!) } catch (err) { setError((err as Error).message) }
        }} />
        {me.mentor && <MentorSays mentor={me.mentor}>{MENTORS[me.mentor].intro}</MentorSays>}
        {error && <p className="form-error">{error}</p>}
        <button type="button" className="btn primary big block" disabled={!me.mentor} onClick={() => go(at + 1)}>Continue</button>
      </section>}

      {step.kind === 'question' && (() => {
        const q = program.questions[step.index]
        const value = answers[q.id]
        const picked = q.multi ? (Array.isArray(value) ? value : []) : value
        const done = q.multi ? true : typeof value === 'string'
        return <section className="step" key={q.id}>
          <MentorSays mentor={mentor} size={48} mood="neutral">{step.index === 0 ? MENTORS[mentor].intro : q.help ?? 'Pick the closest answer. Unsure is a fine answer.'}</MentorSays>
          <div className="step-head">
            <h1>{q.title}</h1>
            {q.help && step.index > 0 && <p className="lede">{q.help}</p>}
            {reused.has(q.id) && <p className="small"><span className="badge">From your earlier answers. Change it if it’s different now.</span></p>}
          </div>
          <div className="stack" role={q.multi ? 'group' : 'radiogroup'} aria-label={q.title}>
            {q.options.map((o) => {
              const on = q.multi ? (picked as string[]).includes(o.id) : picked === o.id
              return <button key={o.id} type="button" className="option" role={q.multi ? undefined : 'radio'}
                aria-checked={q.multi ? undefined : on} aria-pressed={q.multi ? on : undefined}
                onClick={() => {
                  setReused((r) => { const n = new Set(r); n.delete(q.id); return n })
                  if (q.multi) setAnswers({ ...answers, [q.id]: on ? (picked as string[]).filter((x) => x !== o.id) : [...(picked as string[]), o.id] })
                  else { setAnswers({ ...answers, [q.id]: o.id }) }
                }}>
                <span className="text"><span className="title">{o.label}</span>{o.plain && <span className="desc">{o.plain}</span>}</span>
                <span className="tick"><Check /></span>
              </button>
            })}
          </div>
          {q.multi && !(picked as string[]).length && <p className="tiny faint">None of these is fine too: lessons will stay on the floor.</p>}
          <button type="button" className="btn primary big block" disabled={!done} onClick={() => {
            if (q.multi && !Array.isArray(value)) setAnswers({ ...answers, [q.id]: [] })
            go(at + 1)
          }}>Continue</button>
        </section>
      })()}

      {step.kind === 'schedule' && <section className="step" key="schedule">
        <div className="step-head">
          <h1>How much time do you have?</h1>
          <p className="lede">Shorter sessions get fewer sets, never harder drills.</p>
        </div>
        <div className="stack" style={{ gap: 8 }}>
          <span className="small muted">Minutes per session</span>
          <div className="segmented" role="group" aria-label="Minutes per session">
            {MINUTES.map((m) => <button key={m} type="button" aria-pressed={minutes === m} onClick={() => setMinutes(m)}>{m} min</button>)}
          </div>
        </div>
        <div className="stack" style={{ gap: 8 }}>
          <span className="small muted">Days per week, and which ones</span>
          <DayPicker days={days} onChange={setDays} />
        </div>
        <button type="button" className="btn primary big block" disabled={!days.length} onClick={() => go(at + 1)}>Continue</button>
      </section>}

      {step.kind === 'weight' && <WeightStep me={me} onUser={onUser} onDone={() => go(at + 1)} />}

      {step.kind === 'preview' && <section className="step" key="preview">
        <MentorSays mentor={mentor}>{placement.reason}</MentorSays>
        <div className="step-head">
          <span className="eyebrow">Your first lesson · {placement.title}</span>
          <h1>{placement.easier ? first.easier.title : first.title}</h1>
          <p className="lede">{placement.easier ? first.easier.plain : first.plain}</p>
        </div>
        <div className="card stack preview-card">
          <PoseArt pose={placement.easier ? first.easier.pose : first.pose} label={`${first.title} setup`} />
          <span className="small">{describeDose(doseFor(first, placement.easier, minutes))}</span>
          <span className="small muted">What this changes for you:</span>
          <ul className="ticks small">{placement.changes.map((c) => <li key={c}><Check />{c}</li>)}</ul>
        </div>
        {error && <p className="form-error">{error}</p>}
        <button type="button" className="btn primary big block" onClick={begin} disabled={busy}>
          {busy ? <span className="spinner" /> : <>{placement.row === 'pause' ? 'Save and see the plan' : 'Start with this lesson'} <ArrowRight /></>}
        </button>
        <button type="button" className="onboard-leave" onClick={() => go(askMentor ? 1 : 0)}>Change my answers</button>
        <Disclaimer />
      </section>}
    </div>
  </main>
}

function WeightStep({ me, onUser, onDone }: { me: Me; onUser: (user: Me) => void; onDone: () => void }) {
  const saved = me.body?.weightKg ?? null
  const [units, setUnits] = useState<Units>(me.body?.units ?? 'metric')
  const [text, setText] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const shown = (kg: number) => (units === 'metric' ? `${Math.round(kg * 10) / 10} kg` : `${toLb(kg)} lb`)
  async function save() {
    const n = Number(text)
    const kg = units === 'metric' ? n : fromLb(n)
    if (!text || !Number.isFinite(kg) || kg < LIMITS.weightKg[0] || kg > LIMITS.weightKg[1]) {
      setError(units === 'metric' ? 'Enter a weight between 25 and 300 kg, or skip.' : 'Enter a weight between 55 and 660 lb, or skip.')
      return
    }
    setBusy(true)
    try {
      const { user } = await api<UserReply>('/api/profile', { body: { ...(me.body ?? noBody(units)), units, weightKg: Math.round(kg * 10) / 10 } })
      onUser(user!)
      onDone()
    } catch (err) {
      setError((err as Error).message)
      setBusy(false)
    }
  }
  return <section className="step" key="weight">
    <div className="step-head">
      <h1>Your weight, if you’d like</h1>
      <p className="lede">Optional. It only makes calorie estimates closer. Your lessons depend on what you can do, how you feel and your space, never on weight.</p>
    </div>
    {saved !== null && <button type="button" className="option" onClick={onDone}>
      <span className="text"><span className="title">Use {shown(saved)} from Health</span><span className="desc">Nothing changes</span></span>
      <span className="tick"><ArrowRight /></span>
    </button>}
    <div className="segmented" role="group" aria-label="Units">
      <button type="button" aria-pressed={units === 'metric'} onClick={() => setUnits('metric')}>kg</button>
      <button type="button" aria-pressed={units === 'imperial'} onClick={() => setUnits('imperial')}>lb</button>
    </div>
    <label className="field">
      <span className="small muted">{saved !== null ? 'Or enter a new weight' : 'Weight'}</span>
      <span className="unit-input"><input className="input" inputMode="decimal" value={text} aria-label={`Weight in ${units === 'metric' ? 'kilograms' : 'pounds'}`}
        onChange={(e) => { setText(e.target.value.replace(/[^0-9.]/g, '')); setError('') }} /><span className="unit">{units === 'metric' ? 'kg' : 'lb'}</span></span>
    </label>
    {error && <p className="form-error">{error}</p>}
    <button type="button" className="btn primary big block" onClick={save} disabled={busy || !text}>Save and continue</button>
    <button type="button" className="btn ghost big block" onClick={onDone}>Skip</button>
  </section>
}
