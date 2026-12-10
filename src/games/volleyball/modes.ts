import type { BallType } from './balls'

export type ModeId = 'easy' | 'normal' | 'hard'

export interface Mode {
  name: string
  blurb: string
  /** Multiplies every ball's flight time. Higher is slower. */
  time: number
  ring: number
  /** Share of the screen width the ball may be aimed at. */
  spread: number
  /** Lowest and highest aim point. */
  band: [number, number]
  /** The ball is always aimed at least this far from your hands. */
  minMove: number
  /** Part of the flight after which the landing spot shows. 1 means never. */
  markerFrom: number
  /** When the name of the ball shows: before the serve, at the hit, or never. */
  callout: 'before' | 'hit' | 'never'
  /** What the opponents mix in between their signature balls. */
  mix: BallType[]
  points: number
}

export const MODES: Record<ModeId, Mode> = {
  easy: {
    name: 'Easy',
    blurb: 'Slow balls, big ring. You see the ball type and where it will land.',
    time: 1.75, ring: 0.43, spread: 0.65, band: [-0.45, 0.1], minMove: 0.5,
    markerFrom: 0, callout: 'before', mix: ['straight', 'float', 'curve'], points: 1,
  },
  normal: {
    name: 'Normal',
    blurb: 'Match speed. The landing spot only shows late.',
    time: 1.2, ring: 0.36, spread: 0.85, band: [-0.6, 0.25], minMove: 0.6,
    markerFrom: 0.55, callout: 'hit', mix: ['straight', 'float', 'curve', 'drop', 'cut'], points: 1.5,
  },
  hard: {
    name: 'Hard',
    blurb: 'Fast balls, small ring, no hints. Read the server.',
    time: 0.85, ring: 0.3, spread: 1, band: [-0.7, 0.4], minMove: 0.7,
    markerFrom: 1, callout: 'never', mix: ['float', 'curve', 'drop', 'smash', 'cut', 'cut'], points: 2,
  },
}

export interface Opponent {
  name: string
  number: number
  color: string
  signature: BallType
}

export const OPPONENTS: Opponent[] = [
  { name: 'Feather', number: 12, color: '#f2a51a', signature: 'float' },
  { name: 'Hook', number: 7, color: '#17a589', signature: 'curve' },
  { name: 'Plunge', number: 3, color: '#7b4fd6', signature: 'drop' },
  { name: 'Hammer', number: 1, color: '#e0343c', signature: 'smash' },
]

export const SERVES_EACH = 3
export const TOTAL_SERVES = OPPONENTS.length * SERVES_EACH
