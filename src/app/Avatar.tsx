import { useState, type CSSProperties } from 'react'
import { AVATAR_COLORS } from '../account/types'
import { Robot } from './icons'

export const initials = (name: string | null | undefined) =>
  (name ?? '').trim().split(/\s+/).slice(0, 2).map((word) => [...word][0] ?? '').join('').toUpperCase() || '?'

type Props = {
  name: string | null | undefined
  avatar?: string | null
  color?: number
  size?: number
  bot?: boolean
  className?: string
}

/** A photo when there is one, otherwise initials on a soft colour. */
export function Avatar({ name, avatar, color = 0, size = 40, bot = false, className = '' }: Props) {
  const [failed, setFailed] = useState<string | null>(null)
  const style = { '--size': `${size}px`, background: AVATAR_COLORS[color % AVATAR_COLORS.length] } as CSSProperties
  if (bot) return <span className={`avatar ${className}`} style={{ ...style, background: 'var(--accent)' }} aria-hidden="true"><Robot /></span>
  if (avatar && failed !== avatar) {
    return <img className={`avatar ${className}`} src={avatar} alt="" width={size} height={size}
      style={style} onError={() => setFailed(avatar)} draggable={false} />
  }
  return <span className={`avatar ${className}`} style={style} aria-hidden="true">{initials(name)}</span>
}
