import { useEffect, useRef, useState } from 'react'
import type { Me } from '../account/types'
import { getProgram, programAction, type ProgramReply } from '../app/api'
import { ArrowLeft, ArrowRight, Check, Play } from '../app/icons'
import { Link, navigate } from '../app/router'
import { MentorPortrait, MentorSays } from '../mentors/Mentor'
import { MENTORS } from '../mentors/mentors'
import { describeDose, Disclaimer } from '../pages/Programs'
import {
  doseFor, drillById, FEELING_LABEL, FEELINGS, recommend, type Choice, type Feeling, type ProgramId, type SetLog,
} from './curriculum'
import { PoseArt } from './PoseArt'

type Stage = 'brief' | 'work' | 'feel' | 'done'
type Draft = { key: string; drill: string; easier: boolean; sets: SetLog[]; stage: Stage; feeling?: Feeling }

const store = (id: ProgramId) => `rb-lesson-${id}`
function readDraft(id: ProgramId): Draft | null {
  try { return JSON.parse(localStorage.getItem(store(id)) ?? 'null') } catch { return null }
}
function writeDraft(id: ProgramId, draft: Draft | null) {
  try { draft ? localStorage.setItem(store(id), JSON.stringify(draft)) : localStorage.removeItem(store(id)) } catch { /* the lesson still works without saving a draft */ }
}

const CHOICE_LABEL: Record<Choice, string> = { repeat: 'Repeat this lesson', regress: 'Step back', advance: 'Move on', pause: 'Pause loaded work' }

/** /programs/:id/session: one lesson, from setup to saved. */
export function ProgramSession({ id, me }: { id: ProgramId; me: Me }) {
  const [data, setData] = useState<ProgramReply | null>(null)
  const [draft, setDraftState] = useState<Draft | null>(null)
  const [choice, setChoice] = useState<Choice | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState<ProgramReply | null>(null)
  const mentor = me.mentor ?? 'pip'
  const voice = MENTORS[mentor]

  useEffect(() => {
    getProgram(id).then((reply) => {
      if (!reply.enrollment) return navigate(`/programs/${id}`, { replace: true })
      setData(reply)
      const e = reply.enrollment
      const old = readDraft(id)
      setDraftState(old && old.drill === e.drill ? old : { key: crypto.randomUUID(), drill: e.drill, easier: e.easier, sets: [], stage: 'brief' })
    }).catch(() => setError('Couldn’t load your lesson. Check your connection and try again.'))
  }, [id])
  const setDraft = (next: Draft) => { setDraftState(next); writeDraft(id, next) }

  if (error && !data) return <main className="page"><p className="form-error">{error}</p><Link to={`/programs/${id}`} className="btn small">Back to the program</Link></main>
  if (!data?.enrollment || !draft) return <main className="page"><span className="spinner" role="status" aria-label="Loading" /></main>
  const e = data.enrollment
  const drill = drillById(draft.drill)!
  const variant = draft.easier ? { ...drill, ...drill.easier } : drill
  const dose = doseFor(drill, draft.easier, e.assessment.minutes)
  const advice = draft.feeling ? recommend(id, e.assessment.answers, { drill: draft.drill, easier: draft.easier }, draft.feeling, e.pausedFrom) : null
  const picked = choice ?? advice?.choice ?? null

  async function save() {
    if (!draft || !draft.feeling || !picked) return
    setBusy(true)
    setError('')
    try {
      const reply = await programAction(id, 'log', { key: draft.key, drill: draft.drill, easier: draft.easier, sets: draft.sets, feeling: draft.feeling, choice: picked })
      writeDraft(id, null)
      setSaved(reply)
      setDraftState({ ...draft, stage: 'done' })
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  if (draft.stage === 'done' && saved?.enrollment) {
    const next = drillById(saved.enrollment.drill)!
    return <main className="page lesson">
      <section className="card milestone">
        <MentorPortrait mentor={mentor} mood="cheer" size={192} />
        <h1>Lesson saved</h1>
        <p className="lede">{voice.done}</p>
        <div className="card stack" style={{ textAlign: 'left' }}>
          <span className="tiny faint">Next lesson</span>
          <span>{saved.enrollment.easier ? next.easier.title : next.title}</span>
          <span className="small muted">{saved.enrollment.reason}</span>
        </div>
        <Link to={`/programs/${id}`} className="btn primary big block">Back to the program <ArrowRight /></Link>
      </section>
    </main>
  }

  return <main className="page lesson">
    <Link to={`/programs/${id}`} className="back-link"><ArrowLeft />{data && 'Program'}</Link>
    <header className="page-head">
      <div className="text">
        <span className="eyebrow">Lesson {e.sessions + 1}{draft.easier ? ' · easier option' : ''}</span>
        <h1 className="page-title">{variant.title}</h1>
        <p className="lede">{drill.objective}</p>
      </div>
    </header>

    {draft.stage === 'brief' && <div className="lesson-grid">
      <section className="card stack">
        <PoseArt pose={variant.pose} label={`${variant.title}: ${variant.plain}`} />
        <p>{variant.plain}</p>
        <ol className="setup-steps">{drill.setup.map((s) => <li key={s}>{s}</li>)}</ol>
        <div className="exit-box"><span className="small">How to come out</span><p>{drill.exit}</p></div>
      </section>
      <section className="stack" style={{ gap: 14 }}>
        <MentorSays mentor={mentor}>{drill.cue[mentor]}</MentorSays>
        <div className="card stack">
          <dl className="facts">
            <div><dt>Today</dt><dd>{describeDose(dose)}</dd></div>
            {dose.note && <div><dt>Note</dt><dd>{dose.note}</dd></div>}
            <div><dt>You need</dt><dd>{variant.equipment.length ? variant.equipment.map((x) => ({ wall: 'a clear wall', surface: 'a stable raised surface', floor: 'floor space', supervision: 'a spotter' })[x]).join(', ') : 'Nothing'}</dd></div>
            <div><dt>Logged with</dt><dd>{drill.mode === 'timer' ? 'The hold timer' : drill.mode === 'pushup' ? 'Typing in your reps (the Train tab can count full push-ups with the camera)' : 'Typing in your reps'}</dd></div>
          </dl>
          {drill.id !== 'mobility' && <div className="segmented" role="group" aria-label="Version">
            <button type="button" aria-pressed={!draft.easier} onClick={() => setDraft({ ...draft, easier: false })}>The lesson</button>
            <button type="button" aria-pressed={draft.easier} onClick={() => setDraft({ ...draft, easier: true })}>Easier: {drill.easier.title}</button>
          </div>}
          <p className="small muted">{voice.start}</p>
          <button type="button" className="btn primary big block" onClick={() => setDraft({ ...draft, stage: 'work' })}><Play />Start</button>
        </div>
        <Disclaimer />
      </section>
    </div>}

    {draft.stage === 'work' && <section className="card stack work">
      <MentorSays mentor={mentor} size={48}>{drill.cue[mentor]}</MentorSays>
      {drill.mode === 'timer'
        ? <HoldTimer dose={dose} sets={draft.sets} onSet={(s) => setDraft({ ...draft, sets: [...draft.sets, s] })} />
        : <RepLog dose={dose} sets={draft.sets} onSet={(s) => setDraft({ ...draft, sets: [...draft.sets, s] })} />}
      <div className="exit-box"><span className="small">How to come out</span><p>{drill.exit}</p></div>
      <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
        <button type="button" className="btn primary" onClick={() => setDraft({ ...draft, stage: 'feel' })} disabled={!draft.sets.length && drill.id !== 'mobility'}>
          {draft.sets.length >= dose.sets ? 'Finish the lesson' : 'Finish early'}</button>
        {draft.sets.length > 0 && <button type="button" className="btn ghost" onClick={() => setDraft({ ...draft, sets: draft.sets.slice(0, -1) })}>Undo last set</button>}
        <button type="button" className="btn ghost" onClick={() => setDraft({ ...draft, stage: 'feel', feeling: 'pain' })}>It hurts, stop</button>
      </div>
    </section>}

    {draft.stage === 'feel' && <section className="card stack work">
      <MentorSays mentor={mentor}>{draft.feeling ? voice.feel[draft.feeling] : 'How did that feel?'}</MentorSays>
      <div className="feel-grid" role="radiogroup" aria-label="How it felt">
        {FEELINGS.map((f) => <button key={f} type="button" role="radio" aria-checked={draft.feeling === f} className={`option feel-${f}`}
          onClick={() => { setChoice(null); setDraft({ ...draft, feeling: f }) }}>
          <span className="text"><span className="title">{FEELING_LABEL[f]}</span></span><span className="tick"><Check /></span>
        </button>)}
      </div>
      {advice && <>
        <p className="recommend"><span className="badge accent">Recommended</span> {advice.reason}</p>
        <div className="stack" role="radiogroup" aria-label="What next">
          {(Object.keys(advice.options) as Choice[]).map((c) => {
            const target = advice.options[c]!
            const t = drillById(target.drill)!
            return <button key={c} type="button" role="radio" aria-checked={picked === c} className="option" onClick={() => setChoice(c)}>
              <span className="text"><span className="title">{CHOICE_LABEL[c]}{c === advice.choice ? ' · recommended' : ''}</span>
                <span className="desc">Next time: {target.easier ? t.easier.title : t.title}</span></span>
              <span className="tick"><Check /></span>
            </button>
          })}
        </div>
        {draft.feeling === 'pain' && <p className="small muted">You can also just end here and come back another day: <Link to={`/programs/${id}`} onClick={() => writeDraft(id, null)}>end without saving</Link>, or move your training days on the program page.</p>}
      </>}
      {error && <p className="form-error">{error}</p>}
      <div className="row" style={{ gap: 8 }}>
        <button type="button" className="btn ghost" onClick={() => setDraft({ ...draft, stage: 'work', feeling: undefined })}>Back</button>
        <button type="button" className="btn primary" onClick={save} disabled={!draft.feeling || !picked || busy}>{busy ? <span className="spinner" /> : 'Save lesson'}</button>
      </div>
    </section>}
  </main>
}

function Sets({ dose, sets }: { dose: { sets: number }; sets: SetLog[] }) {
  return <ol className="set-dots" aria-label={`${sets.length} of ${dose.sets} sets done`}>
    {Array.from({ length: Math.max(dose.sets, sets.length) }, (_, i) => <li key={i} className={i < sets.length ? 'on' : ''}>
      {sets[i] ? (sets[i].reps !== undefined ? `${sets[i].reps}` : `${sets[i].seconds}s`) : i + 1}</li>)}
  </ol>
}

/** Times each hold, then the rest. Stopping early keeps the time held. */
function HoldTimer({ dose, sets, onSet }: { dose: { sets: number; seconds?: number; rest: number }; sets: SetLog[]; onSet: (s: SetLog) => void }) {
  const target = dose.seconds ?? 20
  const [phase, setPhase] = useState<'ready' | 'hold' | 'rest'>('ready')
  const [left, setLeft] = useState(target)
  const started = useRef(0)
  useEffect(() => {
    if (phase === 'ready') return
    const total = phase === 'hold' ? target : dose.rest
    started.current = performance.now()
    setLeft(total)
    const timer = window.setInterval(() => {
      const remaining = Math.max(0, total - Math.floor((performance.now() - started.current) / 1000))
      setLeft(remaining)
      if (remaining === 0) {
        window.clearInterval(timer)
        if (phase === 'hold') { onSet({ seconds: target }); setPhase('rest') } else setPhase('ready')
      }
    }, 200)
    return () => window.clearInterval(timer)
  }, [phase])
  const stop = () => {
    const held = Math.min(target, Math.round((performance.now() - started.current) / 1000))
    onSet({ seconds: held })
    setPhase('rest')
  }
  const all = sets.length >= dose.sets
  return <div className="timer stack">
    <Sets dose={dose} sets={sets} />
    <div className={`timer-face ${phase}`} role="timer" aria-live="polite">
      <span className="tiny">{phase === 'hold' ? 'Hold' : phase === 'rest' ? 'Rest' : all ? 'All sets done' : `Set ${sets.length + 1}`}</span>
      <span className="big num">{phase === 'ready' ? `${target}s` : `${left}s`}</span>
    </div>
    {phase === 'ready' && !all && <button type="button" className="btn accent big block" onClick={() => setPhase('hold')}>Start the hold</button>}
    {phase === 'hold' && <button type="button" className="btn primary big block" onClick={stop}>Come down now</button>}
    {phase === 'rest' && <button type="button" className="btn ghost block" onClick={() => setPhase('ready')}>Skip the rest</button>}
  </div>
}

/** Reps typed in per set, starting at the target. */
function RepLog({ dose, sets, onSet }: { dose: { sets: number; reps?: number; note?: string }; sets: SetLog[]; onSet: (s: SetLog) => void }) {
  const [reps, setReps] = useState(dose.reps ?? 5)
  const all = sets.length >= dose.sets
  return <div className="stack">
    <Sets dose={dose} sets={sets} />
    {dose.note && <p className="small muted">{dose.note}</p>}
    {!all && <div className="stepper" role="group" aria-label={`Reps in set ${sets.length + 1}`}>
      <button type="button" className="btn ghost" aria-label="One fewer" onClick={() => setReps(Math.max(0, reps - 1))}>−</button>
      <span className="big num" aria-live="polite">{reps}<small> reps</small></span>
      <button type="button" className="btn ghost" aria-label="One more" onClick={() => setReps(Math.min(200, reps + 1))}>+</button>
    </div>}
    {!all && <button type="button" className="btn accent big block" onClick={() => onSet({ reps })}>Log set {sets.length + 1}</button>}
  </div>
}
