import { useEffect, useRef, useState, type FormEvent } from 'react'
import { PASSWORD_MIN, type Me } from '../account/types'
import { api, type UserReply } from '../app/api'
import { ArrowLeft, GoogleLogo, Mail, User } from '../app/icons'
import { renderGoogleButton } from './google'

type Props = {
  google: string | null
  onUser: (user: Me) => void
  /** A guest saving their progress: no guest button, and sign-up first. */
  upgrade?: boolean
}

export function AuthOptions({ google, onUser, upgrade = false }: Props) {
  const [view, setView] = useState<'start' | 'email'>('start')
  const [mode, setMode] = useState<'signin' | 'signup'>(upgrade ? 'signup' : 'signin')
  const [busy, setBusy] = useState<'guest' | 'google' | null>(null)
  const [error, setError] = useState('')

  async function run(kind: 'guest' | 'google', call: () => Promise<UserReply>) {
    setBusy(kind)
    setError('')
    try {
      const { user } = await call()
      if (user) onUser(user)
    } catch (failure) {
      setError((failure as Error).message)
    } finally {
      setBusy(null)
    }
  }

  if (view === 'email') {
    return <EmailForm mode={mode} setMode={setMode} upgrade={upgrade} onUser={onUser} onBack={() => setView('start')} />
  }
  return <div className="stack">
    <GoogleButton clientId={google} busy={busy === 'google'} upgrade={upgrade}
      onCredential={(credential) => void run('google', () => api<UserReply>('/api/auth/google', { credential }))} />
    <div className="or">or</div>
    <button type="button" className="btn block big" onClick={() => { setError(''); setView('email') }}>
      <Mail /> {upgrade ? 'Use email and a password' : 'Continue with email'}
    </button>
    {!upgrade && <button type="button" className="btn ghost block big" disabled={busy !== null}
      onClick={() => void run('guest', () => api<UserReply>('/api/auth/guest', {}))}>
      {busy === 'guest' ? <span className="spinner" /> : <User />} Play as guest
    </button>}
    {error && <p className="form-error" role="alert">{error}</p>}
  </div>
}

function GoogleButton({ clientId, busy, upgrade, onCredential }: {
  clientId: string | null; busy: boolean; upgrade: boolean; onCredential: (credential: string) => void
}) {
  const slot = useRef<HTMLDivElement>(null)
  const latest = useRef(onCredential)
  const [failed, setFailed] = useState('')
  useEffect(() => { latest.current = onCredential }, [onCredential])
  useEffect(() => {
    if (!clientId || !slot.current) return
    let cancelled = false
    renderGoogleButton(slot.current, clientId, (credential) => latest.current(credential), upgrade ? 'signup_with' : 'continue_with')
      .catch((error: Error) => !cancelled && setFailed(error.message))
    return () => { cancelled = true }
  }, [clientId, upgrade])

  if (!clientId || failed) {
    return <div className="google-off">
      <button type="button" className="btn block big" disabled><GoogleLogo /> Continue with Google</button>
      <span className="fine">{failed || 'Google sign-in isn’t set up on this server yet.'}</span>
    </div>
  }
  return <div className="google-slot" aria-busy={busy}>
    <div ref={slot} />
    {busy && <span className="fine">Signing you in…</span>}
  </div>
}

function EmailForm({ mode, setMode, upgrade, onUser, onBack }: {
  mode: 'signin' | 'signup'; setMode: (mode: 'signin' | 'signup') => void; upgrade: boolean
  onUser: (user: Me) => void; onBack: () => void
}) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const signup = mode === 'signup'

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (signup && password.length < PASSWORD_MIN) {
      setError(`Use a password of at least ${PASSWORD_MIN} characters.`)
      return
    }
    setBusy(true)
    setError('')
    try {
      const { user } = await api<UserReply>(signup ? '/api/auth/signup' : '/api/auth/login', { email, password })
      if (user) onUser(user)
    } catch (failure) {
      setError((failure as Error).message)
      setBusy(false)
    }
  }

  return <form className="stack" onSubmit={submit} noValidate>
    <div className="row">
      <button type="button" className="icon-btn" onClick={onBack} aria-label="Back"><ArrowLeft /></button>
      {!upgrade && <div className="segmented grow" role="group" aria-label="Account">
        <button type="button" aria-pressed={!signup} onClick={() => { setMode('signin'); setError('') }}>Sign in</button>
        <button type="button" aria-pressed={signup} onClick={() => { setMode('signup'); setError('') }}>Create account</button>
      </div>}
    </div>
    <label className="field">
      <span>Email</span>
      <input className="input" type="email" inputMode="email" autoComplete="email" required autoFocus
        value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
    </label>
    <label className="field">
      <span>Password</span>
      <span className="password">
        <input className="input" type={show ? 'text' : 'password'} required minLength={signup ? PASSWORD_MIN : 1}
          autoComplete={signup ? 'new-password' : 'current-password'} value={password}
          onChange={(e) => setPassword(e.target.value)} placeholder={signup ? `At least ${PASSWORD_MIN} characters` : ''} />
        <button type="button" onClick={() => setShow(!show)} aria-pressed={show}>{show ? 'Hide' : 'Show'}</button>
      </span>
    </label>
    {error && <p className="form-error" role="alert">{error}</p>}
    <button className="btn primary block big" disabled={busy || !email.trim() || !password}>
      {busy ? <span className="spinner" /> : signup ? (upgrade ? 'Save my progress' : 'Create account') : 'Sign in'}
    </button>
    {upgrade && <p className="fine">Your ratings and records move to this account.</p>}
  </form>
}
