import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { openStore, type Store } from '../server/store'
import { cleanAssessment, doseFor, drillById, placeHandstand, placePushup, PROGRAMS, recommend, type Answers } from '../src/programs/curriculum'
import { sprite } from '../src/mentors/sprites'

const base: Answers = { goal: 'first-hold', hands: 'comfortable', pike: 'comfortable', exit: 'yes', equipment: ['wall', 'surface', 'floor'], comfort: 'fine' }

describe('handstand placement', () => {
  it('starts someone new to hand loading on supported weight shifts', () => {
    const p = placeHandstand({ ...base, hands: 'new', pike: 'new', exit: 'no' })
    expect(p.drill).toBe('hs-foundations')
    expect(p.easier).toBe(false)
    expect(p.changes.join(' ')).toMatch(/stable surface/)
  })
  it('uses the kneeling variation when there is no raised surface', () => {
    const p = placeHandstand({ ...base, hands: 'unsure', equipment: ['floor'] })
    expect(p).toMatchObject({ drill: 'hs-foundations', easier: true })
    expect(p.reason).toMatch(/weren’t sure/)
  })
  it('sends supported holders who are new to pike work to pike preparation', () => {
    expect(placeHandstand({ ...base, pike: 'new' })).toMatchObject({ drill: 'hs-pike-elevated', row: 'pike-prep' })
    expect(placeHandstand({ ...base, pike: 'new', equipment: ['floor'] })).toMatchObject({ drill: 'hs-pike' })
  })
  it('only offers wall work with a clear wall and a known exit', () => {
    expect(placeHandstand(base)).toMatchObject({ drill: 'hs-wall-walk', row: 'wall-control' })
    const noWall = placeHandstand({ ...base, equipment: ['floor', 'surface'] })
    expect(noWall).toMatchObject({ drill: 'hs-pike-pushup', row: 'ground-prep' })
    expect(noWall.reason).toMatch(/clear wall/)
    expect(placeHandstand({ ...base, exit: 'unsure' }).reason).toMatch(/controlled way down/)
    expect(drillById(noWall.drill)!.inversion).toBeFalsy()
  })
  it('pauses loaded work for pain and never makes it harder', () => {
    const p = placeHandstand({ ...base, comfort: 'pain' })
    expect(p).toMatchObject({ drill: 'mobility', row: 'pause' })
    expect(drillById(p.drill)!.loaded).toBe(false)
  })
  it('starts on the easier option when it is a little uncomfortable', () => {
    expect(placeHandstand({ ...base, pike: 'new', comfort: 'tender' })).toMatchObject({ drill: 'hs-pike-elevated', easier: true })
  })
  it('gives the same lesson for the same answers', () => {
    expect(placeHandstand({ ...base, pike: 'new' })).toEqual(placeHandstand({ ...base, pike: 'new' }))
  })
})

describe('push-up placement', () => {
  it('places by how many push-ups in a row', () => {
    expect(placePushup({ goal: 'habit', band: '0-5', equipment: ['surface'], comfort: 'fine' }).drill).toBe('pu-incline')
    expect(placePushup({ goal: 'habit', band: '0-5', equipment: ['floor'], comfort: 'fine' }).drill).toBe('pu-knee')
    expect(placePushup({ goal: 'habit', band: '6-15', equipment: ['floor'], comfort: 'fine' }).drill).toBe('pu-full')
    expect(placePushup({ goal: 'more', band: '30+', equipment: ['floor'], comfort: 'fine' }).drill).toBe('pu-volume')
    expect(placePushup({ goal: 'more', band: '30+', equipment: ['floor'], comfort: 'pain' }).drill).toBe('mobility')
  })
})

describe('assessment', () => {
  const answers = { ...base }
  it('makes a complete program without a weight', () => {
    const a = cleanAssessment('handstand', { answers, minutes: 15, days: [5, 1, 3] })
    expect(a).toEqual({ answers, minutes: 15, days: [1, 3, 5] })
  })
  it('refuses missing answers and bad schedules', () => {
    expect(cleanAssessment('handstand', { answers: { ...answers, hands: 'maybe' }, minutes: 15, days: [1] })).toMatch(/hands/i)
    expect(cleanAssessment('handstand', { answers, minutes: 12, days: [1] })).toMatch(/long/)
    expect(cleanAssessment('handstand', { answers, minutes: 15, days: [] })).toMatch(/days/)
    expect(cleanAssessment('handstand', { answers, minutes: 15, days: [1, 1] })).toMatch(/days/)
  })
  it('scales the dose to the time available', () => {
    const drill = drillById('hs-plank')!
    expect(doseFor(drill, false, 10).sets).toBe(2)
    expect(doseFor(drill, false, 15).sets).toBe(3)
    expect(doseFor(drill, false, 30).sets).toBe(4)
    expect(doseFor(drillById('hs-pike-pushup')!, false, 15).note).toMatch(/Up to 10/)
  })
})

describe('after a drill', () => {
  it('advances on easy, repeats on about right, regresses on too hard', () => {
    const now = { drill: 'hs-pike', easier: false }
    expect(recommend('handstand', base, now, 'easy', null)).toMatchObject({ choice: 'advance', options: { advance: { drill: 'hs-pike-elevated' } } })
    expect(recommend('handstand', base, now, 'right', null).choice).toBe('repeat')
    expect(recommend('handstand', base, now, 'hard', null)).toMatchObject({ choice: 'regress', options: { regress: { drill: 'hs-pike', easier: true } } })
  })
  it('does not advance into wall work without a wall and exit', () => {
    const r = recommend('handstand', { ...base, exit: 'no' }, { drill: 'hs-pike-pushup', easier: false }, 'easy', null)
    expect(r.choice).toBe('repeat')
    expect(r.options.advance).toBeUndefined()
    expect(r.reason).toMatch(/clear wall/)
  })
  it('pauses on pain, and comes back gently after mobility', () => {
    expect(recommend('handstand', base, { drill: 'hs-plank', easier: false }, 'pain', null)).toMatchObject({ choice: 'pause', options: { pause: { drill: 'mobility' } } })
    expect(recommend('handstand', base, { drill: 'mobility', easier: false }, 'right', 'hs-plank')).toMatchObject({ choice: 'advance', options: { advance: { drill: 'hs-plank', easier: true } } })
  })
  it('every drill has the whole lesson contract', () => {
    for (const program of Object.values(PROGRAMS)) {
      for (const d of program.drills) {
        expect(d.objective && d.plain && d.exit && d.cue.pip && d.cue.dex && d.setup.length && d.easier.title).toBeTruthy()
        expect(d.dose.reps ?? d.dose.seconds).toBeGreaterThan(0)
      }
    }
  })
})

describe('mentor sprites', () => {
  it('are 64 × 64 with a transparent background and differ from each other', () => {
    const pip = sprite('pip', 'neutral'), dex = sprite('dex', 'neutral')
    expect(pip).toHaveLength(64 * 64)
    expect(pip[0]).toBeNull()
    expect(pip.filter((c, i) => c !== dex[i]).length).toBeGreaterThan(500)
    expect(sprite('pip', 'cheer')).not.toEqual(sprite('pip', 'cheer2'))
  })
})

describe('program storage', () => {
  let store: Store
  let id: string
  beforeEach(() => { store = openStore(':memory:'); id = store.accounts.createGuest().id })
  afterEach(() => store.close())
  const newcomer = { answers: { ...base, hands: 'new', pike: 'new', exit: 'no', equipment: ['surface', 'floor'] }, minutes: 15, days: [1, 3, 5] }

  it('places two players differently from their answers, with no weight needed', () => {
    const friend = store.accounts.createGuest().id
    expect(store.programs.enroll(id, 'handstand', newcomer)).toMatchObject({ drill: 'hs-foundations', placement: { row: 'foundations' } })
    expect(store.programs.enroll(friend, 'handstand', { ...newcomer, answers: { ...newcomer.answers, hands: 'comfortable' } }))
      .toMatchObject({ drill: 'hs-pike-elevated', placement: { row: 'pike-prep' } })
    expect(store.accounts.get(id)!.body).toBeNull()
  })

  it('logs a drill once, saves the next drill, and keeps it through a mentor switch', () => {
    store.accounts.setMentor(id, 'pip')
    store.programs.enroll(id, 'handstand', newcomer)
    const log = { key: 's1', drill: 'hs-foundations', sets: [{ seconds: 20 }, { seconds: 18 }], feeling: 'easy', choice: 'advance' }
    const first = store.programs.log(id, 'handstand', log)
    expect(first).toMatchObject({ saved: true, enrollment: { drill: 'hs-plank', sessions: 1, lastFeeling: 'easy' } })
    expect(store.programs.log(id, 'handstand', log)).toMatchObject({ saved: false, enrollment: { drill: 'hs-plank', sessions: 1 } })
    expect(store.accounts.setMentor(id, 'dex').mentor).toBe('dex')
    const { enrollment, logs } = store.programs.get(id, 'handstand')
    expect(enrollment).toMatchObject({ drill: 'hs-plank', sessions: 1, assessment: { minutes: 15 } })
    expect(logs).toHaveLength(1)
    expect(logs[0]).toMatchObject({ drill: 'hs-foundations', next: 'hs-plank', feeling: 'easy' })
  })

  it('refuses options the rules do not offer and stale lessons', () => {
    store.programs.enroll(id, 'handstand', newcomer)
    expect(store.programs.log(id, 'handstand', { key: 'a', drill: 'hs-foundations', sets: [], feeling: 'pain', choice: 'advance' })).toMatch(/isn’t available/)
    expect(store.programs.log(id, 'handstand', { key: 'b', drill: 'hs-plank', sets: [], feeling: 'easy', choice: 'repeat' })).toMatch(/changed/)
    expect(store.programs.log(id, 'handstand', { key: 'c', drill: 'hs-foundations', sets: [], feeling: 'pain', choice: 'pause' }))
      .toMatchObject({ enrollment: { drill: 'mobility', pausedFrom: 'hs-foundations' } })
  })

  it('counts full push-ups from the program toward push-up records once', () => {
    store.programs.enroll(id, 'pushup', { answers: { goal: 'more', band: '6-15', equipment: ['floor'], comfort: 'fine' }, minutes: 15, days: [2] })
    const log = { key: 'p1', drill: 'pu-full', sets: [{ reps: 5 }, { reps: 4 }], feeling: 'right', choice: 'repeat' }
    store.programs.log(id, 'pushup', log)
    store.programs.log(id, 'pushup', log)
    expect(store.records.summary(id, 'pushup', 0)).toMatchObject({ total: 9, sets: 2 })
  })

  it('upgrades a version 2 database with training history', () => {
    const path = join(mkdtempSync(join(tmpdir(), 'rb-programs-')), 'v2.sqlite')
    const v2 = openStore(path)
    const old = v2.accounts.createGuest().id
    v2.records.add(old, { key: 'k1', exercise: 'squat', reps: 20, seconds: 40 }, 'practice')
    v2.db.exec(`DROP TABLE posts; DROP TABLE images; DROP TABLE challenge_days; DROP TABLE challenge_members; DROP TABLE challenges;
      DROP TABLE friends; DROP INDEX users_friend_code; ALTER TABLE users DROP COLUMN friend_code;
      DROP TABLE drill_logs; DROP TABLE enrollments; ALTER TABLE users DROP COLUMN mentor; PRAGMA user_version = 2;`)
    v2.close()
    const up = openStore(path)
    expect(up.db.prepare('PRAGMA user_version').get()!.user_version).toBe(4)
    expect(up.records.summary(old, 'squat', 0).total).toBe(20)
    expect(up.accounts.get(old)!.mentor).toBeNull()
    expect(up.programs.enroll(old, 'handstand', newcomer)).toMatchObject({ drill: 'hs-foundations' })
    up.close()
  })
})

describe('demo players', () => {
  it('seed the leaderboard once, however often the server starts', async () => {
    const { seedDemoPlayers } = await import('../server/demo')
    const store = openStore(':memory:')
    seedDemoPlayers(store)
    seedDemoPlayers(store)
    const push = store.ratings.board('nobody', 'pushup')
    expect(push.rows.map((r) => [r.name, r.best, r.matches])).toEqual([['Divyanshu', 17, 1], ['Ayush Kumar', 10, 1]])
    expect(store.ratings.board('nobody', 'squat').rows.map((r) => [r.name, r.best])).toEqual([['Ayush Kumar', 20]])
    store.close()
  })
})
