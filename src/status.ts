import type { JointName } from './engine/geometry'
import type { EngineOutput, Exercise, Phase } from './engine/types'

/**
 * good – at the start position, or deep enough and coming back up (green)
 * down – lowering, not deep enough yet (yellow)
 * bad  – not in position or not tracked (red)
 */
export type Signal = 'good' | 'down' | 'bad'
export type Tone = Signal | 'idle'

export const SIGNAL_COLOR: Record<Signal, string> = {
  good: '#3ddc73',
  down: '#ffd21f',
  bad: '#ff5c4d',
}

export function signalFor(phase: Phase): Signal {
  if (phase === 'setup') return 'bad'
  return phase === 'down' ? 'down' : 'good'
}

export interface Status {
  title: string
  hint: string
  tone: Tone
}

const START_HINT: Record<Exercise, string> = {
  pushup: 'Face the camera or turn side-on. Arms straight, hands on the floor.',
  squat: 'Side-on to the camera, standing tall, head to feet visible.',
}

const PLURAL: Record<JointName, string> = {
  shoulder: 'shoulders',
  elbow: 'elbows',
  wrist: 'hands',
  hip: 'hips',
  knee: 'knees',
  ankle: 'feet',
}

function listJoints(names: JointName[]): string {
  const words = names.map((n) => PLURAL[n])
  return words.length > 1 ? `${words.slice(0, -1).join(', ')} and ${words.at(-1)}` : words[0]
}

/**
 * What to tell the user while the camera is running. didPushups is set when
 * push-ups were seen while another exercise is selected.
 */
export function trackingStatus(out: EngineOutput, didPushups: boolean): Status {
  if (didPushups) {
    return {
      title: 'Doing push-ups?',
      hint: "You're in Squats mode. Tap Push-ups above to count them.",
      tone: 'bad',
    }
  }
  if (out.tracking === 'lost') {
    return {
      title: 'Tracking paused',
      hint: out.missing.length
        ? `Can't see your ${listJoints(out.missing)} clearly. Your count is safe.`
        : 'Get back in frame. Your count is safe.',
      tone: 'bad',
    }
  }
  if (out.tracking === 'searching') {
    return {
      title: 'Step into frame',
      hint: out.missing.length
        ? `Can't see your ${listJoints(out.missing)} clearly.`
        : START_HINT[out.exercise],
      tone: 'bad',
    }
  }
  switch (out.phase) {
    case 'setup':
      return { title: 'Get into start position', hint: START_HINT[out.exercise], tone: 'bad' }
    case 'top':
      return { title: 'Ready', hint: 'Start position found. Go when you like.', tone: signalFor(out.phase) }
    case 'down':
      return { title: 'Lower', hint: 'Keep going down.', tone: signalFor(out.phase) }
    case 'up':
      return {
        title: 'Return to start',
        hint: out.exercise === 'pushup' ? 'Push up until your arms are straight.' : 'Stand up tall.',
        tone: signalFor(out.phase),
      }
  }
}
