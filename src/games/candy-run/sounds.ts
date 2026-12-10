import { hiss, soundTime, tone } from '../shared/synth'
import type { RunEvent } from './run'

export function play(event: RunEvent): void {
  if (soundTime() === null) return
  switch (event) {
    case 'count':
      tone(520, 520, 0.12, 0.25, 'triangle')
      break
    case 'go':
      tone(1040, 1040, 0.3, 0.25, 'triangle')
      break
    case 'turn':
      tone(900, 260, 0.28, 0.2, 'triangle')
      break
    case 'watch':
      tone(150, 140, 0.35, 0.3, 'sawtooth')
      break
    case 'clear':
      tone(660, 660, 0.1, 0.2, 'triangle')
      tone(880, 880, 0.18, 0.2, 'triangle', 0.09)
      break
    case 'caught':
      tone(420, 90, 0.6, 0.35, 'sawtooth')
      hiss(700, 0.35, 0.3)
      break
    case 'wall':
      tone(392, 392, 0.14, 0.2, 'triangle')
      tone(523, 523, 0.14, 0.2, 'triangle', 0.13)
      break
    case 'perfect':
      for (const [i, note] of [523, 659, 784, 1047].entries()) tone(note, note, 0.22, 0.2, 'triangle', i * 0.07)
      hiss(2500, 0.5, 0.2)
      break
    case 'good':
      tone(523, 523, 0.16, 0.2, 'triangle')
      tone(784, 784, 0.24, 0.2, 'triangle', 0.09)
      hiss(2000, 0.3, 0.15)
      break
    case 'splat':
      tone(160, 45, 0.3, 0.55)
      hiss(350, 0.4, 0.5)
      break
    case 'finish':
      for (const [i, note] of [523, 523, 523, 784, 659, 784, 1047].entries()) tone(note, note, 0.26, 0.22, 'triangle', i * 0.12)
      hiss(1200, 1.6, 0.25, 0.2)
      break
    case 'over':
      for (const [i, note] of [392, 349, 311, 262].entries()) tone(note, note, 0.3, 0.22, 'triangle', i * 0.2)
      break
    case 'done':
      break
  }
}

const BEAT = 60 / 152 / 2
const LEAD = [72, 0, 76, 79, 0, 76, 74, 0, 72, 0, 74, 76, 0, 79, 76, 0, 77, 0, 81, 84, 0, 81, 79, 0, 76, 0, 74, 71, 0, 74, 79, 0]
const BASS = [48, 48, 45, 45, 41, 41, 43, 43]
const pitch = (note: number) => 440 * 2 ** ((note - 69) / 12)

let beat = 0
let nextAt = 0

/** Call on every frame. Only a moment is planned ahead, so the music stops dead on red. */
export function music(playing: boolean): void {
  const now = soundTime()
  if (now === null || !playing) {
    nextAt = 0
    return
  }
  if (nextAt < now) nextAt = now + 0.02
  while (nextAt < now + 0.08) {
    const delay = nextAt - now
    const lead = LEAD[beat % LEAD.length]
    if (lead) tone(pitch(lead), pitch(lead), 0.16, 0.07, 'square', delay)
    const bass = pitch(BASS[Math.floor(beat / 4) % BASS.length])
    if (beat % 2 === 0) tone(bass, bass, 0.2, 0.2, 'triangle', delay)
    if (beat % 4 === 0) tone(150, 45, 0.12, 0.35, 'sine', delay)
    beat += 1
    nextAt += BEAT
  }
}
