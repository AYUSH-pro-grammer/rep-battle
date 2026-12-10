import { useEffect, useState, type FormEvent } from 'react'
import { AVATAR_COLORS, FREQUENCY, GOALS, NAME_MAX, PASSWORD_MIN, PUSHUPS, type Me, type RecordSummary } from '../account/types'
import { api, getRecords, type UserReply } from '../app/api'
import { Avatar } from '../app/Avatar'
import { ChevronRight, Key, LogOut, Pencil, Save, Trash } from '../app/icons'
import { AuthOptions } from '../auth/AuthOptions'
import { forgetGoogleChoice } from '../auth/google'
import { LEVELS, type Level } from '../battle/protocol'
import { Stat } from './Home'
import { Link } from '../app/router'
import { MentorPortrait } from '../mentors/Mentor'
import { MENTORS } from '../mentors/mentors'

type Props = {
  me: Me
  google: string | null
  onUser: (user: Me | null) => void
  onEditAnswers: () => void
  onToast: (text: string) => void
}

const KIND_TEXT = { guest: 'Guest account', email: 'Email account', google: 'Google account' }

export function Profile({ me, google, onUser, onEditAnswers, onToast }: Props) {
  const [panel, setPanel] = useState<'edit' | 'save' | 'password' | 'delete' | 'signout' | null>(null)
  const [pushups, setPushups] = useState<RecordSummary | null>(null)
  const [squats, setSquats] = useState<RecordSummary | null>(null)
  useEffect(() => {
    getRecords('pushup').then(setPushups).catch(() => {})
    getRecords('squat').then(setSquats).catch(() => {})
  }, [])
  const toggle = (next: typeof panel) => setPanel(panel === next ? null : next)
  const matches = me.ratings.pushup.matches + me.ratings.squat.matches
  const answer = <T extends readonly (readonly string[])[]>(list: T, id: string | undefined) => list.find((item) => item[0] === id)?.[1] ?? '–'

  async function signOut() {
    try {
      await api<UserReply>('/api/auth/logout', {})
    } finally {
      forgetGoogleChoice()
      onUser(null)
    }
  }

  return <main className="page">
    <div className="profile-grid">
      <div className="col stack" style={{ gap: 16 }}>
        <section className="card profile-head">
          <Avatar name={me.name} avatar={me.avatar} color={me.color} size={88} />
          <div className="stack" style={{ gap: 4 }}>
            <h1>{me.name}</h1>
            <span className="muted small">{me.email ?? KIND_TEXT[me.kind]}</span>
          </div>
          <div className="row" style={{ justifyContent: 'center' }}>
            {me.level && <span className="badge dark">{me.level}</span>}
            {me.kind !== 'guest' && <span className="badge">{KIND_TEXT[me.kind]}</span>}
          </div>
          <button type="button" className="btn small" onClick={() => toggle('edit')} aria-expanded={panel === 'edit'}>
            <Pencil /> Edit profile
          </button>
          {panel === 'edit' && <EditProfile me={me} onSaved={(user) => { onUser(user); setPanel(null); onToast('Profile saved') }} />}
        </section>

        <Link to="/mentor?back=/profile" className="card program-banner">
          {me.mentor ? <MentorPortrait mentor={me.mentor} size={48} /> : <span className="duo"><MentorPortrait mentor="pip" size={40} /><MentorPortrait mentor="dex" size={40} /></span>}
          <span className="stack" style={{ gap: 2, flex: 1 }}>
            <span>{me.mentor ? `Mentor: ${MENTORS[me.mentor].name}` : 'Choose a mentor'}</span>
            <span className="small muted">{me.mentor ? 'Change mentor. Your lessons stay the same.' : 'Pip or Dex coaches your programs.'}</span>
          </span>
          <ChevronRight />
        </Link>

        {me.kind === 'guest' && <section className="card stack" id="save-progress">
          <h2 className="card-title">Save your progress</h2>
          <p className="muted small">Guests live on this browser only. Add Google or an email to keep your rating and records everywhere.</p>
          {panel === 'save'
            ? <AuthOptions google={google} upgrade onUser={(user) => { onUser(user); setPanel(null); onToast('Progress saved to your account') }} />
            : <button type="button" className="btn primary block" onClick={() => setPanel('save')}><Save /> Save my progress</button>}
        </section>}
      </div>

      <div className="col stack" style={{ gap: 16 }}>
        <section className="card stack" style={{ gap: 18 }}>
          <h2 className="card-title">Stats</h2>
          <div className="stats-grid">
            <Stat label="Push-up rating" value={me.ratings.pushup.elo} />
            <Stat label="Squat rating" value={me.ratings.squat.elo} />
            <Stat label="Best push-up set" value={pushups?.best?.reps} />
            <Stat label="Push-ups all time" value={pushups?.total} />
            <Stat label="Best squat set" value={squats?.best?.reps} />
            <Stat label="Squats all time" value={squats?.total} />
            <Stat label="Ranked matches" value={matches} />
            <Stat label="Push-ups today" value={pushups?.today} />
          </div>
        </section>

        <section className="card">
          <div className="card-head">
            <h2 className="card-title">About you</h2>
            <button type="button" className="btn small" onClick={onEditAnswers}><Pencil /> Edit</button>
          </div>
          <div className="facts">
            <div className="fact"><span className="k">Works out</span><span className="v">{answer(FREQUENCY, me.answers?.frequency)}</span></div>
            <div className="fact"><span className="k">Push-ups in one go</span><span className="v">{answer(PUSHUPS, me.answers?.pushups)}</span></div>
            <div className="fact"><span className="k">Here to</span><span className="v">{me.answers?.goals.length
              ? me.answers.goals.map((g) => GOALS.find(([id]) => id === g)?.[1]).join(', ') : '–'}</span></div>
          </div>
        </section>

        <section className="card">
          <h2 className="card-title" style={{ marginBottom: 6 }}>Account</h2>
          <div className="menu-list">
            {me.email && <button type="button" className="menu-item" onClick={() => toggle('password')} aria-expanded={panel === 'password'}>
              <Key /><span className="grow">{me.hasPassword ? 'Change password' : 'Set a password'}</span><ChevronRight />
            </button>}
            {panel === 'password' && <PasswordForm me={me} onDone={() => { setPanel(null); onToast('Password saved') }} />}
            <button type="button" className="menu-item" aria-expanded={me.kind === 'guest' ? panel === 'signout' : undefined}
              onClick={() => (me.kind === 'guest' ? toggle('signout') : void signOut())}>
              <LogOut /><span className="grow">Sign out</span>
            </button>
            {panel === 'signout' && <div className="note stack" style={{ margin: '4px 0 8px' }} role="alertdialog" aria-label="Sign out of a guest account">
              <span>Guest accounts can’t sign back in. Save your progress first to keep your rating and records.</span>
              <div className="actions">
                <button type="button" className="btn small primary" onClick={() => {
                  setPanel('save')
                  document.getElementById('save-progress')?.scrollIntoView({ behavior: 'smooth', block: 'center' })
                }}><Save /> Save my progress</button>
                <button type="button" className="btn small" onClick={() => void signOut()}>Sign out anyway</button>
              </div>
            </div>}
            <button type="button" className="menu-item danger" onClick={() => toggle('delete')} aria-expanded={panel === 'delete'}>
              <Trash /><span className="grow">Delete account</span>
            </button>
            {panel === 'delete' && <DeleteAccount me={me} onDeleted={() => { forgetGoogleChoice(); onUser(null) }} onCancel={() => setPanel(null)} />}
          </div>
        </section>
      </div>
    </div>
  </main>
}

function EditProfile({ me, onSaved }: { me: Me; onSaved: (user: Me) => void }) {
  const [name, setName] = useState(me.name ?? '')
  const [color, setColor] = useState(me.color)
  const [level, setLevel] = useState<Level>(me.level ?? 'Mover')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function submit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      const { user } = await api<UserReply>('/api/profile', { name, color, level })
      if (user) onSaved(user)
    } catch (failure) {
      setError((failure as Error).message)
      setBusy(false)
    }
  }
  return <form className="stack" style={{ width: '100%', textAlign: 'left', marginTop: 6 }} onSubmit={submit}>
    <label className="field"><span>Display name</span>
      <input className="input" value={name} maxLength={NAME_MAX} onChange={(e) => setName(e.target.value)} autoComplete="nickname" />
    </label>
    {!me.avatar && <div className="stack" style={{ gap: 8 }}>
      <span className="small muted">Picture colour</span>
      <div className="swatches" role="group" aria-label="Picture colour">
        {AVATAR_COLORS.map((swatch, index) => <button key={swatch} type="button" className="swatch" style={{ background: swatch }}
          aria-pressed={color === index} aria-label={`Colour ${index + 1}`} onClick={() => setColor(index)} />)}
      </div>
    </div>}
    <div className="stack" style={{ gap: 8 }}>
      <span className="small muted">Level</span>
      <div className="level-pick" role="group" aria-label="Level">
        {LEVELS.map(([value]) => <button key={value} type="button" aria-pressed={level === value} onClick={() => setLevel(value)}>{value}</button>)}
      </div>
      <span className="tiny faint">Your level sets your starting rating until your first ranked match.</span>
    </div>
    {error && <p className="form-error" role="alert">{error}</p>}
    <button className="btn primary block" disabled={busy || !name.trim()}>{busy ? <span className="spinner" /> : 'Save'}</button>
  </form>
}

function PasswordForm({ me, onDone }: { me: Me; onDone: () => void }) {
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function submit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      await api<UserReply>('/api/password', { current, next })
      onDone()
    } catch (failure) {
      setError((failure as Error).message)
      setBusy(false)
    }
  }
  return <form className="stack" style={{ padding: '4px 0 14px' }} onSubmit={submit}>
    <input type="email" autoComplete="username" value={me.email ?? ''} readOnly hidden />
    {me.hasPassword && <label className="field"><span>Current password</span>
      <input className="input" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} />
    </label>}
    <label className="field"><span>New password</span>
      <input className="input" type="password" autoComplete="new-password" minLength={PASSWORD_MIN} value={next}
        placeholder={`At least ${PASSWORD_MIN} characters`} onChange={(e) => setNext(e.target.value)} />
    </label>
    {error && <p className="form-error" role="alert">{error}</p>}
    <button className="btn primary" disabled={busy || next.length < PASSWORD_MIN}>{busy ? <span className="spinner" /> : 'Save password'}</button>
  </form>
}

function DeleteAccount({ me, onDeleted, onCancel }: { me: Me; onDeleted: () => void; onCancel: () => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function remove() {
    setBusy(true)
    try {
      await api<UserReply>('/api/account/delete', {})
      onDeleted()
    } catch (failure) {
      setError((failure as Error).message)
      setBusy(false)
    }
  }
  return <div className="note bad stack" style={{ margin: '4px 0 8px' }} role="alertdialog" aria-label="Delete account">
    <span>Delete {me.name}’s account? Your ratings, records and photo are removed for good. This can’t be undone.</span>
    {error && <span role="alert">{error}</span>}
    <div className="actions">
      <button type="button" className="btn small" onClick={onCancel}>Keep my account</button>
      <button type="button" className="btn small danger" onClick={() => void remove()} disabled={busy}>
        {busy ? <span className="spinner" /> : 'Delete for good'}</button>
    </div>
  </div>
}
