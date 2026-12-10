import type { HealthSummary } from '../account/health'
import type { Me, RecordSummary } from '../account/types'
import type { Exercise } from '../engine/types'
import type { MentorId } from '../mentors/sprites'
import type { DrillLog, Enrollment, ProgramId } from '../programs/curriculum'

export class ApiError extends Error {
  constructor(readonly status: number, message: string) { super(message) }
}

/** Calls the app's own server. A body makes it a POST. */
export async function api<T>(path: string, body?: unknown, init: RequestInit = {}): Promise<T> {
  let res: Response
  try {
    res = await fetch(path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: body === undefined ? undefined : { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: 'same-origin',
      ...init,
    })
  } catch {
    throw new ApiError(0, 'Can’t reach Rep Battle. Check your connection and try again.')
  }
  const data = await res.json().catch(() => null)
  if (!res.ok) throw new ApiError(res.status, data?.error ?? 'Something went wrong. Try again.')
  return data as T
}

export type UserReply = { user: Me | null }
export const tz = () => new Date().getTimezoneOffset()

export const getRecords = (exercise: Exercise) =>
  api<{ records: RecordSummary }>(`/api/records?exercise=${exercise}&tz=${tz()}`).then((r) => r.records)

/** Saves a finished set. keepalive lets it finish while the page closes. */
export const saveSet = (set: { key: string; exercise: Exercise; reps: number; seconds: number }) =>
  api<{ records: RecordSummary }>('/api/sets', { ...set, tz: tz() }, { keepalive: true }).then((r) => r.records)

export const getHealth = () => api<{ health: HealthSummary }>(`/api/health?tz=${tz()}`).then((r) => r.health)

export type ProgramReply = { enrollment: Enrollment | null; logs: DrillLog[]; saved?: boolean }
export const getPrograms = () => api<{ enrollments: Enrollment[] }>('/api/programs').then((r) => r.enrollments)
export const getProgram = (id: ProgramId) => api<ProgramReply>(`/api/programs/${id}`)
export const programAction = (id: ProgramId, action: 'enroll' | 'log' | 'schedule' | 'leave', body: unknown = {}) =>
  api<ProgramReply>(`/api/programs/${id}/${action}`, body, { keepalive: action === 'log' })
export const setMentor = (mentor: MentorId) => api<UserReply>('/api/mentor', { mentor })
