import { describe, expect, it } from 'vitest'
import { LIVES, Run, type Input } from '../src/games/ridge-run/run'

const still: Input = { lane: 0, jump: false, low: false }

/** Runs until the next row is reached, doing `act` once it is `lead` seconds away. */
function reachNextRow(run: Run, act: (seconds: number) => Input, dt = 1 / 60) {
  const row = run.rows.find((r) => !r.done)!
  const events = []
  while (!row.done && !run.over) events.push(...run.step(dt, act((row.at - run.d) / run.speed)))
  return { row, events }
}

describe('Run', () => {
  it('starts with a quiet stretch and teaches each move first', () => {
    const run = new Run(0, 1)
    expect(run.rows[0].at).toBeGreaterThanOrEqual(30)
    expect(run.rows.slice(0, 4).map((r) => r.cells.join(','))).toEqual([
      ',block,',
      'hurdle,hurdle,hurdle',
      'beam,beam,beam',
      'block,,block',
    ])
  })

  it('costs a life to run into a block, and stepping aside avoids it', () => {
    const hit = new Run(0, 1)
    reachNextRow(hit, () => still)
    expect(hit.lives).toBe(LIVES - 1)

    const dodge = new Run(0, 1)
    const { events } = reachNextRow(dodge, (s) => ({ ...still, lane: s < 1 ? 1 : 0 }))
    expect(dodge.lives).toBe(LIVES)
    expect(events).toContain('clear')
    expect(dodge.moves).toBe(1)
  })

  it('clears a hurdle with a jump just before it, not a late one', () => {
    const make = () => {
      const run = new Run(1, 1)
      reachNextRow(run, () => ({ ...still, lane: 1 }))
      return run
    }
    const good = make()
    let jumped = false
    reachNextRow(good, (s) => {
      const jump = !jumped && s < 0.35
      if (jump) jumped = true
      return { lane: 1, jump, low: false }
    })
    expect(good.lives).toBe(LIVES)

    const late = make()
    jumped = false
    reachNextRow(late, (s) => {
      const jump = !jumped && s < 0.03
      if (jump) jumped = true
      return { lane: 1, jump, low: false }
    })
    expect(late.lives).toBe(LIVES - 1)
  })

  it('passes under a beam only while low', () => {
    const make = () => {
      const run = new Run(1, 1)
      reachNextRow(run, () => ({ ...still, lane: 1 }))
      let jumped = false
      reachNextRow(run, (s) => {
        const jump = !jumped && s < 0.3
        if (jump) jumped = true
        return { lane: 1, jump, low: false }
      })
      return run
    }
    const low = make()
    reachNextRow(low, (s) => ({ lane: 1, jump: false, low: s < 0.4 }))
    expect(low.lives).toBe(LIVES)
    expect(low.squats).toBe(1)

    // A quick squat still keeps you low for a moment.
    const quick = make()
    reachNextRow(quick, (s) => ({ lane: 1, jump: false, low: s < 0.4 && s > 0.3 }))
    expect(quick.lives).toBe(LIVES)

    const standing = make()
    reachNextRow(standing, () => ({ lane: 1, jump: false, low: false }))
    expect(standing.lives).toBe(LIVES - 1)
  })

  it('always leaves a way through every row', () => {
    const run = new Run(0, 7)
    for (let i = 0; i < 4000; i++) run.step(1 / 30, { ...still, lane: 0 })
    // Lives ran out long ago, but rows were made the whole way.
    const fresh = new Run(0, 7)
    let rows = 0
    while (fresh.d < 3000) {
      for (const row of fresh.rows) {
        expect(row.cells.some((c) => c !== 'block')).toBe(true)
        rows += 1
      }
      fresh.rows.forEach((r) => (r.done = true))
      fresh.lives = 99
      fresh.step(0.5, still)
    }
    expect(rows).toBeGreaterThan(50)
    expect(run.over).toBe(true)
  })

  it('tells you what to do when a row is close', () => {
    const run = new Run(0, 1)
    expect(run.cue()).toBeNull()
    while (!run.cue()) run.step(1 / 60, still)
    expect(run.cue()?.move).toBe('left')
  })

  it('ends after the last life', () => {
    const run = new Run(0, 3)
    let over = false
    for (let i = 0; i < 20000 && !over; i++) over = run.step(1 / 30, still).includes('over')
    expect(over).toBe(true)
    expect(run.lives).toBe(0)
    expect(run.step(1 / 30, still)).toEqual([])
  })
})
