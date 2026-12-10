import type { DatabaseSync } from 'node:sqlite'
import {
  cleanAssessment, CURRICULUM_VERSION, drillById, FEELINGS, place, PROGRAMS, recommend,
  type Choice, type DrillLog, type Enrollment, type Feeling, type ProgramId, type SetLog, type Step,
} from '../src/programs/curriculum.ts'
import type { Records } from './records.ts'

const CHOICES: Choice[] = ['repeat', 'regress', 'advance', 'pause']

/** Program enrollments and the drills logged in them, one enrollment per program per player. */
export class Programs {
  constructor(private db: DatabaseSync, private records: Records, private now = Date.now) {}

  private row(user: string, program: ProgramId): Enrollment | null {
    const row = this.db.prepare('SELECT * FROM enrollments WHERE user = ? AND program = ?').get(user, program)
    if (!row) return null
    return {
      program, version: Number(row.version),
      assessment: JSON.parse(String(row.assessment)), placement: JSON.parse(String(row.placement)),
      drill: String(row.drill), easier: Boolean(row.easier), pausedFrom: row.paused_from ? String(row.paused_from) : null,
      sessions: Number(row.sessions), lastFeeling: row.last_feeling ? String(row.last_feeling) as Feeling : null,
      reason: row.reason ? String(row.reason) : null,
      startedAt: Number(row.started_at), updatedAt: Number(row.updated_at),
    }
  }

  list(user: string): Enrollment[] {
    return (Object.keys(PROGRAMS) as ProgramId[]).map((id) => this.row(user, id)).filter((e): e is Enrollment => e !== null)
  }

  get(user: string, program: ProgramId): { enrollment: Enrollment | null; logs: DrillLog[] } {
    const logs = this.db.prepare('SELECT * FROM drill_logs WHERE user = ? AND program = ? ORDER BY at DESC, id DESC LIMIT 20')
      .all(user, program).map((row) => ({
        key: String(row.key), drill: String(row.drill), easier: Boolean(row.easier), sets: JSON.parse(String(row.sets)),
        feeling: String(row.feeling) as Feeling, choice: String(row.choice) as Choice, next: String(row.next_drill),
        reason: String(row.reason), at: Number(row.at),
      }))
    return { enrollment: this.row(user, program), logs }
  }

  /**
   * Enrolls, or re-assesses an existing enrollment. The placement table picks the
   * first lesson; history and the session count are kept.
   */
  enroll(user: string, program: ProgramId, value: unknown): Enrollment | string {
    const assessment = cleanAssessment(program, value)
    if (typeof assessment === 'string') return assessment
    const placement = place(program, assessment.answers)
    const now = this.now()
    this.db.prepare(`INSERT INTO enrollments (user, program, version, assessment, placement, drill, easier, paused_from, sessions, started_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, NULL, 0, ?, ?)
      ON CONFLICT (user, program) DO UPDATE SET version = excluded.version, assessment = excluded.assessment,
        placement = excluded.placement, drill = excluded.drill, easier = excluded.easier, paused_from = NULL,
        reason = NULL, updated_at = excluded.updated_at`)
      .run(user, program, CURRICULUM_VERSION, JSON.stringify(assessment), JSON.stringify(placement), placement.drill, placement.easier ? 1 : 0, now, now)
    return this.row(user, program)!
  }

  /** Changes the training days, keeping everything else. */
  schedule(user: string, program: ProgramId, days: unknown, minutes: unknown): Enrollment | string {
    const current = this.row(user, program)
    if (!current) return 'Start the program first.'
    const checked = cleanAssessment(program, { ...current.assessment, days, minutes: minutes ?? current.assessment.minutes })
    if (typeof checked === 'string') return checked
    this.db.prepare('UPDATE enrollments SET assessment = ?, updated_at = ? WHERE user = ? AND program = ?')
      .run(JSON.stringify(checked), this.now(), user, program)
    return this.row(user, program)!
  }

  leave(user: string, program: ProgramId) {
    this.db.prepare('DELETE FROM enrollments WHERE user = ? AND program = ?').run(user, program)
  }

  /**
   * Logs the current drill and moves to the step the player chose. Saving the
   * same key again changes nothing.
   */
  log(user: string, program: ProgramId, body: Record<string, unknown>): { enrollment: Enrollment; saved: boolean } | string {
    const { key, drill, sets, feeling, choice } = body
    if (typeof key !== 'string' || !key || key.length > 80) return 'Missing session ID.'
    const current = this.row(user, program)
    if (!current) return 'Start the program first.'
    if (this.db.prepare('SELECT 1 FROM drill_logs WHERE user = ? AND key = ?').get(user, key)) return { enrollment: current, saved: false }
    if (drill !== current.drill) return 'This lesson changed on another device. Reload to see the latest.'
    if (!FEELINGS.includes(feeling as Feeling)) return 'Say how it felt.'
    if (!CHOICES.includes(choice as Choice)) return 'Pick what to do next.'
    if (!Array.isArray(sets) || sets.length > 12) return 'Log 0 to 12 sets.'
    const clean: SetLog[] = []
    for (const s of sets) {
      if (!s || typeof s !== 'object') return 'A set could not be read.'
      const { reps, seconds } = s as Record<string, unknown>
      const set: SetLog = {}
      if (reps !== undefined) {
        if (!Number.isInteger(reps) || (reps as number) < 0 || (reps as number) > 200) return 'Reps must be 0 to 200.'
        set.reps = reps as number
      }
      if (seconds !== undefined) {
        if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds < 0 || seconds > 600) return 'Hold time must be 0 to 600 seconds.'
        set.seconds = Math.round(seconds)
      }
      clean.push(set)
    }
    // The player may switch to the easier option during the lesson.
    const step: Step = { drill: current.drill, easier: typeof body.easier === 'boolean' && current.drill !== 'mobility' ? body.easier : current.easier }
    const advice = recommend(program, current.assessment.answers, step, feeling as Feeling, current.pausedFrom)
    const next = advice.options[choice as Choice]
    if (!next) return 'That option isn’t available for this lesson.'
    const reason = choice === advice.choice ? advice.reason : `You chose to ${choice === 'advance' ? 'move on' : choice === 'regress' ? 'step back' : choice === 'pause' ? 'pause' : 'repeat'}.`
    const pausedFrom = next.drill === 'mobility' ? (current.drill === 'mobility' ? current.pausedFrom : current.drill) : null
    const now = this.now()
    this.db.exec('BEGIN IMMEDIATE')
    try {
      this.db.prepare(`INSERT INTO drill_logs (user, program, key, drill, easier, sets, feeling, choice, next_drill, next_easier, reason, at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(user, program, key, current.drill, step.easier ? 1 : 0, JSON.stringify(clean), String(feeling), String(choice), next.drill, next.easier ? 1 : 0, reason, now)
      this.db.prepare(`UPDATE enrollments SET drill = ?, easier = ?, paused_from = ?, sessions = sessions + 1, last_feeling = ?, reason = ?, updated_at = ?
        WHERE user = ? AND program = ?`).run(next.drill, next.easier ? 1 : 0, pausedFrom, String(feeling), reason, now, user, program)
      // Full push-ups also count toward push-up records, once per set.
      if (drillById(current.drill)?.mode === 'pushup' && !step.easier) {
        clean.forEach((s, i) => { if (s.reps) this.records.add(user, { key: `program:${key}:${i}`, exercise: 'pushup', reps: s.reps, seconds: s.seconds ?? 0 }, 'practice') })
      }
      this.db.exec('COMMIT')
    } catch (error) {
      this.db.exec('ROLLBACK')
      throw error
    }
    return { enrollment: this.row(user, program)!, saved: true }
  }
}
