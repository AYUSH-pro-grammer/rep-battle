import { useEffect, useState, type FormEvent } from 'react'
import { api, ApiError } from '../app/api'

/** /admin: one admin signs in and sees the email address of every account. Nothing else. */
export function AdminPage() {
  const [emails, setEmails] = useState<string[] | null>(null)
  const [checking, setChecking] = useState(true)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [problem, setProblem] = useState('')
  const [busy, setBusy] = useState(false)
  const load = () => api<{ emails: string[] }>('/api/admin/users').then((r) => setEmails(r.emails))
  useEffect(() => {
    document.title = 'Admin · Rep Battle'
    load().catch(() => {}).finally(() => setChecking(false))
  }, [])

  async function signIn(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setProblem('')
    try {
      await api('/api/admin/login', { email, password })
      setPassword('')
      await load()
    } catch (e) {
      setProblem(e instanceof ApiError ? e.message : 'Couldn’t sign in.')
    } finally {
      setBusy(false)
    }
  }
  async function signOut() {
    await api('/api/admin/logout', {}).catch(() => {})
    setEmails(null)
  }

  return <main className="page admin">
    <header className="page-head"><div className="text">
      <span className="eyebrow">Rep Battle</span>
      <h1 className="page-title">Admin</h1>
    </div></header>
    {checking ? <p className="muted" role="status">Loading…</p> : emails === null
      ? <form className="card stack" onSubmit={signIn} style={{ maxWidth: 420 }}>
        <label className="field"><span>Email</span>
          <input className="input" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <label className="field"><span>Password</span>
          <input className="input" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></label>
        {problem && <p className="note bad" role="alert">{problem}</p>}
        <button className="btn primary" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
      </form>
      : <section className="card stack" aria-label="User emails" style={{ maxWidth: 560 }}>
        <div className="records-head">
          <h2 className="card-title">User emails</h2>
          <span className="badge">{emails.length}</span>
        </div>
        {emails.length === 0 ? <p className="muted small">No accounts with an email yet. Guests don’t have one.</p>
          : <ol className="admin-emails">{emails.map((e) => <li key={e}>{e}</li>)}</ol>}
        <button type="button" className="btn small" onClick={() => void signOut()}>Sign out</button>
      </section>}
  </main>
}
