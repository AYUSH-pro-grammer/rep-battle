export type Hand = 'left' | 'right'
export type Kind = 'straight' | 'hook' | 'uppercut' | 'duck'

export interface Move {
  /** Which hand throws it. A duck uses no hand. */
  hand: Hand | null
  kind: Kind
  /** Full name, for lessons. */
  name: string
  /** Short word on the pad. */
  label: string
  /** How to do it, in one or two sentences. */
  how: string
  /** The key that throws it when playing without the camera. */
  key: string
  keyName: string
}

export const MOVES = {
  jab: {
    hand: 'left', kind: 'straight', name: 'Left jab', label: 'JAB', key: 'f', keyName: 'F',
    how: 'A straight punch with your left hand. Snap it forward at the screen, then pull it straight back to your chin.',
  },
  cross: {
    hand: 'right', kind: 'straight', name: 'Right cross', label: 'CROSS', key: 'j', keyName: 'J',
    how: 'A straight punch with your right hand. Turn your shoulder in, punch forward at the screen, then pull it back.',
  },
  leftUppercut: {
    hand: 'left', kind: 'uppercut', name: 'Left uppercut', label: 'UPPERCUT', key: 'r', keyName: 'R',
    how: 'Dip your left fist down to your belly, then drive it straight up past your chin, palm facing you.',
  },
  rightUppercut: {
    hand: 'right', kind: 'uppercut', name: 'Right uppercut', label: 'UPPERCUT', key: 'u', keyName: 'U',
    how: 'Dip your right fist down to your belly, then drive it straight up past your chin, palm facing you.',
  },
  leftHook: {
    hand: 'left', kind: 'hook', name: 'Left hook', label: 'HOOK', key: 'd', keyName: 'D',
    how: 'Lift your left elbow to shoulder height and swing your fist sideways across in front of your face, like closing a door.',
  },
  rightHook: {
    hand: 'right', kind: 'hook', name: 'Right hook', label: 'HOOK', key: 'k', keyName: 'K',
    how: 'Lift your right elbow to shoulder height and swing your fist sideways across in front of your face, like closing a door.',
  },
  duck: {
    hand: null, kind: 'duck', name: 'Duck', label: 'DUCK', key: ' ', keyName: 'Space',
    how: 'Bend your knees and drop your head under the bar, then come straight back up. Keep your gloves up.',
  },
} as const satisfies Record<string, Move>

export type MoveId = keyof typeof MOVES

export const MOVE_IDS = Object.keys(MOVES) as MoveId[]

/** The move a hand makes with a kind of punch, or a duck. */
export function moveFor(hand: Hand | null, kind: Kind): MoveId {
  const id = MOVE_IDS.find((m) => MOVES[m].kind === kind && (kind === 'duck' || MOVES[m].hand === hand))
  if (!id) throw new Error(`No move for ${hand} ${kind}`)
  return id
}

const KIND_WORD: Record<Kind, string> = { straight: 'straight punch', hook: 'hook', uppercut: 'uppercut', duck: 'duck' }

/** What to say when the player did `did` but `want` was asked for. */
export function hintFor(want: MoveId, did: MoveId): string {
  const a: Move = MOVES[want]
  const b: Move = MOVES[did]
  if (a.kind === 'duck') return 'Keep your hands up and bend your knees to get under the bar.'
  if (b.kind === 'duck') return `No need to duck. Throw a ${a.name.toLowerCase()}.`
  if (a.hand !== b.hand) return `That was your ${b.hand} hand. Use your ${a.hand}.`
  switch (a.kind) {
    case 'straight':
      return b.kind === 'hook'
        ? 'That swung sideways. Punch straight forward, at the screen.'
        : 'That went up. Punch straight forward, at the screen.'
    case 'hook':
      return b.kind === 'straight'
        ? 'That went straight. Lift your elbow and swing across, sideways.'
        : 'That went up. Keep your fist at face height and swing across.'
    case 'uppercut':
      return b.kind === 'hook'
        ? 'That swung sideways. Start low and drive your fist upward.'
        : 'That went forward. Start low at your belly and drive upward.'
  }
  return `That looked like a ${KIND_WORD[b.kind]}.`
}
