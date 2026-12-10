import { useEffect, useState } from 'react'
import { Check } from '../app/icons'
import { MENTORS, MENTOR_IDS, type MentorId } from './mentors'
import type { Mood } from './sprites'

const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

/**
 * A mentor's pixel portrait. Shown at whole-number scales of 64 px where it can
 * be, so every pixel stays square. The celebration has two frames, still when
 * the player prefers less motion.
 */
export function MentorPortrait({ mentor, mood = 'neutral', size = 64, ring = true }: { mentor: MentorId; mood?: Mood; size?: number; ring?: boolean }) {
  const [frame, setFrame] = useState(0)
  const cheering = mood === 'cheer' || mood === 'cheer2'
  useEffect(() => {
    if (!cheering || reducedMotion()) return
    let ticks = 0
    const timer = window.setInterval(() => { ticks++; setFrame((f) => 1 - f); if (ticks >= 7) window.clearInterval(timer) }, 380)
    return () => window.clearInterval(timer)
  }, [cheering])
  const shown: Mood = cheering ? (frame ? 'cheer2' : 'cheer') : mood
  const { name, soft, accent } = MENTORS[mentor]
  return <span className={`mentor-portrait ${size < 64 ? 'small' : ''}`}
    style={{ width: size, height: size, background: ring ? soft : 'transparent', boxShadow: ring ? `inset 0 0 0 2px ${accent}` : 'none' }}>
    <img src={`/mentors/${mentor}-${shown}@4x.png`} alt={`${name}, ${cheering ? 'celebrating' : mood === 'cue' ? 'giving a cue' : 'smiling'}`}
      width={size} height={size} draggable={false} />
  </span>
}

/** The mentor's portrait with a speech bubble. */
export function MentorSays({ mentor, mood = 'cue', children, size = 64 }: { mentor: MentorId; mood?: Mood; children: React.ReactNode; size?: number }) {
  return <div className="mentor-says">
    <MentorPortrait mentor={mentor} mood={mood} size={size} />
    <div className="bubble" style={{ borderColor: MENTORS[mentor].accent }}>
      <span className="who" style={{ color: 'var(--ink-3)' }}>{MENTORS[mentor].name}</span>
      <p>{children}</p>
    </div>
  </div>
}

/** Both mentors side by side, with a clear selection. */
export function MentorPicker({ value, onPick }: { value: MentorId | null; onPick: (mentor: MentorId) => void }) {
  return <div className="mentor-pick" role="radiogroup" aria-label="Choose your mentor">
    {MENTOR_IDS.map((id) => {
      const m = MENTORS[id]
      const on = value === id
      return <button key={id} type="button" role="radio" aria-checked={on} className="mentor-card" onClick={() => onPick(id)}
        style={on ? { borderColor: m.accent, boxShadow: `inset 0 0 0 1px ${m.accent}` } : undefined}>
        <MentorPortrait mentor={id} mood={on ? 'cue' : 'neutral'} size={128} />
        <span className="mentor-name">{m.name}<span className="tick" style={on ? { background: m.accent, borderColor: m.accent } : undefined}>{on && <Check />}</span></span>
        <span className="small muted">{m.style}</span>
        <span className="quote">“{m.sample}”</span>
      </button>
    })}
  </div>
}
