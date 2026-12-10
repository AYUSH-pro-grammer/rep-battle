import { ArrowRight } from '../app/icons'

const GAMES = [
  {
    href: '/games/candy-run/', title: 'Candy Run', Art: CandyArt,
    line: 'Run on the spot while the light is green, freeze when the bear turns, and copy the shapes in the walls.',
    tags: ['Full body', 'Cardio', '2 to 3 min'],
  },
  {
    href: '/games/volleyball/', title: 'Volleyball Receive', Art: VolleyArt,
    line: 'Read each serve and get your joined hands under the ball before it lands.',
    tags: ['Hands and reach', 'Reaction', '2 min'],
  },
  {
    href: '/games/boxing/', title: 'Rhythm Boxing', Art: BoxingArt,
    line: 'Jab, cross, hook and uppercut on the beat. Each level teaches you a new move first.',
    tags: ['Arms and core', 'Rhythm', '5 levels'],
  },
]

export function Games() {
  return <main className="page">
    <header className="page-head">
      <div className="text">
        <span className="eyebrow">Games</span>
        <h1 className="page-title">Move to play</h1>
        <p className="lede">Your camera is the controller. Clear a little space and go.</p>
      </div>
    </header>
    <div className="games-grid">
      {GAMES.map(({ href, title, line, tags, Art }) => <a key={href} className="card game-card" href={href}>
        <Art />
        <div className="game-body">
          <h2>{title}</h2>
          <p className="muted">{line}</p>
          <div className="row" style={{ justifyContent: 'space-between', marginTop: 4 }}>
            <div className="game-meta">{tags.map((tag) => <span key={tag} className="badge">{tag}</span>)}</div>
            <span className="btn primary small">Play <ArrowRight /></span>
          </div>
        </div>
      </a>)}
    </div>
    <p className="soon">More on the way: Step Dash and Reach Rush.</p>
  </main>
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
