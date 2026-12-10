import { useEffect, useState } from 'react'
import { formatKcal, kcalPerMinute, weightFor, type Game, type HealthSummary } from '../account/health'
import type { Me } from '../account/types'
import { getHealth } from '../app/api'
import { ArrowRight, Flame } from '../app/icons'
import { Link } from '../app/router'

type Card = { href: string; title: string; line: string; tags: string[]; Art: () => React.JSX.Element; game?: Game }

const REFLEX: Card[] = [
  {
    href: '/games/volleyball/', title: 'Volleyball Receive', Art: VolleyArt,
    line: 'Read each serve and get your joined hands under the ball before it lands.',
    tags: ['Hands and reach', 'Reaction', '2 min'],
  },
]

const CARDIO: Card[] = [
  {
    href: '/games/candy-run/', title: 'Candy Run', Art: CandyArt, game: 'candy-run',
    line: 'Run on the spot while the light is green, freeze when the bear turns, and copy the shapes in the walls.',
    tags: ['Full body', '2 to 3 min'],
  },
  {
    href: '/games/boxing/', title: 'Rhythm Boxing', Art: BoxingArt, game: 'boxing',
    line: 'Jab, cross, hook and uppercut on the beat. Each level teaches you a new move first.',
    tags: ['Arms and core', '5 levels'],
  },
  {
    href: '/games/ridge-run/', title: 'Ridge Run', Art: RidgeArt, game: 'ridge-run',
    line: 'Run the ridge from your own eyes: step to change lane, jump the hurdles, squat under the beams.',
    tags: ['Full body', 'Endless'],
  },
]

export function Games({ me }: { me: Me }) {
  const [health, setHealth] = useState<HealthSummary | null>(null)
  useEffect(() => {
    let current = true
    getHealth().then((h) => current && setHealth(h)).catch(() => {})
    return () => { current = false }
  }, [])
  const kg = weightFor(me.body)
  return <main className="page">
    <header className="page-head">
      <div className="text">
        <span className="eyebrow">Games</span>
        <h1 className="page-title">Move to play</h1>
        <p className="lede">Your camera is the controller. Clear a little space and go.</p>
      </div>
    </header>

    <section className="game-section" aria-labelledby="reflex-title">
      <div className="section-head">
        <h2 id="reflex-title">Reflex</h2>
        <p className="small muted">Quick hands and reactions. Light movement, so it isn’t counted toward calories.</p>
      </div>
      <div className="games-grid">{REFLEX.map((card) => <GameCard key={card.href} card={card} />)}</div>
    </section>

    <section className="game-section" aria-labelledby="cardio-title">
      <div className="section-head">
        <h2 id="cardio-title">Cardio</h2>
        <p className="small muted">Played with the camera, these count toward your daily calories. <Link to="/health">See your health zone</Link></p>
      </div>
      <div className="games-grid">{CARDIO.map((card) => {
        const stats = card.game && health ? health.games[card.game] : null
        return <GameCard key={card.href} card={card} kcal={card.game && <>
          <span className="badge accent"><Flame /> About {formatKcal(kcalPerMinute(card.game, kg))} kcal a minute</span>
          {stats && stats.plays > 0 && <span className="tiny faint">Your average: {formatKcal(stats.average)} kcal a game, {stats.plays} {stats.plays === 1 ? 'game' : 'games'}</span>}
        </>} />
      })}</div>
    </section>
    <p className="soon">More on the way: Step Dash and Reach Rush.</p>
  </main>
}

function GameCard({ card, kcal }: { card: Card; kcal?: React.ReactNode }) {
  const { href, title, line, tags, Art } = card
  return <a className="card game-card" href={href}>
    <Art />
    <div className="game-body">
      <h2>{title}</h2>
      <p className="muted">{line}</p>
      <div className="stack" style={{ gap: 10, alignSelf: 'end' }}>
        {kcal && <div className="game-kcal">{kcal}</div>}
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <div className="game-meta">{tags.map((tag) => <span key={tag} className="badge">{tag}</span>)}</div>
          <span className="btn primary small">Play <ArrowRight /></span>
        </div>
      </div>
    </div>
  </a>
}

function CandyArt() {
  return <svg className="game-art" viewBox="0 0 320 180" aria-hidden="true">
    <defs>
      <linearGradient id="candy-sky" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#2a63cf" /><stop offset="1" stopColor="#8fb8ff" />
      </linearGradient>
    </defs>
    <rect width="320" height="180" fill="url(#candy-sky)" />
    <path d="M0 180 L132 92 H188 L320 180Z" fill="#f2b8d2" />
    <path d="M40 180 L141 92 H149 L76 180Z M244 180 L171 92 H179 L280 180Z" fill="#ffffff" opacity=".55" />
    <path d="M0 92 H320 V100 H0Z" fill="#6b4fc4" opacity=".35" />
    <rect x="0" y="40" width="70" height="140" fill="#7a5ad8" />
    <rect x="250" y="40" width="70" height="140" fill="#7a5ad8" />
    <path d="M0 58 H70 M0 82 H70 M0 106 H70 M0 130 H70 M250 58 H320 M250 82 H320 M250 106 H320 M250 130 H320" stroke="#9a80ea" strokeWidth="3" />
    <circle cx="160" cy="72" r="15" fill="#ff5fa8" />
    <path d="M160 72 m-9 0 a9 9 0 1 0 9 -9 a5 5 0 1 0 -5 5" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" />
    <path d="M160 87 V112" stroke="#fff" strokeWidth="4" strokeLinecap="round" />
    <circle cx="112" cy="140" r="10" fill="#ffd24a" />
    <circle cx="214" cy="128" r="8" fill="#5fe0b5" />
    <circle cx="196" cy="156" r="6" fill="#ff8a5f" />
  </svg>
}

function BoxingArt() {
  return <svg className="game-art" viewBox="0 0 320 180" aria-hidden="true">
    <rect width="320" height="180" fill="#080c1c" />
    <path d="M0 60h320v120H0z" fill="#25358a" />
    <path d="M120 60h80l70 120H50z" fill="#0d1436" opacity=".45" />
    <path d="M0 74h320M0 92h320" stroke="#f4f5fa" strokeWidth="3" opacity=".5" />
    <circle cx="128" cy="88" r="13" fill="#ff4b4b" />
    <circle cx="128" cy="88" r="9" fill="#fff" />
    <circle cx="186" cy="104" r="20" fill="#3d8bff" />
    <circle cx="186" cy="104" r="14" fill="#fff" />
    <circle cx="186" cy="104" r="5" fill="#3d8bff" />
    <ellipse cx="96" cy="150" rx="30" ry="32" fill="#ff4b4b" />
    <ellipse cx="224" cy="150" rx="30" ry="32" fill="#3d8bff" />
    <path d="M74 172h44M202 172h44" stroke="#f4f5fa" strokeWidth="10" />
  </svg>
}

function RidgeArt() {
  return <svg className="game-art" viewBox="0 0 320 180" aria-hidden="true">
    <defs>
      <linearGradient id="ridge-sky" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#86b4cf" /><stop offset=".7" stopColor="#dbe7e4" /><stop offset="1" stopColor="#f2eddc" />
      </linearGradient>
    </defs>
    <rect width="320" height="180" fill="url(#ridge-sky)" />
    <path d="M0 84 Q40 58 92 72 T186 66 T320 76 V90 H0Z" fill="#7fa68b" />
    <rect y="84" width="320" height="96" fill="#9cc27a" />
    <path d="M0 120 L120 84 H128 L0 150Z M320 120 L200 84 H192 L320 150Z" fill="#93ba71" />
    <path d="M148 84 H172 L300 180 H20Z" fill="#ebe7da" />
    <path d="M156 84 L113 180 M164 84 L207 180" stroke="#d2ccb8" strokeWidth="2" />
    <path d="M148 84 L20 180 M172 84 L300 180" stroke="#1d3a2e" strokeWidth="3" />
    <rect x="152" y="88" width="16" height="8" fill="#24453a" />
    <path d="M152 88 H168" stroke="#c9f04f" strokeWidth="1.5" />
    <path d="M178 108 V90 M203 108 V90" stroke="#1d3a2e" strokeWidth="2.5" />
    <rect x="175" y="88" width="31" height="6" rx="1.5" fill="#ff7a59" />
    <circle cx="160" cy="118" r="4" fill="#ffd129" />
    <circle cx="160" cy="104" r="3" fill="#ffd129" />
    <path d="M92 136 V122 M134 136 V122" stroke="#1d3a2e" strokeWidth="3" strokeLinecap="round" />
    <rect x="87" y="118" width="52" height="8" rx="2" fill="#c9f04f" />
    <rect x="132" y="8" width="56" height="38" rx="6" fill="#1d3a2e" opacity=".85" />
    <path d="M160 16 a4 4 0 1 0 .1 0 M160 24 V35 M152 28 L168 28 M160 35 L154 43 M160 35 L166 43" stroke="#c9f04f" strokeWidth="2" fill="none" strokeLinecap="round" />
  </svg>
}

function VolleyArt() {
  return <svg className="game-art" viewBox="0 0 320 180" aria-hidden="true">
    <rect width="320" height="180" fill="#131a30" />
    <g fill="#2a3556">
      {Array.from({ length: 4 }, (_, row) => Array.from({ length: 16 }, (_, col) =>
        <circle key={`${row}-${col}`} cx={10 + col * 20 + (row % 2) * 10} cy={20 + row * 14} r="5" />))}
    </g>
    <rect x="0" y="78" width="320" height="10" fill="#2347a3" />
    <rect x="0" y="88" width="320" height="16" fill="#1c7a6d" />
    <path d="M0 180 L60 104 H260 L320 180Z" fill="#e57d43" />
    <path d="M60 104 L0 180 M260 104 L320 180 M30 142 H290" stroke="#fff" strokeWidth="2" opacity=".85" />
    <rect x="18" y="60" width="4" height="46" fill="#ffd129" />
    <rect x="298" y="60" width="4" height="46" fill="#ffd129" />
    <path d="M20 62 H300 M20 72 H300" stroke="#fff" strokeWidth="2" />
    <path d="M20 62 V72 M300 62 V72" stroke="#fff" strokeWidth="2" />
    <g transform="translate(176 120)">
      <circle r="20" fill="#fff" />
      <path d="M0 0 C-4 -9 -2 -16 6 -19 M0 0 C9 -2 15 2 18 8 M0 0 C-6 7 -14 8 -19 4" fill="none" stroke="#f2b03d" strokeWidth="3" strokeLinecap="round" />
    </g>
    <ellipse cx="176" cy="160" rx="22" ry="5" fill="none" stroke="#ffd129" strokeWidth="3" strokeDasharray="6 5" />
  </svg>
}
