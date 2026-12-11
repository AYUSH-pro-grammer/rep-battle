import type { ReactNode } from 'react'
import type { Me } from '../account/types'
import { Brand } from '../auth/Welcome'
import { Avatar } from './Avatar'
import { Bolt, Dumbbell, Gamepad, Heart, User } from './icons'
import { Link } from './router'

export const TABS = [
  { name: 'Battle', path: '/', Icon: Bolt },
  { name: 'Train', path: '/train', Icon: Dumbbell },
  { name: 'Games', path: '/games', Icon: Gamepad },
  { name: 'Health', path: '/health', Icon: Heart },
  { name: 'Profile', path: '/profile', Icon: User },
] as const
export type Tab = typeof TABS[number]['name']

export function tabFor(path: string): Tab {
  if (path.startsWith('/train') || path.startsWith('/practice') || path.startsWith('/programs')) return 'Train'
  if (path.startsWith('/games')) return 'Games'
  if (path.startsWith('/health')) return 'Health'
  if (path.startsWith('/profile') || path.startsWith('/mentor')) return 'Profile'
  // Friends and challenges live under Battle.
  return 'Battle'
}

export function Shell({ me, tab, children }: { me: Me; tab: Tab; children: ReactNode }) {
  return <div className="shell">
    <header className="topbar">
      <Link to="/" className="brand-link" aria-label="Rep Battle home"><Brand /></Link>
      <nav aria-label="Main">
        {TABS.filter((t) => t.name !== 'Profile').map(({ name, path, Icon }) =>
          <Link key={name} to={path} aria-current={tab === name ? 'page' : undefined}><Icon />{name}</Link>)}
      </nav>
      <Link to="/profile" className="me" aria-current={tab === 'Profile' ? 'page' : undefined}>
        {me.name}<Avatar name={me.name} avatar={me.avatar} color={me.color} size={34} />
      </Link>
    </header>
    {children}
    <nav className="tabbar" aria-label="Main">
      {TABS.map(({ name, path, Icon }) => <Link key={name} to={path} className="tab"
        aria-current={tab === name ? 'page' : undefined}>
        <span className="tab-icon"><Icon /></span>{name}
      </Link>)}
    </nav>
  </div>
}
