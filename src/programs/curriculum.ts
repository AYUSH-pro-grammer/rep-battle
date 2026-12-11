/**
 * Skill programs: the lessons, the assessment and the rules that place a
 * player and move them on. Shared by the server (which decides) and the app
 * (which shows the same reasons). Every decision here is a fixed table, so the
 * same answers always give the same lesson.
 *
 * The lesson text is a starting template written for this prototype. It has
 * not been reviewed by a coach, and nothing here judges technique.
 */
import type { MentorId } from '../mentors/sprites.ts'

export type ProgramId = 'handstand' | 'pushup'
export const PROGRAM_IDS: ProgramId[] = ['handstand', 'pushup']
export const CURRICULUM_VERSION = 1

export type Equip = 'wall' | 'surface' | 'floor' | 'supervision'
/** How a drill is completed: a hold timer, typed-in reps, or the camera push-up counter (typing is always allowed). */
export type Mode = 'timer' | 'manual' | 'pushup'
export type Pose = 'incline' | 'kneel' | 'plank' | 'pike' | 'pike-high' | 'wall' | 'mobility' | 'pushup' | 'handstand'
export type Feeling = 'easy' | 'right' | 'hard' | 'pain'
export type Choice = 'repeat' | 'regress' | 'advance' | 'pause'
export const FEELINGS: Feeling[] = ['easy', 'right', 'hard', 'pain']
export const FEELING_LABEL: Record<Feeling, string> = { easy: 'Easy', right: 'About right', hard: 'Too hard', pain: 'Pain' }

export type Dose = { sets: number; reps?: number; seconds?: number; rest: number; note?: string }
export type Variant = { title: string; plain: string; dose: Dose; pose: Pose; equipment: Equip[] }

export interface Drill {
  id: string
  title: string
  /** What it looks like, in everyday words. */
  plain: string
  objective: string
  equipment: Equip[]
  pose: Pose
  setup: string[]
  /** One cue, in each mentor's voice. */
  cue: Record<MentorId, string>
  dose: Dose
  easier: Variant
  mode: Mode
  exit: string
  /** Puts the head below the hips against a wall. Needs a clear wall and a known exit. */
  inversion?: boolean
  /** Puts weight on the hands. Paused when hand loading hurts. */
  loaded: boolean
}

export interface Question {
  id: string
  title: string
  help?: string
  multi?: boolean
  options: { id: string; label: string; plain?: string }[]
}

export interface Program {
  id: ProgramId
  title: string
  short: string
  learn: string[]
  prerequisites: string[]
  equipment: string
  time: string
  regressions: string
  questions: Question[]
  drills: Drill[]
}

const MOBILITY: Drill = {
  id: 'mobility', title: 'Wrist and shoulder mobility', loaded: false, mode: 'timer', pose: 'mobility',
  plain: 'Standing or seated circles and stretches, with no weight on your hands.',
  objective: 'Keep moving gently while loaded work is paused.',
  equipment: [],
  setup: ['Stand or sit tall.', 'Make slow wrist circles both ways, then easy arm circles.', 'Stop anything that hurts.'],
  cue: { pip: 'Slow and easy. If anything twinges, we just skip it today.', dex: 'Slow circles. Nothing that hurts.' },
  dose: { sets: 2, seconds: 45, rest: 20 },
  easier: { title: 'Rest instead', plain: 'Take the day off and come back when it feels better.', pose: 'mobility', equipment: [], dose: { sets: 1, seconds: 30, rest: 0 } },
  exit: 'Lower your arms and relax your shoulders.',
}

const HANDSTAND_DRILLS: Drill[] = [
  {
    id: 'hs-foundations', title: 'Supported weight shifts', loaded: true, mode: 'timer', pose: 'incline',
    plain: 'Hands on a sturdy bench or counter, body in a straight line, gently rocking your weight toward your hands.',
    objective: 'Get used to weight on your hands, and practise stepping out of the position.',
    equipment: ['surface'],
    setup: ['Put your hands shoulder-width apart on a stable bench, counter or step.', 'Walk your feet back until your body makes a straight line.', 'Rock your shoulders a little forward over your hands, then back. Keep breathing.'],
    cue: { pip: 'Spread your fingers wide, like you’re holding the surface. Let’s find a starting point you’d want to come back to.', dex: 'Fingers wide. Push the surface away.' },
    dose: { sets: 3, seconds: 20, rest: 45 },
    easier: { title: 'Kneeling weight shifts', plain: 'On hands and knees on the floor, rock your weight gently toward your hands.', pose: 'kneel', equipment: ['floor'], dose: { sets: 3, seconds: 20, rest: 45 } },
    exit: 'Walk your feet in and stand up. Practise this exit once before you start.',
  },
  {
    id: 'hs-plank', title: 'Plank hold on hands', loaded: true, mode: 'timer', pose: 'plank',
    plain: 'The top of a push-up: hands under shoulders, body straight from head to heels.',
    objective: 'Hold your body weight on your hands with straight arms.',
    equipment: ['floor'],
    setup: ['Hands under your shoulders, fingers spread.', 'Step back into a straight line.', 'Push the floor away so your upper back is slightly rounded.'],
    cue: { pip: 'Push the floor away and keep breathing. Steady beats long.', dex: 'Push away. Straight line. Breathe.' },
    dose: { sets: 3, seconds: 20, rest: 45 },
    easier: { title: 'Incline plank', plain: 'The same hold with your hands on a bench or step.', pose: 'incline', equipment: ['surface'], dose: { sets: 3, seconds: 20, rest: 45 } },
    exit: 'Lower your knees to the floor, then sit back.',
  },
  {
    id: 'hs-pike', title: 'Pike hold', loaded: true, mode: 'timer', pose: 'pike',
    plain: 'Hands and feet on the floor with your hips high, like an upside-down V.',
    objective: 'Get used to more of your weight over your hands, with your head between your arms.',
    equipment: ['floor'],
    setup: ['Start in a plank.', 'Walk your feet toward your hands and lift your hips high.', 'Shift your shoulders over your hands. Knees can bend.'],
    cue: { pip: 'Ears between your arms, and look at the floor between your hands.', dex: 'Hips high. Shoulders over hands.' },
    dose: { sets: 3, seconds: 15, rest: 45 },
    easier: { title: 'Bent-knee pike hold', plain: 'The same shape with your knees bent and feet closer to your hands.', pose: 'pike', equipment: ['floor'], dose: { sets: 3, seconds: 10, rest: 45 } },
    exit: 'Walk your feet back to a plank, or drop your knees to the floor.',
  },
  {
    id: 'hs-pike-elevated', title: 'Elevated pike hold', loaded: true, mode: 'timer', pose: 'pike-high',
    plain: 'Feet on a stable raised surface behind you, hands on the floor, hips stacked above your shoulders.',
    objective: 'Practise the upside-down V with more weight on your hands, still with your feet supported.',
    equipment: ['surface', 'floor'],
    setup: ['Kneel with a stable step or bench behind you.', 'Place your feet on it one at a time.', 'Walk your hands in until your hips are over your shoulders.'],
    cue: { pip: 'Keep your arms straight and your shoulders pushing tall. Small steps in are fine.', dex: 'Arms straight. Push tall through the shoulders.' },
    dose: { sets: 3, seconds: 15, rest: 60 },
    easier: { title: 'Pike hold on the floor', plain: 'Hips high with both feet on the floor.', pose: 'pike', equipment: ['floor'], dose: { sets: 3, seconds: 15, rest: 45 } },
    exit: 'Walk your hands forward, step one foot down, then the other, and kneel.',
  },
  {
    id: 'hs-pike-pushup', title: 'Scaled pike push-ups', loaded: true, mode: 'manual', pose: 'pike',
    plain: 'From a pike, bend your elbows to bring your head toward the floor in front of your hands, then push back up.',
    objective: 'Build pressing strength overhead, in a range you control.',
    equipment: ['floor'],
    setup: ['Get into a pike hold.', 'Bend your elbows a little, head travelling forward of your hands.', 'Push back up. Use only the depth you control.'],
    cue: { pip: 'Lower only as far as you can push back from. A small range counts.', dex: 'Small range. Controlled up.' },
    dose: { sets: 3, reps: 3, rest: 60, note: 'Up to 10 reps across comfortable sets.' },
    easier: { title: 'Quarter pike push-ups', plain: 'Bend your elbows just a little, two at a time.', pose: 'pike', equipment: ['floor'], dose: { sets: 2, reps: 2, rest: 60 } },
    exit: 'Drop your knees to the floor and sit back.',
  },
  {
    id: 'hs-wall-walk', title: 'Wall walk and exit practice', loaded: true, inversion: true, mode: 'timer', pose: 'wall',
    plain: 'Starting in a plank with your feet at a wall, walk your feet a short way up the wall, hold, then walk back down.',
    objective: 'Practise getting into a wall-supported position and coming back down under control.',
    equipment: ['wall', 'floor'],
    setup: ['Clear the space. Start in a plank, heels touching the wall.', 'Walk your feet a little up the wall and your hands a little toward it.', 'Stop well before you feel stuck. Practise the walk-down first.'],
    cue: { pip: 'Only go as high as you can walk back down from. The exit is the skill today.', dex: 'Low is fine. Own the walk-down.' },
    dose: { sets: 3, seconds: 10, rest: 60 },
    easier: { title: 'Feet on a step by the wall', plain: 'Feet on a low step instead, hips not past your shoulders.', pose: 'pike-high', equipment: ['surface'], dose: { sets: 3, seconds: 10, rest: 60 } },
    exit: 'Walk your hands out and your feet down the wall, one step at a time, back to a plank.',
  },
  {
    id: 'hs-wall-hold', title: 'Chest-to-wall hold', loaded: true, inversion: true, mode: 'timer', pose: 'wall',
    plain: 'Walked up the wall, hands about a hand-length from it, body long, holding still.',
    objective: 'Hold a wall-supported handstand shape and come down under control.',
    equipment: ['wall', 'floor'],
    setup: ['Walk up the wall as in the last lesson.', 'Bring your hands only as close as you can control.', 'Squeeze your legs together and push tall.'],
    cue: { pip: 'Push tall like you’re reaching the ceiling with your feet. Come down whenever you want.', dex: 'Push tall. Come down early, not late.' },
    dose: { sets: 3, seconds: 20, rest: 75 },
    easier: { title: 'Half-height wall walk', plain: 'Walk only halfway up and hold.', pose: 'wall', equipment: ['wall', 'floor'], dose: { sets: 3, seconds: 10, rest: 60 } },
    exit: 'Walk down the wall the way you came up. Don’t drop.',
  },
  {
    id: 'hs-toe-pulls', title: 'Wall toe pulls', loaded: true, inversion: true, mode: 'manual', pose: 'wall',
    plain: 'In a chest-to-wall hold, lift one or both toes off the wall for a moment, then touch back.',
    objective: 'Feel balance through your hands while the wall is still right there.',
    equipment: ['wall', 'floor'],
    setup: ['Get into a chest-to-wall hold.', 'Press into your fingertips and lift a toe off the wall for a moment.', 'Touch back softly.'],
    cue: { pip: 'Fingertips do the steering. Tiny lifts are perfect.', dex: 'Fingertips steer. Tiny lifts.' },
    dose: { sets: 3, reps: 5, rest: 75 },
    easier: { title: 'Shoulder shrugs on the wall', plain: 'In a wall hold, push tall then relax, five times.', pose: 'wall', equipment: ['wall', 'floor'], dose: { sets: 3, reps: 5, rest: 75 } },
    exit: 'Walk down the wall. If you lose balance away from the wall, tuck your head and roll, only if you have practised it.',
  },
]

const PUSHUP_DRILLS: Drill[] = [
  {
    id: 'pu-incline', title: 'Incline push-ups', loaded: true, mode: 'manual', pose: 'incline',
    plain: 'Push-ups with your hands on a bench, counter or step.',
    objective: 'Practise a full push-up range with less of your weight.',
    equipment: ['surface'],
    setup: ['Hands on a stable surface, a little wider than your shoulders.', 'Step back into a straight line.', 'Lower your chest toward the edge, then push away.'],
    cue: { pip: 'Chest to the edge and back. Smooth is the goal.', dex: 'Chest down, push away.' },
    dose: { sets: 3, reps: 8, rest: 60 },
    easier: { title: 'Wall push-ups', plain: 'Hands on a wall, standing an arm’s length away.', pose: 'incline', equipment: ['wall'], dose: { sets: 3, reps: 8, rest: 45 } },
    exit: 'Walk your feet in and stand up.',
  },
  {
    id: 'pu-knee', title: 'Knee push-ups', loaded: true, mode: 'manual', pose: 'kneel',
    plain: 'Push-ups from your knees, body straight from head to knees.',
    objective: 'Build strength through the full range on the floor.',
    equipment: ['floor'],
    setup: ['Kneel, hands under your shoulders.', 'Walk your hands forward until your body is straight from head to knees.', 'Lower your chest, then push back up.'],
    cue: { pip: 'Hips stay in line with your shoulders. You’ve got this.', dex: 'Hips in line. Full range.' },
    dose: { sets: 3, reps: 8, rest: 60 },
    easier: { title: 'Incline push-ups', plain: 'Hands on a bench or step.', pose: 'incline', equipment: ['surface'], dose: { sets: 3, reps: 8, rest: 60 } },
    exit: 'Sit back on your heels.',
  },
  {
    id: 'pu-full', title: 'Full push-ups', loaded: true, mode: 'pushup', pose: 'pushup',
    plain: 'Push-ups from your toes. The camera can count them.',
    objective: 'Do clean sets of full push-ups.',
    equipment: ['floor'],
    setup: ['Hands under your shoulders, feet together.', 'Lower until your elbows are bent about 90°.', 'Push back up to straight arms.'],
    cue: { pip: 'Stop the set while it still feels clean. That’s a win.', dex: 'Clean reps only. Stop when they slow.' },
    dose: { sets: 3, reps: 5, rest: 75 },
    easier: { title: 'Knee push-ups', plain: 'From your knees.', pose: 'kneel', equipment: ['floor'], dose: { sets: 3, reps: 6, rest: 60 } },
    exit: 'Lower to the floor, or drop your knees.',
  },
  {
    id: 'pu-sets', title: 'Steady sets', loaded: true, mode: 'pushup', pose: 'pushup',
    plain: 'Three sets of full push-ups with the same rest each time.',
    objective: 'Make every set match the first one.',
    equipment: ['floor'],
    setup: ['Set up as for full push-ups.', 'Do the reps, then rest the full time.', 'Aim for the same count each set.'],
    cue: { pip: 'Same rhythm every set. Consistency is the whole program.', dex: 'Same count, every set.' },
    dose: { sets: 3, reps: 8, rest: 75 },
    easier: { title: 'Shorter sets', plain: 'Five reps a set.', pose: 'pushup', equipment: ['floor'], dose: { sets: 3, reps: 5, rest: 75 } },
    exit: 'Lower to the floor.',
  },
  {
    id: 'pu-volume', title: 'Building sets', loaded: true, mode: 'pushup', pose: 'pushup',
    plain: 'Longer sets of full push-ups.',
    objective: 'Build up to sets of twelve.',
    equipment: ['floor'],
    setup: ['Set up as for full push-ups.', 'Keep a steady pace, about a second down and a second up.', 'Rest the full time between sets.'],
    cue: { pip: 'Breathe out as you push. Steady pace all the way.', dex: 'Breathe out on the push.' },
    dose: { sets: 3, reps: 12, rest: 90 },
    easier: { title: 'Steady sets', plain: 'Eight reps a set.', pose: 'pushup', equipment: ['floor'], dose: { sets: 3, reps: 8, rest: 75 } },
    exit: 'Lower to the floor.',
  },
  {
    id: 'pu-tempo', title: 'Slow lowering', loaded: true, mode: 'pushup', pose: 'pushup',
    plain: 'Full push-ups, lowering slowly for three seconds each rep.',
    objective: 'Control the way down.',
    equipment: ['floor'],
    setup: ['Set up as for full push-ups.', 'Count three seconds on the way down.', 'Push up at a normal pace.'],
    cue: { pip: 'One, two, three down. Then up. Lovely and slow.', dex: 'Three seconds down.' },
    dose: { sets: 4, reps: 10, rest: 90 },
    easier: { title: 'Building sets', plain: 'Normal pace, twelve reps.', pose: 'pushup', equipment: ['floor'], dose: { sets: 3, reps: 12, rest: 90 } },
    exit: 'Lower to the floor.',
  },
]

const COMFORT: Question = {
  id: 'comfort', title: 'Do your wrists or shoulders hurt when you put weight on your hands today?',
  help: 'Be honest. A sore day changes the plan, never makes it harder.',
  options: [
    { id: 'fine', label: 'No, they feel fine' },
    { id: 'tender', label: 'A little uncomfortable' },
    { id: 'pain', label: 'Yes, it hurts' },
  ],
}

export const PROGRAMS: Record<ProgramId, Program> = {
  handstand: {
    id: 'handstand', title: 'Learn a handstand', short: 'From weight on your hands to a wall-supported hold, one drill at a time.',
    learn: ['Put weight on your hands with confidence', 'Pike holds and scaled pike push-ups', 'Getting into and out of a wall-supported position', 'Control against the wall, as preparation for freestanding practice'],
    prerequisites: ['No wrist or shoulder pain when you load your hands', 'Freestanding handstands are not taught here; practise those with a coach'],
    equipment: 'Floor space. A stable bench or step and a clear wall unlock more lessons. A spotter helps.',
    time: '10 to 30 minutes, 2 to 5 days a week',
    regressions: 'Every lesson has an easier option, and you can step back a lesson at any time.',
    questions: [
      { id: 'goal', title: 'What would you like to work toward?', options: [
        { id: 'first-hold', label: 'My first wall-supported hold' },
        { id: 'control', label: 'More control against the wall' },
        { id: 'freestanding', label: 'Preparation for freestanding practice' },
      ] },
      { id: 'hands', title: 'Can you comfortably support your weight on your hands?', help: 'For example, holding the top of a push-up for 30 seconds.', options: [
        { id: 'new', label: 'Not yet', plain: 'It’s new to me' },
        { id: 'comfortable', label: 'Yes', plain: 'Supported holds feel fine' },
        { id: 'unsure', label: 'Unsure' },
      ] },
      { id: 'pike', title: 'Have you held a pike before?', help: 'Hands and feet on the floor with your hips high, like an upside-down V.', options: [
        { id: 'new', label: 'New to pike holds' },
        { id: 'comfortable', label: 'Yes, comfortably' },
        { id: 'unsure', label: 'Unsure' },
      ] },
      { id: 'exit', title: 'Have you got into a wall-supported position and come back down under control?', help: 'For example, walking your feet up a wall and walking them back down.', options: [
        { id: 'yes', label: 'Yes, in and out' },
        { id: 'no', label: 'No' },
        { id: 'unsure', label: 'Unsure' },
      ] },
      { id: 'equipment', title: 'Do you have a clear wall and a stable raised surface?', help: 'Pick everything you have today.', multi: true, options: [
        { id: 'wall', label: 'A clear wall', plain: 'Nothing on it or near it' },
        { id: 'surface', label: 'A stable raised surface', plain: 'A bench, step or sturdy counter' },
        { id: 'floor', label: 'Floor space', plain: 'About two metres clear' },
        { id: 'supervision', label: 'Someone to spot me' },
      ] },
      COMFORT,
    ],
    drills: HANDSTAND_DRILLS,
  },
  pushup: {
    id: 'pushup', title: 'Push-up consistency', short: 'Steady sets, three times a week, from incline push-ups to sets of twelve.',
    learn: ['A full push-up range, at your level', 'Matching every set to the first one', 'Slow, controlled lowering'],
    prerequisites: ['No wrist or shoulder pain when you load your hands'],
    equipment: 'Floor space. A bench or step for the easier lessons.',
    time: '10 to 20 minutes, 2 to 5 days a week',
    regressions: 'Each lesson has an easier option, from wall push-ups up.',
    questions: [
      { id: 'goal', title: 'What would you like from this?', options: [
        { id: 'habit', label: 'A steady habit' },
        { id: 'more', label: 'More push-ups in a row' },
        { id: 'first', label: 'My first full push-up' },
      ] },
      { id: 'band', title: 'How many push-ups can you do in a row?', options: [
        { id: '0-5', label: '0–5' }, { id: '6-15', label: '6–15' }, { id: '16-30', label: '16–30' }, { id: '30+', label: 'More than 30' },
        { id: 'unsure', label: 'Unsure' },
      ] },
      { id: 'equipment', title: 'What do you have today?', multi: true, options: [
        { id: 'surface', label: 'A stable raised surface', plain: 'A bench, step or sturdy counter' },
        { id: 'wall', label: 'A clear wall' },
        { id: 'floor', label: 'Floor space' },
      ] },
      COMFORT,
    ],
    drills: PUSHUP_DRILLS,
  },
}

export const MINUTES = [10, 15, 20, 30] as const
export type Minutes = typeof MINUTES[number]
export type Answers = Record<string, string | string[]>
export type Assessment = { answers: Answers; minutes: Minutes; days: number[] }

export type Placement = {
  drill: string
  easier: boolean
  row: string
  title: string
  reason: string
  changes: string[]
}

export function drillById(id: string): Drill | undefined {
  if (id === MOBILITY.id) return MOBILITY
  for (const program of Object.values(PROGRAMS)) {
    const drill = program.drills.find((d) => d.id === id)
    if (drill) return drill
  }
}
export const isProgram = (value: unknown): value is ProgramId => PROGRAM_IDS.includes(value as ProgramId)

const has = (a: Answers, id: string, value: string) => {
  const v = a[id]
  return Array.isArray(v) ? v.includes(value) : v === value
}
export const canInvert = (a: Answers) => has(a, 'equipment', 'wall') && has(a, 'exit', 'yes') && !has(a, 'comfort', 'pain')

/** Checks answers against the program's questions and the schedule. */
export function cleanAssessment(program: ProgramId, value: unknown): Assessment | string {
  if (!value || typeof value !== 'object') return 'Answer the questions first.'
  const { answers, minutes, days } = value as Record<string, unknown>
  if (!answers || typeof answers !== 'object') return 'Answer the questions first.'
  const clean: Answers = {}
  for (const q of PROGRAMS[program].questions) {
    const raw = (answers as Record<string, unknown>)[q.id]
    const ids = q.options.map((o) => o.id)
    if (q.multi) {
      if (!Array.isArray(raw)) return `Answer: ${q.title}`
      clean[q.id] = ids.filter((id) => raw.includes(id))
    } else {
      if (typeof raw !== 'string' || !ids.includes(raw)) return `Answer: ${q.title}`
      clean[q.id] = raw
    }
  }
  if (!MINUTES.includes(minutes as Minutes)) return 'Pick how long each session is.'
  if (!Array.isArray(days) || days.some((d) => !Number.isInteger(d) || d < 0 || d > 6) || new Set(days).size !== days.length || days.length < 1 || days.length > 6) {
    return 'Pick 1 to 6 training days.'
  }
  return { answers: clean, minutes: minutes as Minutes, days: [...days as number[]].sort((x, y) => x - y) }
}

const PAUSE: Placement = {
  drill: MOBILITY.id, easier: false, row: 'pause', title: 'Pause loaded work',
  reason: 'You said putting weight on your hands hurts today, so loaded work is paused. Today is gentle mobility with no weight on your hands, or you can end or move the session.',
  changes: ['No weight on your hands today', 'End or move the session if you prefer', 'If pain keeps coming back, check with a professional'],
}

/** The handstand placement table. */
export function placeHandstand(a: Answers): Placement {
  if (has(a, 'comfort', 'pain')) return PAUSE
  const tender = has(a, 'comfort', 'tender')
  const tenderNote = tender ? ['Starting with the easier option, since your wrists or shoulders feel a little uncomfortable'] : []
  const surface = has(a, 'equipment', 'surface')
  if (!has(a, 'hands', 'comfortable')) {
    return {
      drill: 'hs-foundations', easier: tender || !surface, row: 'foundations', title: 'Foundations',
      reason: has(a, 'hands', 'unsure')
        ? 'You weren’t sure about holding your weight on your hands, so you start with supported weight shifts and learn the exit first.'
        : 'Putting weight on your hands is new, so you start with supported weight shifts and learn the exit first.',
      changes: [
        surface ? 'Hands on a stable surface for a short supported hold' : 'Kneeling on the floor, since you don’t have a raised surface',
        'Setup and exit taught before the hold', 'An easier variation is always one tap away', ...tenderNote,
      ],
    }
  }
  if (!has(a, 'pike', 'comfortable')) {
    return {
      drill: surface ? 'hs-pike-elevated' : 'hs-pike', easier: tender, row: 'pike-prep', title: 'Pike preparation',
      reason: has(a, 'pike', 'unsure')
        ? 'Supported holds feel fine but you weren’t sure about pike work, so you start with pike preparation.'
        : 'Supported holds feel fine and pike work is new to you, so you start with pike preparation.',
      changes: [
        surface ? 'Feet raised on your stable surface' : 'Feet on the floor, since you don’t have a raised surface',
        'Holds timed with the timer; scaled pike push-ups come next and are logged by hand', ...tenderNote,
      ],
    }
  }
  if (canInvert(a)) {
    return {
      drill: 'hs-wall-walk', easier: tender, row: 'wall-control', title: 'Wall-supported control',
      reason: 'You’re comfortable with pike work, have a clear wall and know how to come down, so you start with a short wall-supported practice.',
      changes: ['A short supported practice block, low on the wall', 'You can repeat this stage as often as you like', ...tenderNote],
    }
  }
  const why = !has(a, 'equipment', 'wall') ? 'you don’t have a clear wall today' : 'you haven’t practised a controlled way down yet'
  return {
    drill: 'hs-pike-pushup', easier: tender, row: 'ground-prep', title: 'Ground-based preparation',
    reason: `You’re ready for harder pike work, but ${why}, so this session stays on the ground.`,
    changes: ['No upside-down positions in this session', 'Scaled pike push-ups, logged by hand', ...tenderNote],
  }
}

/** The push-up placement table. */
export function placePushup(a: Answers): Placement {
  if (has(a, 'comfort', 'pain')) return PAUSE
  const tender = has(a, 'comfort', 'tender')
  const surface = has(a, 'equipment', 'surface')
  const band = a.band
  const table: Record<string, [string, string, string]> = {
    '0-5': [surface ? 'pu-incline' : 'pu-knee', 'Build the range', surface ? 'With up to 5 in a row, you start with incline push-ups on your raised surface.' : 'With up to 5 in a row and no raised surface, you start with knee push-ups.'],
    unsure: [surface ? 'pu-incline' : 'pu-knee', 'Build the range', 'You weren’t sure how many you can do, so you start with an easier version and move up from there.'],
    '6-15': ['pu-full', 'Full push-ups', 'With 6 to 15 in a row, you start with short sets of full push-ups.'],
    '16-30': ['pu-sets', 'Steady sets', 'With 16 to 30 in a row, you start with steady sets of eight.'],
    '30+': ['pu-volume', 'Building sets', 'With more than 30 in a row, you start with sets of twelve.'],
  }
  const [drill, title, reason] = table[String(band)] ?? table.unsure
  return {
    drill, easier: tender, row: `pushup-${band}`, title, reason,
    changes: [PUSHUP_DRILLS.find((d) => d.id === drill)!.mode === 'pushup' ? 'The camera can count your reps, or type them in' : 'Log your reps by hand',
      ...(tender ? ['Starting with the easier option, since your wrists or shoulders feel a little uncomfortable'] : [])],
  }
}

export const place = (program: ProgramId, a: Answers) => (program === 'handstand' ? placeHandstand(a) : placePushup(a))

/** The dose for a session, scaled to the minutes the player has. */
export function doseFor(drill: Drill, easier: boolean, minutes: number): Dose {
  const base = easier ? drill.easier.dose : drill.dose
  const sets = minutes <= 10 ? Math.min(base.sets, 2) : minutes >= 30 ? base.sets + 1 : base.sets
  return { ...base, sets: Math.max(1, sets) }
}

/** Whether the player has what a drill needs. */
export function allowed(drill: Drill, a: Answers): boolean {
  if (drill.inversion && !canInvert(a)) return false
  if (drill.equipment.includes('surface') && !has(a, 'equipment', 'surface')) return false
  if (drill.equipment.includes('wall') && !has(a, 'equipment', 'wall')) return false
  return true
}

export type SetLog = { reps?: number; seconds?: number }

export type Enrollment = {
  program: ProgramId
  version: number
  assessment: Assessment
  placement: Placement
  drill: string
  easier: boolean
  pausedFrom: string | null
  sessions: number
  lastFeeling: Feeling | null
  reason: string | null
  startedAt: number
  updatedAt: number
}

export type DrillLog = {
  key: string
  drill: string
  easier: boolean
  sets: SetLog[]
  feeling: Feeling
  choice: Choice
  next: string
  reason: string
  at: number
}

export type Step = { drill: string; easier: boolean }
export type Recommendation = { choice: Choice; reason: string; options: Partial<Record<Choice, Step>> }

/**
 * What to do after a drill, from how it felt. The player picks from the
 * options; the recommendation is just the default.
 */
export function recommend(program: ProgramId, a: Answers, current: Step, feeling: Feeling, pausedFrom: string | null): Recommendation {
  const drills = PROGRAMS[program].drills
  const options: Partial<Record<Choice, Step>> = { repeat: current }
  if (current.drill === MOBILITY.id) {
    const back = pausedFrom ?? place(program, { ...a, comfort: 'fine' }).drill
    if (feeling === 'pain') return { choice: 'pause', options: { pause: current }, reason: 'It still hurts, so loaded work stays paused. Rest, and check with a professional if it keeps happening.' }
    options.advance = { drill: back, easier: true }
    return { choice: 'advance', options, reason: 'Mobility felt fine, so you can go back to your lesson with the easier option, or keep things gentle one more time.' }
  }
  if (feeling === 'pain') {
    return { choice: 'pause', options: { pause: { drill: MOBILITY.id, easier: false } }, reason: 'You felt pain, so loaded work is paused. Next time is gentle mobility, or rest.' }
  }
  const index = drills.findIndex((d) => d.id === current.drill)
  const next = drills.slice(index + 1).find((d) => allowed(d, a))
  const blocked = drills[index + 1] && !allowed(drills[index + 1], a)
  const prev = [...drills.slice(0, index)].reverse().find((d) => allowed(d, a))
  if (current.easier) options.advance = { drill: current.drill, easier: false }
  else if (next) options.advance = { drill: next.id, easier: false }
  if (!current.easier) options.regress = { drill: current.drill, easier: true }
  else if (prev) options.regress = { drill: prev.id, easier: false }

  if (feeling === 'easy') {
    if (options.advance) {
      return { choice: 'advance', options, reason: current.easier ? 'That felt easy, so next time try the full version.' : `That felt easy, so next time moves on to ${drillById(options.advance.drill)!.title.toLowerCase()}.` }
    }
    return { choice: 'repeat', options, reason: blocked
      ? 'That felt easy, but the next lesson goes upside down against a wall and needs a clear wall and a controlled way down, so you stay here for now.'
      : 'That felt easy and it’s the last lesson, so keep repeating it and enjoy the control.' }
  }
  if (feeling === 'hard') {
    return { choice: options.regress ? 'regress' : 'repeat', options, reason: options.regress
      ? (current.easier ? `That was too hard, so next time steps back to ${drillById(options.regress.drill)!.title.toLowerCase()}.` : 'That was too hard, so next time uses the easier option of the same lesson.')
      : 'That was too hard, so next time repeats it with fewer sets if you need.' }
  }
  return { choice: 'repeat', options, reason: 'About right is where progress happens, so next time repeats this lesson.' }
}

/** The next training day on or after `from` (a weekday index), given the chosen days. */
export function nextDay(days: number[], from: number): number {
  for (let i = 0; i < 7; i++) if (days.includes((from + i) % 7)) return (from + i) % 7
  return from
}
