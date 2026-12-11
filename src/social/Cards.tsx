import { Avatar } from '../app/Avatar'
import { MEME_CARDS, type Post } from './shared'

/** The built-in miss-day cards, drawn here so no outside images are needed. */
export function MemeArt({ card }: { card: string }) {
  const art: Record<string, React.ReactNode> = {
    couch: <>
      <rect x="18" y="58" width="124" height="34" rx="10" className="m-fill" />
      <rect x="10" y="48" width="22" height="46" rx="9" className="m-dark" />
      <rect x="128" y="48" width="22" height="46" rx="9" className="m-dark" />
      <rect x="30" y="34" width="100" height="30" rx="10" className="m-soft" />
      <circle cx="62" cy="40" r="11" className="m-skin" />
      <path d="M52 60 C 70 50, 100 52, 118 58" className="m-line" />
      <path d="M100 30 l8 -8 M110 34 l10 -4 M104 22 l2 -10" className="m-line thin" />
      <path d="M22 94 v8 M138 94 v8" className="m-line" />
    </>,
    snooze: <>
      <circle cx="80" cy="62" r="32" className="m-soft" />
      <circle cx="80" cy="62" r="24" className="m-paper" />
      <path d="M80 62 V46 M80 62 L92 70" className="m-line" />
      <path d="M54 34 l-10 -10 M106 34 l10 -10" className="m-line" />
      <text x="112" y="40" className="m-text">z</text><text x="124" y="28" className="m-text small">z</text><text x="134" y="18" className="m-text tiny">z</text>
    </>,
    loading: <>
      <rect x="20" y="50" width="120" height="22" rx="11" className="m-paper" />
      <rect x="24" y="54" width="16" height="14" rx="7" className="m-fill" />
      <text x="80" y="96" className="m-text mid">12%</text>
      <circle cx="80" cy="28" r="10" className="m-line-circle" />
    </>,
    rest: <>
      <rect x="16" y="64" width="128" height="20" rx="6" className="m-dark" />
      <rect x="24" y="50" width="112" height="18" rx="8" className="m-soft" />
      <rect x="26" y="44" width="30" height="16" rx="7" className="m-paper" />
      <circle cx="42" cy="44" r="9" className="m-skin" />
      <path d="M20 84 v14 M140 84 v14" className="m-line" />
      <text x="112" y="36" className="m-text small">z z</text>
    </>,
  }
  return <svg className={`meme-art meme-${card}`} viewBox="0 0 160 110" aria-hidden="true">{art[card] ?? art.couch}</svg>
}

export function MemeBlock({ meme }: { meme: { card: string | null; image: string | null; caption: string } }) {
  const card = MEME_CARDS.find((c) => c.id === meme.card)
  return <figure className="meme">
    {meme.image ? <img src={meme.image} alt="Their chosen miss-day picture" /> : <MemeArt card={meme.card ?? 'couch'} />}
    <figcaption>{meme.caption || card?.caption || ''}</figcaption>
  </figure>
}

const when = (at: number) => {
  const minutes = Math.round((Date.now() - at) / 60_000)
  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${minutes} min ago`
  if (minutes < 24 * 60) return `${Math.round(minutes / 60)} h ago`
  return new Date(at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })
}

export function PostCard({ post, preview = false }: { post: Post; preview?: boolean }) {
  const name = post.author?.name ?? 'Someone'
  return <article className={`post ${post.kind === 'miss' ? 'miss' : ''}`}>
    <header>
      <Avatar name={name} avatar={post.author?.avatar ?? null} color={post.author?.color ?? 0} size={34} />
      <span className="stack" style={{ gap: 0 }}>
        <span>{name}</span>
        <span className="tiny faint">{preview ? 'Preview' : when(post.at)}{post.kind === 'miss' ? ' · Missed day' : ''}</span>
      </span>
    </header>
    {post.text && <p>{post.text}</p>}
    {post.image && <img className="post-photo" src={post.image} alt={`Photo from ${name}`} />}
    {post.meme && <MemeBlock meme={post.meme} />}
  </article>
}
