import type { Store } from './store.ts'

/**
 * Two demo players so the leaderboard isn't empty on a fresh server (Render's
 * free plan starts with an empty database after every deploy and restart).
 * Safe to run on every start: fixed IDs and keys mean nothing is added twice.
 * Set DEMO_PLAYERS=0 to leave them out.
 */
export const DEMO = {
  ayush: { id: '00000000-0000-4000-8000-00000000a001', name: 'Ayush Kumar', color: 2, level: 'Mover' },
  divyanshu: { id: '00000000-0000-4000-8000-00000000a002', name: 'Divyanshu', color: 4, level: 'Mover' },
} as const

export function seedDemoPlayers(store: Store, now = Date.now()) {
  const { db, ratings, records } = store
  const user = db.prepare(`INSERT OR IGNORE INTO users (id, kind, name, level, color, onboarded, created_at)
    VALUES (?, 'guest', ?, ?, ?, 1, ?)`)
  for (const p of Object.values(DEMO)) user.run(p.id, p.name, p.level, p.color, now)

  // A ranked push-up match: Divyanshu 17, Ayush Kumar 10.
  const players: [string, string] = [DEMO.divyanshu.id, DEMO.ayush.id]
  const before: [number, number] = [ratings.rating(players[0], 'pushup').elo, ratings.rating(players[1], 'pushup').elo]
  ratings.finish('demo-pushup-match', 'pushup', players, before, [17, 10], true, 'time')
  records.add(DEMO.divyanshu.id, { key: 'demo-pushup-match', exercise: 'pushup', reps: 17, seconds: 60 }, 'match')
  records.add(DEMO.ayush.id, { key: 'demo-pushup-match', exercise: 'pushup', reps: 10, seconds: 60 }, 'match')

  // Squats: 20 for Ayush Kumar, none for Divyanshu.
  db.prepare(`INSERT OR IGNORE INTO ratings (player, exercise, elo, matches) VALUES (?, 'squat', ?, 1)`)
    .run(DEMO.ayush.id, ratings.rating(DEMO.ayush.id, 'squat').elo + 16)
  records.add(DEMO.ayush.id, { key: 'demo-squat-set', exercise: 'squat', reps: 20, seconds: 60 }, 'match')
}
