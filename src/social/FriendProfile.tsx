import { Avatar } from '../app/Avatar'
import { ArrowLeft, Flame } from '../app/icons'
import { Link } from '../app/router'
import type { Battle } from '../battle/useBattle'
import { getFriend } from './api'
import { useSocial } from './Friends'

const days = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`

export function FriendProfilePage({ id, battle }: { id: string; battle: Battle }) {
  const { data: friend, error } = useSocial(() => getFriend(id), battle, [id])
  return <main className="page social">
    <Link to="/friends" className="back-link"><ArrowLeft /> Friends</Link>
    {error && <p className="note bad" role="alert">{error}</p>}
    {!friend ? !error && <p className="muted" role="status">Loading their profile…</p> : <>
      <header className="friend-hero">
        <Avatar name={friend.name} avatar={friend.avatar} color={friend.color} size={88} />
        <div className="stack" style={{ gap: 4 }}>
          <h1 className="page-title">{friend.name}</h1>
          <span className="muted">{friend.level ? `${friend.level} level` : 'New player'}</span>
        </div>
      </header>

      <section className="card stack" aria-label="Workout streak">
        <div className="records-head">
          <h2 className="card-title">Workout streak</h2>
          {friend.workout.activeToday && <span className="badge accent">Trained today</span>}
        </div>
        <div className="trio">
          <div className="stat"><span className="label">Current</span><span className="value"><Flame /> {friend.workout.current}<small>{friend.workout.current === 1 ? ' day' : ' days'}</small></span></div>
          <div className="stat"><span className="label">Longest</span><span className="value">{friend.workout.longest}<small>{friend.workout.longest === 1 ? ' day' : ' days'}</small></span></div>
        </div>
        <p className="small muted">Days in a row with any saved training: sets, camera games or program lessons. This is separate from challenge streaks, so missing one challenge day doesn’t mean they skipped training.</p>
      </section>

      <section className="card stack" aria-label="Shared challenges">
        <h2 className="card-title">Shared challenges</h2>
        {friend.shared.length === 0
          ? <p className="small muted">No challenges together yet. Start one from Friends with Create challenge.</p>
          : <ul className="challenge-list">{friend.shared.map((c) => <li key={c.id}>
            <Link to={`/challenges/${c.id}`} className="challenge-link">
              <span className="stack" style={{ gap: 2, flex: 1 }}>
                <span>{c.title}</span>
                <span className="small muted">{c.status === 'open' ? 'Starting once two people join'
                  : `Challenge streak: theirs ${days(c.theirStreak)}, yours ${days(c.yourStreak)}`}</span>
              </span>
              <span className={`badge ${c.status === 'active' ? 'accent' : ''}`}>{c.status === 'active' ? 'Live' : c.status === 'open' ? 'Starting' : 'Done'}</span>
            </Link>
          </li>)}</ul>}
      </section>
    </>}
  </main>
}
