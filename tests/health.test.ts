import { DatabaseSync } from 'node:sqlite'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { openStore, type Store } from '../server/store'
import {
  bmi, bmiZone, cleanBody, cleanGoals, defaultGoals, fromFeetInches, fromLb, gameKcal, kcalPerMinute, repsKcal,
  restingKcal, toFeetInches, toLb, type Body,
} from '../src/account/health'

const body = (extra: Partial<Body> = {}): Body => ({ weightKg: 70, heightCm: 175, age: 25, sex: 'male', units: 'metric', ...extra })

describe('calorie estimates', () => {
  it('counts only the burn on top of resting, from MET, weight and time', () => {
    // 100 push-ups take about 200 s: (8 − 1) × 70 kg × 200/3600 h.
    expect(repsKcal('pushup', 100, 70)).toBeCloseTo(27.2, 1)
    expect(repsKcal('squat', 100, 70)).toBeCloseTo(27.2, 1)
    // A minute of Rhythm Boxing: (5.5 − 1) × 70 / 60.
    expect(gameKcal('boxing', 60, 70)).toBeCloseTo(5.25, 2)
    expect(kcalPerMinute('candy-run', 70)).toBe(5.8)
    expect(kcalPerMinute('ridge-run', 70)).toBe(4.1)
  })

  it('scales with weight', () => {
    expect(repsKcal('pushup', 50, 90)).toBeCloseTo(repsKcal('pushup', 50, 45) * 2, 5)
  })
})

describe('body details', () => {
  it('works out BMI and its adult range', () => {
    expect(bmi(body())).toBe(22.9)
    expect(bmiZone(22.9).label).toBe('Healthy weight')
    expect(bmiZone(18.4).label).toBe('Underweight')
    expect(bmiZone(25).label).toBe('Overweight')
    expect(bmiZone(31).label).toBe('Obesity')
    expect(bmi(body({ heightCm: null }))).toBeNull()
  })

  it('gives a resting burn only with weight, height and age', () => {
    expect(restingKcal(body())).toBe(1674)
    expect(restingKcal(body({ sex: 'female' }))).toBe(1508)
    expect(restingKcal(body({ sex: null }))).toBe(1591)
    expect(restingKcal(body({ age: null }))).toBeNull()
  })

  it('lets every detail be left out, and rejects impossible values', () => {
    expect(cleanBody({ weightKg: null, heightCm: null, age: null, sex: null, units: 'metric' }))
      .toEqual({ weightKg: null, heightCm: null, age: null, sex: null, units: 'metric' })
    expect(cleanBody({ weightKg: 72.44, units: 'imperial' })).toMatchObject({ weightKg: 72.4, units: 'imperial' })
    expect(cleanBody({ weightKg: 900 })).toBeNull()
    expect(cleanBody({ heightCm: 40 })).toBeNull()
    expect(cleanBody({ age: 4 })).toBeNull()
    expect(cleanBody({ sex: 'robot' })).toBeNull()
  })

  it('converts pounds and feet', () => {
    expect(toLb(fromLb(154))).toBe(154)
    expect(toFeetInches(fromFeetInches(5, 9))).toEqual({ feet: 5, inches: 9 })
  })

  it('checks goals', () => {
    expect(cleanGoals({ pushup: 100, squat: 100, kcal: 80 })).toEqual({ pushup: 100, squat: 100, kcal: 80 })
    expect(cleanGoals({ pushup: -1, squat: 100, kcal: 80 })).toBeNull()
    expect(cleanGoals({ pushup: 10.5, squat: 100, kcal: 80 })).toBeNull()
    expect(defaultGoals('Titan').pushup).toBe(100)
  })
})

describe('health records', () => {
  let store: Store
  let now: number
  beforeEach(() => {
    now = Date.UTC(2026, 11, 10, 12)
    store = openStore(':memory:', () => now)
  })
  afterEach(() => store.close())

  it('saves body details and goals on the profile', () => {
    const user = store.accounts.createGuest()
    expect(user.body).toBeNull()
    expect(user.goals).toEqual(defaultGoals(null))
    const saved = store.accounts.update(user.id, { body: body({ sex: null }), goals: { pushup: 100, squat: 100, kcal: 50 } })
    expect(saved).toMatchObject({ body: { weightKg: 70, sex: null }, goals: { pushup: 100, squat: 100, kcal: 50 } })
    expect(store.accounts.update(user.id, { body: { weightKg: 5 } })).toMatch(/weight/)
  })

  it('adds up reps and camera games into calories for today and the week', () => {
    const { id } = store.accounts.createGuest()
    store.records.add(id, { key: 'a', exercise: 'pushup', reps: 30, seconds: 40 }, 'practice')
    store.records.add(id, { key: 'b', exercise: 'squat', reps: 20, seconds: 30 }, 'match')
    expect(store.records.addActivity(id, { key: 'g1', game: 'boxing', seconds: 120 })).toBe(true)
    expect(store.records.addActivity(id, { key: 'g1', game: 'boxing', seconds: 120 })).toBe(false)
    expect(store.records.addActivity(id, { key: 'g2', game: 'volleyball', seconds: 120 })).toMatch(/calories/)
    expect(store.records.addActivity(id, { key: 'g3', game: 'boxing', seconds: 2 })).toMatch(/range/)
    now -= 2 * 86_400_000
    store.records.add(id, { key: 'c', exercise: 'pushup', reps: 10, seconds: 15 }, 'practice')
    now += 2 * 86_400_000

    const health = store.records.health(id, 70, false, 0)
    expect(health.today.reps).toEqual({ pushup: 30, squat: 20 })
    expect(health.today.kcal.boxing).toBeCloseTo(10.5, 5)
    expect(health.today.total).toBeCloseTo(repsKcal('pushup', 50, 70) + 10.5, 5)
    expect(health.week.map((d) => Math.round(d.kcal * 10) / 10)).toEqual([0, 0, 0, 0, 2.7, 0, 24.1])
    expect(health.games.boxing).toEqual({ plays: 1, minutes: 2, average: 10.5 })
    expect(health.allTime).toBeCloseTo(repsKcal('pushup', 60, 70) + 10.5, 5)
  })

  it('deletes game activity with the account', () => {
    const { id } = store.accounts.createGuest()
    store.records.addActivity(id, { key: 'g', game: 'candy-run', seconds: 90 })
    store.accounts.remove(id)
    expect(store.db.prepare('SELECT COUNT(*) AS n FROM activities').get()!.n).toBe(0)
  })

  it('upgrades a version 1 database and keeps its users', () => {
    const path = join(mkdtempSync(join(tmpdir(), 'rb-health-')), 'old.sqlite')
    const old = new DatabaseSync(path)
    old.exec(`CREATE TABLE users (id TEXT PRIMARY KEY, kind TEXT NOT NULL, email TEXT UNIQUE, google_sub TEXT UNIQUE,
      password TEXT, name TEXT, level TEXT, color INTEGER NOT NULL DEFAULT 0, answers TEXT,
      onboarded INTEGER NOT NULL DEFAULT 0, avatar_version INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL);
      CREATE TABLE sessions (token TEXT PRIMARY KEY, user TEXT NOT NULL, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL);
      CREATE TABLE avatars (user TEXT PRIMARY KEY, mime TEXT NOT NULL, data BLOB NOT NULL);
      CREATE TABLE sets (id INTEGER PRIMARY KEY, user TEXT NOT NULL, key TEXT NOT NULL, exercise TEXT NOT NULL,
        reps INTEGER NOT NULL, seconds INTEGER NOT NULL, source TEXT NOT NULL, at INTEGER NOT NULL, UNIQUE (user, key));
      CREATE TABLE results (id TEXT PRIMARY KEY, data TEXT NOT NULL);
      CREATE TABLE ratings (player TEXT NOT NULL, exercise TEXT NOT NULL, elo INTEGER NOT NULL, matches INTEGER NOT NULL,
        PRIMARY KEY (player, exercise));
      INSERT INTO users (id, kind, name, level, created_at) VALUES ('u1', 'guest', 'Asha', 'Titan', 1);
      PRAGMA user_version = 1;`)
    old.close()
    const upgraded = openStore(path)
    const user = upgraded.accounts.get('u1')!
    expect(user).toMatchObject({ name: 'Asha', body: null, goals: defaultGoals('Titan') })
    expect(upgraded.records.addActivity('u1', { key: 'k', game: 'candy-run', seconds: 60 })).toBe(true)
    expect(upgraded.db.prepare('PRAGMA user_version').get()!.user_version).toBe(3)
    upgraded.close()
  })
})
