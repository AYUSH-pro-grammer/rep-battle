import { useCallback, useEffect, useRef, useState } from 'react'
import type { Me } from '../account/types'
import { Onboarding } from '../auth/Onboarding'
import { Welcome } from '../auth/Welcome'
import type { Range } from '../battle/protocol'
import { useBattle } from '../battle/useBattle'
import type { Exercise } from '../engine/types'
import { MatchScreen } from '../match/MatchScreen'
import { Matchmaking } from '../match/Matchmaking'
import { Games } from '../pages/Games'
import { Health } from '../pages/Health'
import { Home } from '../pages/Home'
import { Profile } from '../pages/Profile'
import { MentorPage } from '../pages/MentorPage'
import { ProgramDetail, Programs } from '../pages/Programs'
import { isProgram } from '../programs/curriculum'
import { ProgramSession } from '../programs/Session'
import { ProgramSetup } from '../programs/Setup'
import { Train } from '../pages/Train'
import { AdminPage } from '../pages/Admin'
import { Avatar } from './Avatar'
import { ChallengePage, MemePage } from '../social/Challenge'
import { FriendProfilePage } from '../social/FriendProfile'
import { Friends } from '../social/Friends'
import { NewChallenge } from '../social/NewChallenge'
import { EXERCISES } from '../pages/Home'
import { api, type UserReply } from './api'
import { Bolt, Check, Close } from './icons'
import { usePath } from './router'
import { Shell, tabFor } from './Shell'
import './app.css'

type Config = { google: string | null }

/** /admin is its own page, outside the player sign-in. */
export function Root() {
  return usePath() === '/admin' ? <AdminPage /> : <Site />
}

function Site() {
  const [me, setMe] = useState<Me | null | undefined>()
  const [config, setConfig] = useState<Config>({ google: null })
  const [failed, setFailed] = useState(false)
  const load = useCallback(() => {
    setFailed(false)
    Promise.all([api<UserReply>('/api/me'), api<Config>('/api/config')])
      .then(([{ user }, settings]) => {
        setConfig(settings)
        setMe(user)
      })
      .catch(() => setFailed(true))
  }, [])
  useEffect(load, [load])

  if (me === undefined) {
    return <div className="splash">
      {failed
        ? <div className="stack" style={{ justifyItems: 'center', textAlign: 'center', padding: 24 }}>
          <span className="brand-mark"><Bolt /></span>
          <p className="muted">Can’t reach Rep Battle. Check your connection.</p>
          <button type="button" className="btn primary" onClick={load}>Try again</button>
        </div>
        : <span className="brand-mark" role="status" aria-label="Loading"><Bolt /></span>}
    </div>
  }
  if (!me) return <Welcome google={config.google} onUser={setMe} />
  if (!me.onboarded) {
    return <Onboarding me={me} onDone={setMe}
      onSignOut={() => void api<UserReply>('/api/auth/logout', {}).catch(() => {}).finally(() => setMe(null))} />
  }
  return <SignedIn key={me.id} me={me} google={config.google} setMe={setMe} />
}

function remembered<T>(key: string, allowed: readonly T[], fallback: T): T {
  try {
    const value = JSON.parse(localStorage.getItem(key) ?? 'null')
    return allowed.includes(value) ? value : fallback
  } catch {
    return fallback
  }
}
function remember(key: string, value: unknown) {
  try { localStorage.setItem(key, JSON.stringify(value)) } catch { /* private mode */ }
}

function SignedIn({ me, google, setMe }: { me: Me; google: string | null; setMe: (user: Me | null) => void }) {
  const battle = useBattle(me.id, () => setMe(null))
  const path = usePath()
  const [exercise, setExerciseState] = useState<Exercise>(() => remembered('rb-exercise', ['pushup', 'squat'] as const, 'pushup'))
  const [range, setRangeState] = useState<Range>(() => remembered('rb-range', [100, 500, 'any'] as const, 500))
  const [editing, setEditing] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  const setExercise = (next: Exercise) => { setExerciseState(next); remember('rb-exercise', next) }
  const setRange = (next: Range) => { setRangeState(next); remember('rb-range', next) }
  // Ratings and level change during matches; the live connection has the newest.
  const view: Me = battle.profile ? { ...me, ratings: battle.profile.ratings, level: battle.profile.level } : me

  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(null), 2800)
    return () => window.clearTimeout(timer)
  }, [toast])

  // An invite link (?battle=CODE) joins that match once the connection is up.
  const invite = useRef(new URLSearchParams(location.search).get('battle')?.toUpperCase().replace(/[^0-9A-F]/g, '').slice(0, 6) ?? '')
  const { online, profile, match, search, act } = battle
  useEffect(() => {
    if (!invite.current || !online || !profile || match || search) return
    act({ type: 'join', code: invite.current })
    invite.current = ''
    const url = new URL(location.href)
    url.searchParams.delete('battle')
    history.replaceState(history.state, '', url)
  }, [online, profile, match, search, act])

  const tab = tabFor(path)
  useEffect(() => {
    document.title = match ? 'Match · Rep Battle' : search ? 'Finding a match · Rep Battle' : `${tab === 'Battle' ? 'Battle' : tab} · Rep Battle`
  }, [tab, match, search])

  let screen
  if (editing) {
    screen = <Onboarding me={view} onCancel={() => setEditing(false)}
      onDone={(user) => { setMe(user); setEditing(false); setToast('Answers saved') }} />
  } else if (/^\/programs\/[a-z]+\/start$/.test(path) && isProgram(path.split('/')[2])) {
    screen = <ProgramSetup key={path} id={path.split('/')[2] as 'handstand'} me={view} onUser={setMe} />
  } else if (match) {
    screen = <MatchScreen me={view} battle={battle} match={match} range={range} />
  } else if (search) {
    screen = <Matchmaking me={view} battle={battle} search={search} onRange={setRange} />
  } else {
    let page
    if (path === '/train' || path === '/practice/pushup') page = <Train key="pushup" exercise="pushup" me={view} onSaved={setToast} />
    else if (path === '/train/squats' || path === '/practice/squats') page = <Train key="squat" exercise="squat" me={view} onSaved={setToast} />
    else if (path === '/games') page = <Games me={view} />
    else if (path === '/programs') page = <Programs me={view} />
    else if (/^\/programs\/[a-z]+$/.test(path) && isProgram(path.split('/')[2])) page = <ProgramDetail key={path} id={path.split('/')[2] as 'handstand'} me={view} onToast={setToast} />
    else if (/^\/programs\/[a-z]+\/session$/.test(path) && isProgram(path.split('/')[2])) page = <ProgramSession key={path} id={path.split('/')[2] as 'handstand'} me={view} />
    else if (path === '/friends') page = <Friends me={view} battle={battle} onToast={setToast} />
    else if (/^\/friends\/[0-9a-f-]{36}$/.test(path)) page = <FriendProfilePage key={path} id={path.split('/')[2]} battle={battle} />
    else if (path === '/challenges/new') page = <NewChallenge battle={battle} />
    else if (/^\/challenges\/[0-9a-f-]{36}$/.test(path)) page = <ChallengePage key={path} id={path.split('/')[2]} me={view} battle={battle} />
    else if (/^\/challenges\/[0-9a-f-]{36}\/meme$/.test(path)) page = <MemePage key={path} id={path.split('/')[2]} me={view} battle={battle} />
    else if (path === '/mentor') page = <MentorPage me={view} onUser={setMe} onToast={setToast} />
    else if (path === '/health') page = <Health me={view} onUser={setMe} onToast={setToast} />
    else if (path === '/profile') {
      page = <Profile me={view} google={google} onUser={setMe} onEditAnswers={() => setEditing(true)} onToast={setToast} />
    } else page = <Home me={view} battle={battle} exercise={exercise} setExercise={setExercise} range={range} setRange={setRange} />
    screen = <Shell me={view} tab={tab}>{page}</Shell>
  }

  return <>
    {screen}
    {battle.elsewhere && <div className="banner" role="alert">
      <span>Rep Battle is open in another tab.</span>
      <button type="button" className="btn tiny accent" onClick={battle.reconnect}>Use here</button>
    </div>}
    {!battle.elsewhere && battle.error && <div className="banner warn" role="alert">
      <span>{battle.error}</span>
      <button type="button" className="icon-btn bare" aria-label="Dismiss" onClick={battle.clearError}><Close /></button>
    </div>}
    {!match && path !== '/friends' && battle.invites.slice(0, 1).map((invite) => <div key={invite.id} className="banner invite-banner" role="alert">
      <Avatar name={invite.from.name} avatar={invite.from.avatar} color={invite.from.color} size={32} />
      <span>{invite.from.name.split(' ')[0]} wants a {EXERCISES.find((e) => e.id === invite.exercise)!.one} match</span>
      <button type="button" className="btn tiny" onClick={() => battle.act({ type: 'decline', id: invite.id })}>Decline</button>
      <button type="button" className="btn tiny accent" onClick={() => battle.act({ type: 'accept', id: invite.id })}>Accept</button>
    </div>)}
    {toast && <div className="toast" role="status"><Check />{toast}</div>}
  </>
}
