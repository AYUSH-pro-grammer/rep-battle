import type { PoseId } from './poses'

export type ModeId = 'easy' | 'normal' | 'hard'
type Range = [min: number, max: number]

export interface Mode {
  name: string
  blurb: string
  /** Metres to the finish. */
  length: number
  walls: number
  /** Seconds on the clock. */
  time: number
  lives: number
  green: Range
  red: Range
  /** Seconds the bear takes to turn round. */
  turn: number
  /** Seconds after it has turned before it starts catching people. */
  grace: number
  /** Chance that the bear only pretends to turn. */
  fakes: number
  /** How far you may move on red, in lengths of your torso. */
  wobble: number
  /** Metres you are sent back when caught. */
  sentBack: number
  /** Seconds a wall takes to reach you. */
  wallTime: number
  /** Seconds the shape has to be held, and held for a perfect. */
  hold: number
  perfect: number
  /** Degrees each arm may be off. */
  tolerance: number
  /** Warn in words as soon as the bear starts to turn. */
  warning: boolean
  /** Show the shape large at the top before the wall is close. */
  preview: boolean
  poses: PoseId[]
  points: number
}

export const MODES: Record<ModeId, Mode> = {
  easy: {
    name: 'Easy',
    blurb: 'Slow bear, 3 walls with simple shapes, 5 lives.',
    length: 240, walls: 3, time: 180, lives: 5,
    green: [3, 5.5], red: [1.8, 2.6], turn: 1.1, grace: 0.7, fakes: 0, wobble: 0.36, sentBack: 6,
    wallTime: 7, hold: 0.4, perfect: 1.6, tolerance: 36, warning: true, preview: true,
    poses: ['star', 'scarecrow', 'reach', 'cactus'], points: 1,
  },
  normal: {
    name: 'Normal',
    blurb: 'Quicker bear, 5 walls, some on one leg, 3 lives.',
    length: 330, walls: 5, time: 210, lives: 3,
    green: [2, 4], red: [1.8, 3.2], turn: 0.75, grace: 0.5, fakes: 0.15, wobble: 0.25, sentBack: 10,
    wallTime: 5.5, hold: 0.5, perfect: 1.3, tolerance: 31, warning: false, preview: true,
    poses: ['star', 'cactus', 'crown', 'disco', 'teapot', 'joy', 'flamingo'], points: 1.5,
  },
  hard: {
    name: 'Hard',
    blurb: 'The bear fakes its turns. 7 fast walls, no preview, 2 lives.',
    length: 360, walls: 7, time: 240, lives: 2,
    green: [1.2, 3.2], red: [1.8, 4], turn: 0.5, grace: 0.4, fakes: 0.35, wobble: 0.17, sentBack: 14,
    wallTime: 4.4, hold: 0.5, perfect: 1.1, tolerance: 26, warning: false, preview: false,
    poses: ['crown', 'disco', 'teapot', 'joy', 'flamingo', 'tree'], points: 2,
  },
}
