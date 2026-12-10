import { useEffect, useState, type CSSProperties } from 'react'
import type { Me } from '../account/types'
import { Avatar } from '../app/Avatar'
import { Close, Robot } from '../app/icons'
import type { Range, Search } from '../battle/protocol'
import type { Battle } from '../battle/useBattle'
import { exerciseLabel } from '../pages/Home'

const TIPS = [
  'Prop your phone up low, about two metres away.',
  'Only full reps count. Go all the way down and all the way back up.',
  'Keep your shoulders, elbows and hands in view for push-ups.',
  'Turn side-on for squats, with your whole body in view.',
  'You get twenty seconds to get ready once someone is found.',
  'Tie? Both of you keep your rating.',
]
const RANGES: { value: Range; label: string }[] = [
  { value: 100, label: 'Close' }, { value: 500, label: 'Wider' }, { value: 'any', label: 'Anyone' },
]
const clock = (ms: number) => {
  const seconds = Math.max(0, Math.floor(ms / 1000))
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

export function Matchmaking({ me, battle, search, onRange }: { me: Me; battle: Battle; search: Search; onRange: (range: Range) => void }) {
  const [now, setNow] = useState(battle.serverNow)
  useEffect(() => {
    const timer = window.setInterval(() => setNow(battle.serverNow()), 250)
    return () => window.clearInterval(timer)
  }, [battle])
  const waited = now - search.since
  const tip = TIPS[Math.floor(waited / 6000) % TIPS.length]
  const elo = (battle.profile ?? me).ratings[search.exercise].elo
  return <main className="fullscreen">
    <div className="fullscreen-top">
      <span className="badge">{exerciseLabel(search.exercise)} · ranked</span>
      <button type="button" className="icon-btn" aria-label="Cancel search" onClick={() => battle.act({ type: 'leave' })}><Close /></button>
    </div>
    <section className="searching" aria-live="polite">
      <div className="radar" aria-hidden="true">
        <span className="ring" /><span className="ring" /><span className="ring" />
        <span className="sweep" />
        <span className="orbit"><i /><i /><i /></span>
        <Avatar name={me.name} avatar={me.avatar} color={me.color} size={84} />
      </div>
      <div className="stack" style={{ gap: 8 }}>
        <h1><span className="dots">Finding your opponent</span></h1>
        <div className="search-meta">
          <span className="badge num">{clock(waited)}</span>
          <span className="badge">{elo} Elo</span>
          <span className="badge">{search.range === 'any' ? 'Any rating' : `±${search.range}`}</span>
        </div>
      </div>
      <div className="search-panel">
        <div className="segmented" role="group" aria-label="Who you can face">
          {RANGES.map((r) => <button key={r.label} type="button" aria-pressed={search.range === r.value} disabled={!battle.online}
            onClick={() => { onRange(r.value); battle.act({ type: 'range', range: r.value }) }}>{r.label}</button>)}
        </div>
        {waited > 8000 && <div className="bot-offer">
          <span className="avatar" style={{ '--size': '40px', background: 'var(--accent)' } as CSSProperties}><Robot /></span>
          <span className="text"><span>Quiet right now?</span><span>Race Rep Bot while you wait. It’s unranked.</span></span>
          <button type="button" className="btn small primary" onClick={() => battle.act({ type: 'bot', exercise: search.exercise })}>Race</button>
        </div>}
        <p className="tip" key={tip}>{tip}</p>
      </div>
    </section>
    <div className="fullscreen-bottom">
      <button type="button" className="btn ghost" onClick={() => battle.act({ type: 'leave' })}>Cancel search</button>
    </div>
  </main>
}
