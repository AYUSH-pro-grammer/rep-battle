import { useEffect, useRef, useState } from 'react'
import type { Me } from '../account/types'
import { Avatar } from '../app/Avatar'
import { ArrowLeft, Camera, Check, Close, Flame, Photo } from '../app/icons'
import { Link, navigate } from '../app/router'
import type { Battle } from '../battle/useBattle'
import { trainPath } from '../pages/Train'
import { challengeAction, getChallenge, shrinkPhoto } from './api'
import { MemeArt, PostCard } from './Cards'
import { ChallengeInvite, useSocial } from './Friends'
import { CAPTION_MAX, challengeTerms, exerciseWord, MEME_CARDS, missText, POST_TEXT_MAX, zoneName, type ChallengeView, type Post } from './shared'

function untilText(ms: number) {
  const minutes = Math.max(0, Math.round(ms / 60_000))
  const h = Math.floor(minutes / 60)
  return h ? `${h} h ${minutes % 60} min` : `${minutes} min`
}

export function ChallengePage({ id, me, battle }: { id: string; me: Me; battle: Battle }) {
  const { data: c, setData, error, refresh } = useSocial(() => getChallenge(id), battle, [id])
  const [, tick] = useState(0)
  useEffect(() => {
    const timer = window.setInterval(() => tick((n) => n + 1), 30_000)
    return () => window.clearInterval(timer)
  }, [])

  if (!c) return <main className="page social">
    <Link to="/friends" className="back-link"><ArrowLeft /> Friends</Link>
    {error ? <p className="note bad" role="alert">{error}</p> : <p className="muted" role="status">Loading the challenge…</p>}
  </main>

  const you = c.members.find((m) => m.id === me.id)
  const joined = c.members.filter((m) => m.status === 'joined')
  const left = you && c.status === 'active' && c.dayNumber ? Math.max(0, c.target - you.today) : 0

  return <main className="page social">
    <Link to="/friends" className="back-link"><ArrowLeft /> Friends</Link>
    <header className="page-head">
      <div className="text">
        <span className="eyebrow">Group challenge · {c.owner.id === me.id ? 'You started it' : `Started by ${c.owner.name}`}</span>
        <h1 className="page-title">{c.title}</h1>
        <p className="muted">{c.status === 'open' ? 'Starts once at least two people have joined.'
          : c.status === 'done' ? `Finished on ${c.endDay}.` : `Days end at midnight ${zoneName(c.tz)}.`}</p>
      </div>
    </header>

    <div className="stack" style={{ gap: 16 }}>
      {c.you === 'invited' && <ChallengeInvite challenge={c} onDone={() => void refresh()} />}

      {c.you === 'joined' && <section className="card stack today-card" aria-label="Today">
        <div className="records-head">
          <h2 className="card-title">Today</h2>
          {c.dayNumber ? <span className="badge">Day {c.dayNumber} of {c.days}</span>
            : <span className="badge">{c.status === 'open' ? 'Not started' : 'Finished'}</span>}
        </div>
        {c.deadline && <p className="small muted">{untilText(c.deadline - Date.now())} left until midnight {zoneName(c.tz)}.</p>}
        {c.status === 'open' && <p className="small muted">{joined.length} joined, {c.invited} invited. Share the challenge with a friend from Friends if they haven’t seen it.</p>}
        <ul className="member-list">{c.members.map((m) => <li key={m.id} className={m.done ? 'done' : ''}>
          <Avatar name={m.name} avatar={m.avatar} color={m.color} size={38} />
          <span className="stack" style={{ gap: 4, flex: 1, minWidth: 0 }}>
            <span className="row" style={{ justifyContent: 'space-between', gap: 8 }}>
              <span className="ellipsis">{m.name}{m.id === me.id ? ' (you)' : ''}</span>
              <span className="num small">{m.status === 'invited' ? 'Invited' : `${m.today}/${c.target}`}{m.done && <Check className="done-tick" />}</span>
            </span>
            {m.status === 'joined' && <span className="meter" role="progressbar" aria-label={`${m.name} today`} aria-valuemin={0}
              aria-valuemax={c.target} aria-valuenow={Math.min(m.today, c.target)}>
              <span style={{ width: `${Math.min(1, m.today / c.target) * 100}%` }} />
            </span>}
            {m.status === 'joined' && <span className="tiny faint"><Flame className="inline-icon" /> Challenge streak {m.streak} {m.streak === 1 ? 'day' : 'days'}{m.best > m.streak ? ` · best ${m.best}` : ''}</span>}
          </span>
        </li>)}</ul>
        {left > 0 && <button type="button" className="btn accent big block" onClick={() => navigate(`${trainPath(c.exercise)}?challenge=${c.id}`)}>
          <Camera /> Finish my {left}</button>}
        {you?.done && <p className="note good">You hit {c.target} today. Your challenge streak is {you.streak} {you.streak === 1 ? 'day' : 'days'}.</p>}
      </section>}

      {c.you === 'joined' && c.meme && <section className="card meme-row" aria-label="Miss-day meme">
        <span className="meme-thumb">{c.meme.on ? (c.meme.image ? <img src={c.meme.image} alt="" /> : <MemeArt card={c.meme.card ?? 'couch'} />) : <Close />}</span>
        <span className="stack" style={{ gap: 2, flex: 1 }}>
          <span>Miss-day meme: {c.meme.on ? 'On' : 'Off'}</span>
          <span className="small muted">{c.meme.on ? 'If you miss a day, this card goes to the group feed.' : 'If you miss a day, only your streak changes. No post.'}</span>
        </span>
        <Link to={`/challenges/${c.id}/meme`} className="btn small">Choose my miss-day meme</Link>
      </section>}

      {c.you === 'joined' && <Composer challenge={c} me={me} onPosted={setData} />}

      <section className="stack" aria-label="Group feed" style={{ gap: 12 }}>
        <h2 className="section-title">Group feed</h2>
        {c.posts.length === 0 ? <p className="small muted">No posts yet. Write the first one.</p>
          : c.posts.map((p) => <PostCard key={p.id} post={p} />)}
      </section>

      {c.you === 'joined' && <details className="card terms-card">
        <summary>The deal you joined</summary>
        <ul className="terms">{challengeTerms(c).map((line) => <li key={line}>{line}</li>)}</ul>
      </details>}
    </div>
  </main>
}

function Composer({ challenge, me, onPosted }: { challenge: ChallengeView; me: Me; onPosted: (c: ChallengeView) => void }) {
  const [text, setText] = useState('')
  const [image, setImage] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const key = useRef(crypto.randomUUID())
  const file = useRef<HTMLInputElement>(null)
  const ready = text.trim().length > 0 || image !== null
  const preview: Post = {
    id: 0, kind: 'post', text: text.trim(), image, meme: null, day: null, at: Date.now(),
    author: { id: me.id, name: me.name ?? 'You', avatar: me.avatar, color: me.color, level: me.level },
  }
  async function pick(files: FileList | null) {
    setProblem('')
    if (!files?.[0]) return
    try { setImage(await shrinkPhoto(files[0])) } catch (e) { setProblem((e as Error).message) }
  }
  async function post() {
    setBusy(true)
    setProblem('')
    try {
      // The same key on a retry means the server keeps one copy.
      onPosted(await challengeAction(challenge.id, 'post', { key: key.current, text, image }))
      key.current = crypto.randomUUID()
      setText('')
      setImage(null)
      if (file.current) file.current.value = ''
    } catch (e) {
      setProblem((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return <section className="card stack composer" aria-label="Write a post">
    <h2 className="card-title">Write a post</h2>
    <textarea className="input" rows={3} maxLength={POST_TEXT_MAX} placeholder="How did today go?" value={text}
      aria-label="Post text" onChange={(e) => setText(e.target.value)} />
    <div className="row" style={{ justifyContent: 'space-between' }}>
      <label className="btn small">
        <Photo /> {image ? 'Change photo' : 'Add photo'}
        <input ref={file} type="file" accept="image/*" className="visually-hidden" onChange={(e) => void pick(e.target.files)} />
      </label>
      {image && <button type="button" className="btn ghost small" onClick={() => { setImage(null); if (file.current) file.current.value = '' }}>Remove photo</button>}
      <span className="tiny faint">{text.length}/{POST_TEXT_MAX}</span>
    </div>
    {ready && <div className="stack" style={{ gap: 6 }}>
      <span className="eyebrow">Preview</span>
      <PostCard post={preview} preview />
    </div>}
    {problem && <p className="note bad" role="alert">{problem}</p>}
    <button type="button" className="btn primary block" disabled={!ready || busy} onClick={() => void post()}>
      {busy ? <><span className="spinner" /> Posting</> : 'Post'}</button>
    <span className="tiny faint">Only people in this challenge see posts.</span>
  </section>
}

export function MemePage({ id, me, battle }: { id: string; me: Me; battle: Battle }) {
  const { data: c, error } = useSocial(() => getChallenge(id), battle, [id])
  const [on, setOn] = useState<boolean | null>(null)
  const [card, setCard] = useState<string>('couch')
  const [image, setImage] = useState<string | null>(null)
  const [kept, setKept] = useState<string | null>(null)
  const [caption, setCaption] = useState('')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  useEffect(() => {
    if (!c?.meme || on !== null) return
    // Opt-in: a first visit starts on the choice; a saved choice is kept.
    setOn(c.meme.on || (!c.meme.card && !c.meme.image))
    if (c.meme.card) setCard(c.meme.card)
    if (c.meme.image) { setKept(c.meme.image); setCard('own') }
    setCaption(c.meme.caption)
  }, [c, on])
  if (!c) return <main className="page social">
    <Link to={`/challenges/${id}`} className="back-link"><ArrowLeft /> Challenge</Link>
    {error ? <p className="note bad" role="alert">{error}</p> : <p className="muted" role="status">Loading…</p>}
  </main>

  const builtIn = MEME_CARDS.find((m) => m.id === card)
  const shownImage = card === 'own' ? image ?? kept : null
  const sample: Post = {
    id: 0, kind: 'miss', image: null, day: null, at: Date.now(),
    author: { id: me.id, name: me.name ?? 'You', avatar: me.avatar, color: me.color, level: me.level },
    text: missText(me.name ?? 'You', Math.round(c.target * 0.6), c.target, 4, 'yesterday'),
    meme: { card: card === 'own' ? null : card, image: shownImage, caption: caption.trim() || builtIn?.caption || '' },
  }
  async function pick(files: FileList | null) {
    setProblem('')
    if (!files?.[0]) return
    try { setImage(await shrinkPhoto(files[0], 800)); setCard('own') } catch (e) { setProblem((e as Error).message) }
  }
  async function save() {
    setBusy(true)
    setProblem('')
    try {
      await challengeAction(c!.id, 'meme', on
        ? { on: true, caption: caption.trim() || builtIn?.caption || '', ...(card === 'own' ? { image: image ?? 'keep' } : { card }) }
        : { on: false })
      navigate(`/challenges/${c!.id}`)
    } catch (e) {
      setProblem((e as Error).message)
      setBusy(false)
    }
  }
  return <main className="page social">
    <Link to={`/challenges/${id}`} className="back-link"><ArrowLeft /> {c.title}</Link>
    <header className="page-head">
      <div className="text">
        <span className="eyebrow">Your choice</span>
        <h1 className="page-title">Choose my miss-day meme</h1>
        <p className="muted">If you miss a day, the group sees one post with this card. A completed day never posts anything.</p>
      </div>
    </header>
    <div className="stack" style={{ gap: 16 }}>
      <div className="segmented" role="group" aria-label="Miss-day meme">
        <button type="button" aria-pressed={on === true} onClick={() => setOn(true)}>Post my meme</button>
        <button type="button" aria-pressed={on === false} onClick={() => setOn(false)}>Keep it private</button>
      </div>
      {on === false ? <p className="note">Your challenge streak still resets on a missed day, but nothing is posted.</p> : <>
        <section className="card stack" aria-label="Pick a card">
          <h2 className="card-title">Pick a card</h2>
          <div className="meme-grid">
            {MEME_CARDS.map((m) => <button key={m.id} type="button" className="meme-option" aria-pressed={card === m.id}
              onClick={() => { setCard(m.id); if (!caption.trim() || MEME_CARDS.some((x) => x.caption === caption)) setCaption(m.caption) }}>
              <MemeArt card={m.id} /><span>{m.title}</span>
            </button>)}
            <label className="meme-option upload" aria-pressed={card === 'own'}>
              {image ?? kept ? <img src={(image ?? kept)!} alt="Your picture" /> : <Photo />}
              <span>{image ?? kept ? 'Your picture' : 'Upload my own'}</span>
              <input type="file" accept="image/*" className="visually-hidden" onChange={(e) => void pick(e.target.files)} />
            </label>
          </div>
        </section>
        <label className="field">
          <span className="label">Caption</span>
          <input className="input" maxLength={CAPTION_MAX} value={caption} placeholder="My warm-up has been extended by one business day."
            onChange={(e) => setCaption(e.target.value)} />
        </label>
        <section className="stack" aria-label="Preview" style={{ gap: 6 }}>
          <span className="eyebrow">Exactly what the group sees</span>
          <PostCard post={sample} preview />
        </section>
      </>}
      {problem && <p className="note bad" role="alert">{problem}</p>}
      <button type="button" className="btn primary big block" disabled={busy || on === null || (on && card === 'own' && !image && !kept)}
        onClick={() => void save()}>Save</button>
      <p className="tiny faint">Only people in this challenge see it. Daily {exerciseWord(c.exercise)} target: {c.target}.</p>
    </div>
  </main>
}
