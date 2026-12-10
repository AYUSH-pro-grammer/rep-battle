import { useRef, useState, type FormEvent } from 'react'
import {
  AVATAR_COLORS, FREQUENCY, GOALS, NAME_MAX, PUSHUPS, suggestLevel,
  type Answers, type Frequency, type Goal, type Me, type PushupBand,
} from '../account/types'
import { api, type UserReply } from '../app/api'
import { Avatar } from '../app/Avatar'
import { ArrowLeft, Check } from '../app/icons'
import { LEVELS, START_ELO, type Level } from '../battle/protocol'
import type { Body } from '../account/health'
import { BodyFields, bodyFrom, draftFrom, noBody } from '../health/BodyForm'

type Props = {
  me: Me
  onDone: (user: Me) => void
  /** Editing answers later, from the profile page. */
  onCancel?: () => void
  /** Leaves setup and signs out, e.g. after signing in with the wrong account. */
  onSignOut?: () => void
}

export function Onboarding({ me, onDone, onCancel, onSignOut }: Props) {
  const editing = Boolean(onCancel)
  const first = editing ? 1 : 0
  const [step, setStep] = useState(first)
  const [name, setName] = useState(me.name ?? '')
  const [color, setColor] = useState(me.color)
  const [frequency, setFrequency] = useState<Frequency | null>(me.answers?.frequency ?? null)
  const [pushups, setPushups] = useState<PushupBand | null>(me.answers?.pushups ?? null)
  const [goals, setGoals] = useState<Goal[]>(me.answers?.goals ?? [])
  const [level, setLevel] = useState<Level | null>(me.level)
  const [body, setBody] = useState<Body | null>(me.body)
  const [bodyDraft, setBodyDraft] = useState(() => draftFrom(me.body))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const total = 6 - first
  const suggested = frequency && pushups ? suggestLevel({ frequency, pushups }) : null
  const chosen = level ?? suggested ?? 'Mover'

  function next() {
    setError('')
    // A fresh suggestion each time the answers change, unless editing.
    if (step === 3 && suggested && !editing) setLevel(suggested)
    setStep(step + 1)
  }
  function back() {
    setError('')
    if (step === first) onCancel?.()
    else setStep(step - 1)
  }
  const advancing = useRef(false)
  /** Single-choice questions move on by themselves, once, after a short pause. */
  function pickLater(apply: () => void) {
    apply()
    if (advancing.current) return
    advancing.current = true
    window.setTimeout(() => {
      advancing.current = false
      setStep((s) => s + 1)
    }, 220)
  }
  function saveBody() {
    const result = bodyFrom(bodyDraft)
    if (typeof result === 'string') return setError(result)
    setBody(result)
    next()
  }
  function skipBody() {
    setBody(noBody(bodyDraft.units))
    setBodyDraft(draftFrom(null))
    next()
  }
  async function finish() {
    setBusy(true)
    setError('')
    try {
      const answers: Answers = { frequency: frequency!, pushups: pushups!, goals }
      const { user } = await api<UserReply>('/api/profile', { name, color, level: chosen, answers, body: body ?? noBody(), onboarded: true })
      if (user) onDone(user)
    } catch (failure) {
      setError((failure as Error).message)
      setBusy(false)
    }
  }

  return <main className="onboard">
    <header className="onboard-top">
      <button type="button" className="icon-btn" onClick={back} aria-label="Back"
        style={{ visibility: step === first && !editing ? 'hidden' : 'visible' }}><ArrowLeft /></button>
      <div className="progress" role="progressbar" aria-valuemin={1} aria-valuemax={total} aria-valuenow={step - first + 1}
        aria-label="Setup progress"><span style={{ width: `${((step - first + 1) / total) * 100}%` }} /></div>
      <span className="tiny faint num">{step - first + 1}/{total}</span>
    </header>
    <div className="onboard-body">
      {step === 0 && <NameStep {...{ me, name, setName, color, setColor }} onNext={next} />}
      {step === 0 && onSignOut && <button type="button" className="onboard-leave" onClick={onSignOut}>
        {me.kind === 'guest' ? 'Back to sign-in options' : `Not ${me.email ?? 'you'}? Sign out`}</button>}

      {step === 1 && <section className="step" key="frequency">
        <div className="step-head">
          <h1>How often do you work out?</h1>
          <p className="lede">Any training counts: gym, sport, running or home workouts.</p>
        </div>
        <div className="stack" role="radiogroup" aria-label="How often you work out">
          {FREQUENCY.map(([id, title, desc]) => <Option key={id} title={title} desc={desc} checked={frequency === id}
            onPick={() => pickLater(() => setFrequency(id))} />)}
        </div>
      </section>}

      {step === 2 && <section className="step" key="pushups">
        <div className="step-head">
          <h1>How many push-ups can you do in one go?</h1>
          <p className="lede">A best guess is fine. It helps us find you fair matches.</p>
        </div>
        <div className="stack" role="radiogroup" aria-label="Push-ups in one set">
          {PUSHUPS.map(([id, title, desc]) => <Option key={id} title={title} desc={desc} checked={pushups === id}
            onPick={() => pickLater(() => setPushups(id))} />)}
        </div>
      </section>}

      {step === 3 && <section className="step" key="goals">
        <div className="step-head">
          <h1>What brings you here?</h1>
          <p className="lede">Pick any that fit.</p>
        </div>
        <div className="chips">
          {GOALS.map(([id, label]) => {
            const on = goals.includes(id)
            return <button key={id} type="button" className="chip" aria-pressed={on}
              onClick={() => setGoals(on ? goals.filter((g) => g !== id) : [...goals, id])}>
              {on && <Check />}{label}
            </button>
          })}
        </div>
        <button type="button" className="btn primary big block" onClick={next} disabled={!frequency || !pushups}>
          {goals.length ? 'Continue' : 'Skip for now'}
        </button>
      </section>}

      {step === 4 && <section className="step" key="body">
        <div className="step-head">
          <h1>About your body</h1>
          <p className="lede">Optional. It makes calorie estimates closer to you and shows your BMI. Fill in only what you’re happy to share.</p>
        </div>
        <BodyFields draft={bodyDraft} onChange={(d) => { setError(''); setBodyDraft(d) }} />
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="stack" style={{ gap: 8 }}>
          <button type="button" className="btn primary big block" onClick={saveBody}>Continue</button>
          <button type="button" className="btn ghost block" onClick={skipBody}>I’d rather not say</button>
        </div>
        <p className="fine">Only used for your own estimates. Other players never see it.</p>
      </section>}

      {step === 5 && <section className="step" key="level">
        <div className="level-reveal">
          <span className="eyebrow">{editing ? 'Your level' : 'You start as'}</span>
          <h2>{chosen}</h2>
          <p>{LEVELS.find(([value]) => value === chosen)![2]}</p>
          <span className="badge">Starting rating {START_ELO[chosen]} Elo</span>
        </div>
        <p className="muted small" style={{ textAlign: 'center' }}>
          We match you with people near your rating. It moves up and down as you win and lose.
        </p>
        <div className="stack" style={{ gap: 8 }}>
          <span className="small muted">Not quite right? Pick your own level.</span>
          <div className="level-pick" role="group" aria-label="Level">
            {LEVELS.map(([value]) => <button key={value} type="button" aria-pressed={chosen === value}
              onClick={() => setLevel(value)}>{value}</button>)}
          </div>
        </div>
        {error && <p className="form-error" role="alert">{error}</p>}
        <button type="button" className="btn accent big block" onClick={() => void finish()} disabled={busy}>
          {busy ? <span className="spinner" /> : editing ? 'Save answers' : 'Start playing'}
        </button>
      </section>}
    </div>
  </main>
}

function NameStep({ me, name, setName, color, setColor, onNext }: {
  me: Me; name: string; setName: (name: string) => void; color: number; setColor: (color: number) => void; onNext: () => void
}) {
  const trimmed = name.trim()
  const valid = trimmed.length > 0 && [...trimmed].length <= NAME_MAX
  function submit(event: FormEvent) {
    event.preventDefault()
    if (valid) onNext()
  }
  return <form className="step" key="name" onSubmit={submit}>
    <div className="step-head">
      <h1>{me.kind === 'google' && me.name ? `Welcome, ${me.name.split(' ')[0]}` : 'What should we call you?'}</h1>
      <p className="lede">This is how opponents and the leaderboard see you.</p>
    </div>
    <div className="identity">
      <Avatar name={trimmed || '?'} avatar={me.avatar} color={color} size={72} />
      <div className="stack grow" style={{ gap: 6, flex: 1 }}>
        <label className="field">
          <span>Display name</span>
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={NAME_MAX}
            autoComplete="nickname" autoFocus={!me.name} placeholder="Your name" />
        </label>
      </div>
    </div>
    {!me.avatar && <div className="stack" style={{ gap: 8 }}>
      <span className="small muted">Picture colour</span>
      <div className="swatches" role="group" aria-label="Picture colour">
        {AVATAR_COLORS.map((swatch, index) => <button key={swatch} type="button" className="swatch"
          style={{ background: swatch }} aria-pressed={color === index} aria-label={`Colour ${index + 1}`}
          onClick={() => setColor(index)} />)}
      </div>
    </div>}
    {me.avatar && <p className="small muted">Your Google photo is your picture.</p>}
    <button className="btn primary big block" disabled={!valid}>Continue</button>
  </form>
}

function Option({ title, desc, checked, onPick }: { title: string; desc: string; checked: boolean; onPick: () => void }) {
  return <button type="button" className="option" role="radio" aria-checked={checked} onClick={onPick}>
    <span className="text"><span className="title">{title}</span><span className="desc">{desc}</span></span>
    <span className="tick"><Check /></span>
  </button>
}
