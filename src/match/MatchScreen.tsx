import { useEffect, useMemo, useRef, useState } from 'react'
import { formatKcal, repsKcal, weightFor } from '../account/health'
import type { Me } from '../account/types'
import { api } from '../app/api'
import { Avatar } from '../app/Avatar'
import { Check, Close, Copy, Crown, Robot, Share } from '../app/icons'
import { MatchCamera } from '../battle/MatchCamera'
import type { BattlePlayer, MatchView, Range } from '../battle/protocol'
import type { Battle } from '../battle/useBattle'
import { QrCode } from '../duel/QrCode'
import { exerciseLabel } from '../pages/Home'

const settled = (match: MatchView) => ['result', 'cancelled', 'no-contest'].includes(match.phase)
const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`

export function MatchScreen({ me, battle, match, range }: { me: Me; battle: Battle; match: MatchView; range: Range }) {
  const [now, setNow] = useState(battle.serverNow)
  useEffect(() => {
    if (settled(match)) return
    const timer = window.setInterval(() => setNow(battle.serverNow()), 100)
    return () => window.clearInterval(timer)
  }, [battle, match])
  const [intro, setIntro] = useState<string | null>(null)
  const shown = useRef<string | null>(null)
  useEffect(() => {
    if (match.phase !== 'ready' || shown.current === match.id || match.players.length < 2) return
    shown.current = match.id
    setIntro(match.id)
    const timer = window.setTimeout(() => setIntro(null), 2800)
    return () => window.clearTimeout(timer)
  }, [match.id, match.phase, match.players.length])

  const done = settled(match)
  const you = match.players[match.you]
  const them = match.players[1 - match.you]
  const kind = match.ranked ? 'Ranked' : match.bot ? 'Rep Bot' : 'Friendly'
  const left = Math.max(0, Math.ceil((match.endsAt - now) / 1000))
  const phaseText = {
    waiting: 'Waiting for your friend', ready: 'Get ready', countdown: 'Starting', live: 'Live',
    result: 'Final score', cancelled: 'Cancelled', 'no-contest': 'No contest',
  }[match.phase]

  function leave() {
    battle.act({ type: 'leave' })
  }

  return <main className="match">
    <div className="match-top">
      <button type="button" className="icon-btn" onClick={leave}
        aria-label={match.phase === 'live' ? 'Give up' : done ? 'Back home' : 'Leave match'}><Close /></button>
      <div className="what"><span>{exerciseLabel(match.exercise)} · {kind}</span><span>{phaseText}</span></div>
      <span className="spacer" aria-hidden="true" />
    </div>

    {match.phase === 'waiting' ? (match.invitee ? <FriendWait match={match} onCancel={leave} /> : <Invite match={match} onCancel={leave} />)
      : done ? <Result me={me} match={match} battle={battle} range={range} />
      : <>
        <Scoreboard match={match} you={you} them={them} now={now} left={left} />
        <div className="match-body">
          <MatchCamera key={match.id} match={match} online={battle.online} now={now} serverNow={battle.serverNow} send={battle.send} />
        </div>
      </>}

    {intro === match.id && them && <div className="versus" onClick={() => setIntro(null)} role="presentation">
      <span className="eyebrow found">{match.bot ? 'Rep Bot is ready' : match.ranked ? 'Match found' : 'Your friend is here'}</span>
      <div className="versus-row">
        <div className="who left">
          <Avatar name={you.name} avatar={you.avatar} color={you.color} size={96} className="on-dark" />
          <span className="name">{you.name}</span>
          <span className="meta">{match.ranked ? `${you.elo} Elo` : you.level ?? 'You'}</span>
        </div>
        <span className="vs">VS</span>
        <div className="who right">
          <Avatar name={them.name} avatar={them.avatar} color={them.color} size={96} bot={them.bot} className="on-dark" />
          <span className="name">{them.name}</span>
          <span className="meta">{them.bot ? `${them.level ?? 'Mover'} pace` : match.ranked ? `${them.elo} Elo` : them.level ?? ''}</span>
        </div>
      </div>
      <p className="caption">{exerciseLabel(match.exercise)} · 30 seconds · most reps wins</p>
    </div>}
  </main>
}

function Scoreboard({ match, you, them, now, left }: {
  match: MatchView; you: BattlePlayer; them?: BattlePlayer; now: number; left: number
}) {
  const total = you.score + (them?.score ?? 0)
  const share = total ? (you.score / total) * 100 : 50
  const middle = match.phase === 'live'
    ? <><span className="live">LIVE</span><span className="clock num">{clock(left)}</span></>
    : match.phase === 'ready'
      ? <><span className="vs">VS</span><span className="tiny faint num">{Math.max(0, Math.ceil((match.readyBy - now) / 1000))} s</span></>
      : match.phase === 'countdown' ? <span className="vs">GET SET</span>
      : <span className="vs">FINAL</span>
  return <section className="scoreboard" aria-label="Score">
    <Side player={you} you ranked={match.ranked} showReady={match.phase === 'ready'} />
    <div className="middle">{middle}</div>
    {them ? <Side player={them} ranked={match.ranked} showReady={match.phase === 'ready'} /> : <div />}
    <div className="tug" aria-hidden="true"><span style={{ width: `${share}%` }} /></div>
  </section>
}

function Side({ player, you = false, ranked, showReady }: { player: BattlePlayer; you?: boolean; ranked: boolean; showReady: boolean }) {
  const detail = player.bot ? `${player.level ?? 'Mover'} pace` : ranked ? `${player.elo} Elo` : player.level ?? ''
  const meta = !player.connected ? 'Reconnecting…' : you ? ['You', detail].filter(Boolean).join(' · ') : detail
  return <div className="side">
    <span className="avatar-wrap">
      <Avatar name={player.name} avatar={player.avatar} color={player.color} size={52} bot={player.bot} className={you ? 'ring' : ''} />
      {showReady && player.ready && <span className="check" aria-label="Ready"><Check /></span>}
    </span>
    <span className="name">{player.name}</span>
    <span className="meta">{meta}</span>
    <output className="score bump" key={player.score} aria-label={`${you ? 'Your' : `${player.name}’s`} score`}>{player.score}</output>
  </div>
}

function Result({ me, match, battle, range }: { me: Me; match: MatchView; battle: Battle; range: Range }) {
  const you = match.players[match.you]
  const them = match.players[1 - match.you]
  const won = match.phase === 'result' && match.winner === match.you
  const lost = match.phase === 'result' && match.winner !== null && match.winner !== match.you
  const title = match.phase === 'cancelled' ? 'Match cancelled'
    : match.phase === 'no-contest' ? 'No contest'
    : won ? 'You won' : lost ? `${them?.name ?? 'They'} won` : 'It’s a draw'
  const after = match.ratings[match.you]
  const delta = match.ranked && match.phase === 'result' && after !== undefined ? after - you.elo : null
  return <div className="result-wrap">
    {won && <Confetti />}
    <section className={`result-card ${won ? 'win' : ''}`} role="status">
      <h2>{title}</h2>
      {match.reason && <p className="muted">{match.reason}</p>}
      {match.phase === 'result' && them && <div className="podium">
        <Finalist player={you} label="You" crown={won} me={me} />
        <Finalist player={them} label={them.name} crown={lost} />
      </div>}
      {delta !== null && <span className={`delta ${delta > 0 ? 'up' : ''}`}>
        {delta > 0 ? '+' : delta < 0 ? '−' : '±'}{Math.abs(delta)} Elo · now {after}</span>}
      {!match.ranked && match.phase === 'result' && <p className="muted small">
        {match.bot ? 'Rep Bot races are just for practice. Your rating stays the same.' : 'Friendly matches don’t change your rating.'}</p>}
      {match.phase === 'result' && you.score > 0 && <p className="muted small">
        {you.score} {match.exercise === 'pushup' ? (you.score === 1 ? 'push-up' : 'push-ups') : (you.score === 1 ? 'squat' : 'squats')} added to your records, about {formatKcal(repsKcal(match.exercise, you.score, weightFor(me.body)))} kcal.</p>}
    </section>
    <div className="actions">
      {match.ranked && <button type="button" className="btn accent big" disabled={!battle.online}
        onClick={() => battle.act({ type: 'queue', exercise: match.exercise, range })}>Find another match</button>}
      {match.bot && <button type="button" className="btn accent big" disabled={!battle.online}
        onClick={() => battle.act({ type: 'bot', exercise: match.exercise })}><Robot /> Race again</button>}
      {!match.ranked && !match.bot && <button type="button" className="btn primary big" disabled={!battle.online}
        onClick={() => battle.act({ type: 'invite', exercise: match.exercise })}>New invite</button>}
      <button type="button" className="btn big" onClick={() => battle.act({ type: 'leave' })}>Back home</button>
    </div>
  </div>
}

function Finalist({ player, label, crown, me }: { player: BattlePlayer; label: string; crown: boolean; me?: Me }) {
  return <div className="who">
    {crown ? <Crown className="crown" /> : <span style={{ height: 22 }} />}
    <Avatar name={player.name} avatar={me?.avatar ?? player.avatar} color={player.color} size={72} bot={player.bot} />
    <span className="final num">{player.score}</span>
    <span>{label}</span>
  </div>
}

function Confetti() {
  const pieces = useMemo(() => Array.from({ length: 36 }, (_, i) => ({
    left: Math.random() * 100, delay: Math.random() * 0.6, hue: ['#c9f04f', '#1d3a2e', '#ffd21f', '#f1dbe2', '#d6e6ec'][i % 5],
    rotate: Math.random() * 180,
  })), [])
  return <div className="confetti" aria-hidden="true">
    {pieces.map((p, i) => <i key={i} style={{ left: `${p.left}%`, background: p.hue, animationDelay: `${p.delay}s`, transform: `rotate(${p.rotate}deg)` }} />)}
  </div>
}

/** Waiting for one friend to accept an in-app invite. */
function FriendWait({ match, onCancel }: { match: MatchView; onCancel: () => void }) {
  const friend = match.invitee!
  return <section className="stack" style={{ gap: 18, width: 'min(100%, 420px)', margin: '0 auto', textAlign: 'center', justifyItems: 'center' }}>
    <Avatar name={friend.name} avatar={friend.avatar} color={friend.color} size={96} />
    <div className="stack" style={{ gap: 6 }}>
      <h1 style={{ fontSize: '1.75rem' }}>Invite sent to {friend.name.split(' ')[0]}</h1>
      <p className="muted">A friendly {exerciseLabel(match.exercise).toLowerCase()} match. When they tap Accept, you both go to the Ready screen.</p>
    </div>
    <p className="small muted row" style={{ justifyContent: 'center' }}><span className="spinner" style={{ width: 14, height: 14 }} /> Waiting for them to accept</p>
    <button type="button" className="btn ghost" onClick={onCancel}>Cancel invite</button>
  </section>
}

function Invite({ match, onCancel }: { match: MatchView; onCancel: () => void }) {
  const [origin, setOrigin] = useState(location.origin)
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    // A localhost link is no use on a friend's phone; use the ngrok address if there is one.
    if (!/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)) return
    let live = true
    const look = () => api<{ origin: string | null }>('/api/public-origin')
      .then(({ origin: found }) => { if (live && found) setOrigin(found) }).catch(() => {})
    void look()
    const timer = window.setInterval(look, 4000)
    return () => { live = false; window.clearInterval(timer) }
  }, [])
  const link = `${origin}/?battle=${match.code}`
  const local = /^http:\/\/(localhost|127\.0\.0\.1|\[::1\])/.test(origin)
  async function copy() {
    try {
      await navigator.clipboard.writeText(link)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      setCopied(false)
    }
  }
  return <section className="stack" style={{ gap: 16, width: 'min(100%, 460px)', margin: '0 auto', textAlign: 'center' }}>
    <div className="stack" style={{ gap: 6 }}>
      <h1 style={{ fontSize: '1.875rem' }}>Invite a friend</h1>
      <p className="muted">They open the link or scan the code, then you both get ready.</p>
    </div>
    <div className="invite-box">
      <span className="eyebrow">Invite code</span>
      <span className="invite-code">{match.code}</span>
      <QrCode text={link} />
      <span className="invite-link">{link}</span>
      {local && <span className="tiny faint">This link only works on this computer. Start ngrok to play from another phone.</span>}
    </div>
    <div className="actions">
      <button type="button" className="btn primary" onClick={() => void copy()}>{copied ? <><Check /> Copied</> : <><Copy /> Copy link</>}</button>
      {'share' in navigator && <button type="button" className="btn" onClick={() =>
        void navigator.share({ title: 'Rep Battle', text: `Battle me on Rep Battle. Code ${match.code}`, url: link }).catch(() => {})}>
        <Share /> Share</button>}
    </div>
    <p className="small muted row" style={{ justifyContent: 'center' }}><span className="spinner" style={{ width: 14, height: 14 }} /> Waiting for them to join</p>
    <button type="button" className="btn ghost" onClick={onCancel}>Cancel invite</button>
  </section>
}
