import { useEffect, useState } from 'react'
import { beep } from '../sound'
import type { DuelState } from './client'

/** Whole seconds left in the countdown or round, with beeps at the moments that matter. */
export function useClock({ room, endsAt }: DuelState): number {
  const phase = room?.phase
  const running = phase === 'countdown' || phase === 'live'
  const [now, setNow] = useState(() => performance.now())
  useEffect(() => {
    if (!running) return
    setNow(performance.now())
    const timer = setInterval(() => setNow(performance.now()), 100)
    return () => clearInterval(timer)
  }, [running, phase])

  const seconds = running ? Math.max(0, Math.ceil((endsAt - now) / 1000)) : 0
  useEffect(() => {
    if (phase === 'live') beep(990, 500)
  }, [phase])
  useEffect(() => {
    if (phase === 'countdown' && seconds > 0) beep(660, 150)
    if (phase === 'live' && seconds > 0 && seconds <= 3) beep(660, 150)
    if (phase === 'live' && seconds === 0) beep(440, 900)
  }, [phase, seconds])
  return seconds
}
