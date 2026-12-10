import { hiss, soundTime, tone } from '../shared/synth'
import type { MatchEvent } from './match'

export function play(event: MatchEvent): void {
  if (soundTime() === null) return
  switch (event) {
    case 'apart':
      tone(420, 420, 0.12, 0.25, 'triangle')
      tone(300, 300, 0.2, 0.25, 'triangle', 0.15)
      break
    case 'touch':
      tone(520, 780, 0.14, 0.25)
      break
    case 'card':
      hiss(500, 0.35, 0.25, 0.12)
      tone(110, 55, 0.4, 0.35)
      break
    case 'whistle':
      tone(2350, 2300, 0.22, 0.07, 'square')
      tone(2480, 2420, 0.22, 0.05, 'square')
      break
    case 'hit':
      tone(230, 70, 0.14, 0.6)
      hiss(1800, 0.07, 0.5)
      break
    case 'perfect':
      tone(300, 130, 0.12, 0.6)
      tone(660, 660, 0.12, 0.18, 'triangle', 0.08)
      tone(990, 990, 0.25, 0.18, 'triangle', 0.17)
      hiss(900, 1.3, 0.22, 0.2)
      break
    case 'good':
      tone(280, 120, 0.12, 0.6)
      tone(660, 660, 0.18, 0.14, 'triangle', 0.08)
      hiss(800, 0.8, 0.12, 0.2)
      break
    case 'miss':
      tone(120, 45, 0.25, 0.6)
      hiss(300, 0.2, 0.3)
      break
    case 'done':
      tone(2350, 2300, 0.2, 0.07, 'square')
      tone(2350, 2300, 0.6, 0.07, 'square', 0.3)
      break
    case 'toss':
    case 'arrive':
      break
  }
}
