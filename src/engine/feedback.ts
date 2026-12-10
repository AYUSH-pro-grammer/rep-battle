import type { Exercise, RepEvent } from './types'

const JOINT: Record<Exercise, string> = { pushup: 'elbow', squat: 'knee' }
const deg = (n: number) => `${Math.round(n)}°`

export interface Note {
  counted: boolean
  text: string
}

/** One line about the attempt that just ended. */
export function describeEvent(e: RepEvent): Note {
  const joint = JOINT[e.exercise]
  if (e.type === 'rep-completed') {
    const base = `Rep ${e.count} counted.`
    if (e.hipLine === 'low') return { counted: true, text: `${base} Hips looked low. Try to keep a straight line.` }
    if (e.hipLine === 'high') return { counted: true, text: `${base} Hips looked high. Try to keep a straight line.` }
    return { counted: true, text: `${base} Deepest ${joint} angle ${deg(e.minAngle)}.` }
  }
  const text = {
    shallow:
      e.minAngle > e.targetAngle
        ? `Not counted: go lower. Your ${joint} reached ${deg(e.minAngle)}, aim for ${deg(e.targetAngle)} or less.`
        : 'Not counted: the bottom position was too brief to confirm.',
    'too-fast': 'Not counted: too fast to track. Slow down a little.',
    'tracking-lost': 'Not counted: tracking was interrupted mid-rep.',
    'left-position': 'Not counted: you left the push-up position mid-rep.',
  }[e.reason]
  return { counted: false, text }
}

export interface SetReview {
  counted: number
  notCounted: number
  averageSeconds: number | null
  /** What to work on next, most useful first. */
  tips: string[]
}

/** Sums up a set from its events. Range of motion only, not a form or safety check. */
export function reviewSet(events: RepEvent[]): SetReview {
  const reps = events.filter((e) => e.type === 'rep-completed')
  const missed = events.filter((e) => e.type === 'rep-rejected')
  const tips: string[] = []
  const times = (n: number) => (n === 1 ? '1 attempt' : `${n} attempts`)

  const shallow = missed.filter((e) => e.reason === 'shallow').length
  if (shallow) tips.push(`Go lower: ${times(shallow)} didn't reach the bottom position.`)

  const low = reps.filter((e) => e.hipLine === 'low').length
  const high = reps.filter((e) => e.hipLine === 'high').length
  if (low) tips.push(`Lift your hips: they looked low in ${low} of ${reps.length} reps.`)
  if (high) tips.push(`Lower your hips: they looked high in ${high} of ${reps.length} reps.`)

  const fast = missed.filter((e) => e.reason === 'too-fast').length
  if (fast) tips.push(`Slow down: ${times(fast)} went by too fast to track.`)

  const lost = missed.filter((e) => e.reason === 'tracking-lost').length
  if (lost) tips.push(`Check your camera position: tracking was interrupted in ${times(lost)}.`)

  return {
    counted: reps.length,
    notCounted: missed.length,
    averageSeconds: reps.length
      ? reps.reduce((sum, e) => sum + e.durationMs, 0) / reps.length / 1000
      : null,
    tips,
  }
}
