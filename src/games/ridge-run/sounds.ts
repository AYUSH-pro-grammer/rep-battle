import { hiss, soundTime, tone } from '../shared/synth'
import type { RunEvent } from './run'

export type Sound = RunEvent | 'count' | 'go' | 'step' | 'ready'

export function play(sound: Sound): void {
  if (soundTime() === null) return
  switch (sound) {
    case 'count':
      tone(587, 587, 0.12, 0.18, 'triangle')
      break
    case 'go':
      tone(880, 880, 0.26, 0.2, 'triangle')
      break
    case 'ready':
      tone(523, 523, 0.12, 0.16, 'triangle')
      tone(784, 784, 0.18, 0.16, 'triangle', 0.1)
      break
    case 'step':
      hiss(900, 0.05, 0.035)
      break
    case 'lane':
      hiss(2400, 0.12, 0.05, 0.02)
      break
    case 'jump':
      tone(320, 760, 0.2, 0.14, 'triangle')
      hiss(1800, 0.2, 0.05, 0.03)
      break
    case 'land':
      hiss(500, 0.08, 0.08)
      break
    case 'squat':
      tone(520, 240, 0.18, 0.13, 'triangle')
      break
    case 'orb':
      tone(1320, 1760, 0.08, 0.08, 'sine')
      tone(1760, 2350, 0.1, 0.06, 'sine', 0.05)
      break
    case 'clear':
      tone(660, 660, 0.06, 0.05, 'triangle')
      break
    case 'hit':
      tone(180, 60, 0.38, 0.3, 'sawtooth')
      hiss(380, 0.28, 0.22)
      break
    case 'over':
      for (const [i, note] of [523, 440, 349, 262].entries()) tone(note, note, 0.26, 0.16, 'triangle', 0.25 + i * 0.13)
      break
  }
}
