import type { Feeling } from '../programs/curriculum.ts'
import { MENTOR_COLORS, type MentorId } from './sprites.ts'

export type { MentorId }
export const MENTOR_IDS: MentorId[] = ['pip', 'dex']
export const isMentor = (value: unknown): value is MentorId => MENTOR_IDS.includes(value as MentorId)

type Voice = {
  name: string
  style: string
  intro: string
  sample: string
  welcome: string
  start: string
  feel: Record<Feeling, string>
  done: string
}

/** Both mentors teach the same lessons; only the voice and the art differ. */
export const MENTORS: Record<MentorId, Voice & { accent: string; soft: string }> = {
  pip: {
    ...MENTOR_COLORS.pip,
    name: 'Pip',
    style: 'Warm and patient',
    intro: 'Hi, I’m Pip. We’ll go one small step at a time, and you decide the pace.',
    sample: 'Let’s find a starting point you’d want to come back to.',
    welcome: 'Good to see you. Here’s where we left off.',
    start: 'Read the setup once, practise the exit, then start when you’re ready.',
    feel: {
      easy: 'Lovely. That felt easy, so you’re ready for a bit more.',
      right: 'That’s the sweet spot. One more time here builds real confidence.',
      hard: 'Thanks for telling me. Stepping back is how this sticks.',
      pain: 'Let’s stop loading your hands today. Your body matters more than the plan.',
    },
    done: 'You can close the app now. We’ll pick up right here next time.',
  },
  dex: {
    ...MENTOR_COLORS.dex,
    name: 'Dex',
    style: 'Concise and practical',
    intro: 'Dex. One drill a session, done well.',
    sample: 'One drill today. How did the last set feel?',
    welcome: 'Back again. Next drill’s ready.',
    start: 'Setup, exit, then go.',
    feel: {
      easy: 'Easy. Time to move up.',
      right: 'Right level. Repeat it.',
      hard: 'Too hard. Step back, then rebuild.',
      pain: 'Pain means stop. Loaded work is paused.',
    },
    done: 'Logged. Next drill is saved.',
  },
}
