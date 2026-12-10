import type { Me } from '../account/types'
import { Avatar } from '../app/Avatar'
import { Bolt, Shield } from '../app/icons'
import { AuthOptions } from './AuthOptions'

export function Brand({ className = '' }: { className?: string }) {
  return <span className={`brand ${className}`}><span className="brand-mark"><Bolt /></span>Rep Battle</span>
}

export function Welcome({ google, onUser }: { google: string | null; onUser: (user: Me) => void }) {
  const invited = new URLSearchParams(location.search).has('battle')
  return <main className="welcome">
    <section className="welcome-hero">
      <Brand />
      <div>
        <h1>Push-up battles, counted by your camera.</h1>
        <p>Race a friend or anyone online. Thirty seconds, most clean reps wins.</p>
      </div>
      <div className="hero-match" aria-hidden="true">
        <div className="hero-duel">
          <div className="hero-card">
            <Avatar name="You" color={0} size={36} />
            <span className="who">You</span>
            <span className="score">14</span>
          </div>
          <span className="hero-vs">VS</span>
          <div className="hero-card">
            <Avatar name="Rival" color={2} size={36} />
            <span className="who">Rival</span>
            <span className="score">12</span>
          </div>
        </div>
        <div className="hero-caption"><span className="live-dot" />Push-ups · 0:12 left</div>
      </div>
    </section>
    <section className="welcome-panel">
      <div className="auth">
        <div className="stack" style={{ gap: 8 }}>
          <h2>{invited ? 'You’ve been challenged' : 'Get started'}</h2>
          <p className="sub">{invited
            ? 'Sign in or play as a guest, then accept the match.'
            : 'Sign in to keep your rating, records and photo.'}</p>
        </div>
        <AuthOptions google={google} onUser={onUser} />
        <p className="fine row" style={{ justifyContent: 'center', gap: 6 }}>
          <Shield width={14} height={14} /> Video stays on your device. Only rep counts are sent.
        </p>
      </div>
    </section>
  </main>
}
