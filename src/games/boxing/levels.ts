import type { MoveId } from './moves'

export interface Level {
  name: string
  blurb: string
  bpm: number
  /** New moves, taught in a lesson before the level starts. */
  teach: MoveId[]
  /** How many beats a pad is on its way before it must be hit. */
  approachBeats: number
  /**
   * One string per bar of four beats. Each word is a step: four words are
   * quarter notes, eight are eighth notes. `.` is a rest.
   */
  bars: string[]
}

/** Words used in the bars. */
export const STEPS: Record<string, MoveId> = {
  J: 'jab', C: 'cross', LU: 'leftUppercut', RU: 'rightUppercut', LH: 'leftHook', RH: 'rightHook', D: 'duck',
}

export const LEVELS: Level[] = [
  {
    name: 'Jab and cross',
    blurb: 'Left and right straight punches, on the beat.',
    bpm: 90, teach: ['jab', 'cross'], approachBeats: 3,
    bars: [
      'J . C .', 'J . C .', 'J . C .', 'J . C .',
      'J C J C', 'J C J C', 'J J C .', 'C C J .',
      'J C J C', 'J . J C', 'C . C J', 'J C . .',
      'J J C C', 'J C J C', 'C J C J', 'J C . .',
    ],
  },
  {
    name: 'Uppercuts',
    blurb: 'Punches that come up from below. Mixed with jabs and crosses.',
    bpm: 92, teach: ['leftUppercut', 'rightUppercut'], approachBeats: 3,
    bars: [
      'LU . RU .', 'LU . RU .', 'J . C .', 'LU . RU .',
      'J C LU .', 'J C RU .', 'LU RU LU RU', 'J C LU RU',
      'J . LU .', 'C . RU .', 'J C LU RU', 'LU RU J C',
      'J J RU .', 'C C LU .', 'LU RU J C', 'J C . .',
    ],
  },
  {
    name: 'Hooks',
    blurb: 'Swing across from the side. Everything so far, a bit faster.',
    bpm: 96, teach: ['leftHook', 'rightHook'], approachBeats: 3,
    bars: [
      'LH . RH .', 'LH . RH .', 'J . C .', 'LH . RH .',
      'J C LH .', 'J C RH .', 'J . RH .', 'C . LH .',
      'LH RH LH RH', 'J C LH RH', 'LU . RH .', 'RU . LH .',
      'J C LU RH', 'C J RU LH', 'LH RH LU RU', 'J C . .',
    ],
  },
  {
    name: 'Duck',
    blurb: 'Get under the bar, then punch your way back up.',
    bpm: 100, teach: ['duck'], approachBeats: 3,
    bars: [
      'J C . .', 'D . . .', 'J C J C', 'D . . .',
      'J C LH .', 'D . RH .', 'LU RU . .', 'D . J C',
      'LH RH . .', 'D . LU RU', 'J C LH RH', 'D . . .',
      'J J C .', 'D . RH LH', 'LU RU LH RH', 'D . J C',
    ],
  },
  {
    name: 'Title fight',
    blurb: 'Every move, fast combinations, no lesson. Win the belt.',
    bpm: 108, teach: [], approachBeats: 3.5,
    bars: [
      'J . C . J . C .', 'J C . . LH . . .', 'J C . . RH . . .', 'D . . . J C . .',
      'LU . RU . LH . RH .', 'J C . . LU . RU .', 'J . C . D . . .', 'LH . RH . J C . .',
      'J C . . LH . RU .', 'D . . . LH . RH .', 'J C . . J C . .', 'LU . RU . J C . .',
      'D . . . RU . LH .', 'J C . . LH RH . .', 'J . C . LH . RH .', 'J C . . RH . . .',
    ],
  },
]

/** Beats of count-in before the first bar. */
export const COUNT_IN = 4

export interface ChartCue {
  move: MoveId
  /** Beats from the start of the count-in. */
  beat: number
}

export function buildChart(level: Level): ChartCue[] {
  const cues: ChartCue[] = []
  for (const [bar, line] of level.bars.entries()) {
    const words = line.trim().split(/\s+/)
    if (words.length !== 4 && words.length !== 8) throw new Error(`Bar ${bar + 1} of ${level.name} has ${words.length} steps`)
    const step = 4 / words.length
    for (const [i, word] of words.entries()) {
      if (word === '.') continue
      const move = STEPS[word]
      if (!move) throw new Error(`Unknown step "${word}" in ${level.name}`)
      cues.push({ move, beat: COUNT_IN + bar * 4 + i * step })
    }
  }
  return cues
}

/** Every move a player knows by the time they play this level. */
export function knownMoves(levelIndex: number): Set<MoveId> {
  return new Set(LEVELS.slice(0, levelIndex + 1).flatMap((level) => level.teach))
}
