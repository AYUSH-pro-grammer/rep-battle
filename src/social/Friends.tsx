import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import type { Me } from '../account/types'
import { Avatar } from '../app/Avatar'
import { ArrowLeft, Check, Copy, Plus, Users } from '../app/icons'
import { Link, navigate } from '../app/router'
import type { Battle } from '../battle/useBattle'
import type { Exercise } from '../engine/types'
import { EXERCISES } from '../pages/Home'
import { addFriend, answerFriend, challengeAction, getFriends } from './api'
import { challengeTerms, zoneName, type ChallengeSummary, type FriendLook, type FriendsReply } from './shared'

/** Fetches again whenever the live connection says friends or challenges changed, and every 15 s. */
export function useSocial<T>(load: () => Promise<T>, battle: Battle, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState('')
  const loader = useRef(load)
  loader.current = load
  const refresh = useCallback(() => loader.current().then((d) => { setData(d); setError('') }).catch((e: Error) => setError(e.message)), [])
  useEffect(() => {
    void refresh()
    const timer = window.setInterval(() => void refresh(), 15_000)
    return () => window.clearInterval(timer)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refresh, battle.social, ...deps])
  return { data, setData, error, refresh }
}

export function Friends({ me, battle, onToast }: { me: Me; battle: Battle; onToast: (text: string) => void }) {
  const { data, setData, error } = useSocial(getFriends, battle)
  const [adding, setAdding] = useState(() => new URLSearchParams(location.search).has('add'))
  const pending = (data?.incoming.length ?? 0) + (data?.invites.length ?? 0) + battle.invites.length

  return <main className="page social">
    <Link to="/" className="back-link"><ArrowLeft /> Battle</Link>
    <header className="page-head">
      <div className="text">
        <span className="eyebrow">Battle</span>
        <h1 className="page-title">Friends</h1>
        <p className="muted">Add friends by code, send them a match, or start a group challenge.</p>
      </div>
    </header>
    <div className="social-actions">
      <button type="button" className="btn primary big" aria-expanded={adding} onClick={() => setAdding(!adding)}><Plus /> Add friend</button>
      <Link to="/challenges/new" className="btn big"><Users /> Create challenge</Link>
    </div>
    {adding && data && <AddFriend code={data.code} onAdded={(next, text) => { setData(next); onToast(text); setAdding(false) }} />}
    {error && <p className="note bad" role="alert">{error}</p>}
    {!data ? <p className="muted" role="status">Loading your friends…</p> : <div className="stack" style={{ gap: 16 }}>
      {pending > 0 && <h2 className="section-title">Waiting for you</h2>}
      {battle.invites.map((invite) => <section key={invite.id} className="card invite-card" aria-label="Match invite">
        <Avatar name={invite.from.name} avatar={invite.from.avatar} color={invite.from.color} size={44} />
        <span className="stack" style={{ gap: 2, flex: 1 }}>
          <span>{invite.from.name} wants a {EXERCISES.find((e) => e.id === invite.exercise)!.one} match</span>
          <span className="small muted">Friendly, 30 seconds. Your rating stays the same.</span>
        </span>
        <span className="row">
          <button type="button" className="btn small" onClick={() => battle.act({ type: 'decline', id: invite.id })}>Decline</button>
          <button type="button" className="btn primary small" onClick={() => battle.act({ type: 'accept', id: invite.id })}>Accept</button>
        </span>
      </section>)}
      {data.incoming.map((person) => <section key={person.id} className="card invite-card" aria-label={`Friend request from ${person.name}`}>
        <Avatar name={person.name} avatar={person.avatar} color={person.color} size={44} />
        <span className="stack" style={{ gap: 2, flex: 1 }}>
          <span>{person.name}</span>
          <span className="small muted">Wants to be friends{person.level ? ` · ${person.level}` : ''}</span>
        </span>
        <span className="row">
          <button type="button" className="btn small" onClick={() => void answerFriend(person.id, false).then(setData)}>Decline</button>
          <button type="button" className="btn primary small" onClick={() => void answerFriend(person.id, true)
            .then((next) => { setData(next); onToast(`You and ${person.name.split(' ')[0]} are friends now`) })}>Accept</button>
        </span>
      </section>)}
      {data.invites.map((c) => <ChallengeInvite key={c.id} challenge={c} onDone={(joined) => {
        if (joined) navigate(`/challenges/${c.id}`)
        else void getFriends().then(setData)
      }} />)}

      <section className="card stack" aria-label="Your friends">
        <div className="records-head">
          <h2 className="card-title">Your friends</h2>
          <span className="badge">{data.friends.length}</span>
        </div>
        {data.friends.length === 0
          ? <div className="empty"><Users /><span>No friends yet. Tap Add friend and share your code <span className="num">{data.code}</span>.</span></div>
          : <ul className="friend-list">{data.friends.map((f) => <FriendRow key={f.id} friend={f} battle={battle} />)}</ul>}
        {data.outgoing.length > 0 && <p className="small muted">Waiting for {data.outgoing.map((p) => p.name).join(', ')} to accept.</p>}
      </section>

      {data.challenges.length > 0 && <section className="card stack" aria-label="Your challenges">
        <h2 className="card-title">Your challenges</h2>
        <ul className="challenge-list">{data.challenges.map((c) => <li key={c.id}>
          <Link to={`/challenges/${c.id}`} className="challenge-link">
            <span className="stack" style={{ gap: 2, flex: 1 }}>
              <span>{c.title}</span>
              <span className="small muted">{c.status === 'open' ? `Waiting for a friend to join · ${c.invited} invited`
                : c.status === 'done' ? 'Finished' : `${c.joined} in · ${zoneName(c.tz)}`}</span>
            </span>
            <span className={`badge ${c.status === 'active' ? 'accent' : ''}`}>{c.status === 'active' ? 'Live' : c.status === 'open' ? 'Starting' : 'Done'}</span>
          </Link>
        </li>)}</ul>
      </section>}
      <p className="fine" style={{ textAlign: 'left' }}>Signed in as {me.name}. Only friends see your streaks and challenge posts.</p>
    </div>}
  </main>
}

function AddFriend({ code, onAdded }: { code: string; onAdded: (next: FriendsReply, text: string) => void }) {
  const [value, setValue] = useState('')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const [copied, setCopied] = useState(false)
  async function submit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setProblem('')
    try {
      const next = await addFriend(value)
      onAdded(next, next.accepted ? 'You’re friends now' : 'Friend request sent')
    } catch (e) {
      setProblem((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(code)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } catch { /* clipboard blocked */ }
  }
  return <section className="card stack add-friend" aria-label="Add friend">
    <div className="stack" style={{ gap: 6 }}>
      <span className="eyebrow">Your friend code</span>
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <span className="friend-code num" aria-label={`Your friend code is ${code.split('').join(' ')}`}>{code}</span>
        <button type="button" className="btn small" onClick={() => void copy()}>{copied ? <><Check /> Copied</> : <><Copy /> Copy</>}</button>
      </div>
      <span className="small muted">Send this to a friend. When they enter it, you get a request to accept.</span>
    </div>
    <form className="join-row" onSubmit={submit}>
      <input className="input code" aria-label="Friend’s code" placeholder="Their code" maxLength={6} value={value}
        autoComplete="off" autoCapitalize="characters" spellCheck={false}
        onChange={(e) => setValue(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))} />
      <button className="btn primary" disabled={busy || value.length !== 6}>Send request</button>
    </form>
    {problem && <p className="note bad" role="alert">{problem}</p>}
  </section>
}

function FriendRow({ friend, battle }: { friend: FriendLook; battle: Battle }) {
  const [picking, setPicking] = useState(false)
  const [exercise, setExercise] = useState<Exercise>('pushup')
  const ready = battle.online && Boolean(battle.profile)
  return <li className="friend-row">
    <div className="row" style={{ gap: 12 }}>
      <Avatar name={friend.name} avatar={friend.avatar} color={friend.color} size={44} />
      <span className="stack" style={{ gap: 2, flex: 1, minWidth: 0 }}>
        <span className="ellipsis">{friend.name}</span>
        <span className="small muted">{friend.level ?? 'New player'}</span>
      </span>
    </div>
    <div className="row friend-buttons">
      <Link to={`/friends/${friend.id}`} className="btn small">View profile</Link>
      <button type="button" className="btn primary small" aria-expanded={picking} onClick={() => setPicking(!picking)}>Challenge to match</button>
    </div>
    {picking && <div className="match-pick">
      <div className="segmented" role="group" aria-label={`Exercise for ${friend.name}`}>
        {EXERCISES.map((e) => <button key={e.id} type="button" aria-pressed={exercise === e.id} onClick={() => setExercise(e.id)}>{e.label}</button>)}
      </div>
      <button type="button" className="btn accent block" disabled={!ready}
        onClick={() => battle.act({ type: 'friend-match', friend: friend.id, exercise })}>
        {ready ? `Send ${EXERCISES.find((e) => e.id === exercise)!.one} invite` : 'Connecting…'}
      </button>
      <span className="tiny faint">Friendly, 30 seconds. When {friend.name.split(' ')[0]} accepts, you both go to the Ready screen.</span>
    </div>}
  </li>
}

export function ChallengeInvite({ challenge: c, onDone }: { challenge: ChallengeSummary; onDone: (joined: boolean) => void }) {
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  async function answer(join: boolean) {
    setBusy(true)
    try {
      await challengeAction(c.id, join ? 'join' : 'decline')
      onDone(join)
    } catch (e) {
      setProblem((e as Error).message)
      setBusy(false)
    }
  }
  return <section className="card stack terms-card" aria-label={`Challenge invite from ${c.owner.name}`}>
    <div className="row" style={{ gap: 12 }}>
      <Avatar name={c.owner.name} avatar={c.owner.avatar} color={c.owner.color} size={40} />
      <span className="stack" style={{ gap: 2 }}>
        <span>{c.owner.name} invited you to a challenge</span>
        <span className="small muted">{c.title} · {c.joined} joined</span>
      </span>
    </div>
    <ul className="terms">{challengeTerms(c).map((line) => <li key={line}>{line}</li>)}</ul>
    {problem && <p className="note bad" role="alert">{problem}</p>}
    <div className="row">
      <button type="button" className="btn" disabled={busy} onClick={() => void answer(false)}>Decline</button>
      <button type="button" className="btn primary" style={{ flex: 1 }} disabled={busy} onClick={() => void answer(true)}>Join</button>
    </div>
  </section>
}
