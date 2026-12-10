import { DEFAULT_WEIGHT_KG, formatKcal, gameKcal, type Game } from '../../account/health'

type Saved = { kcal: number; saved: boolean; weightKnown: boolean }

/** Saves a game played with the camera to the player's calories, if they're signed in. */
async function save(game: Game, seconds: number): Promise<Saved> {
  const guess = { kcal: gameKcal(game, seconds, DEFAULT_WEIGHT_KG), saved: false, weightKnown: false }
  try {
    const res = await fetch('/api/activity', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ key: crypto.randomUUID(), game, seconds }),
      credentials: 'same-origin',
      keepalive: true,
    })
    if (!res.ok) return guess
    const data = await res.json() as { kcal: number; weightKnown: boolean }
    return { kcal: data.kcal, saved: true, weightKnown: data.weightKnown }
  } catch {
    return guess
  }
}

/**
 * Shows the calorie estimate under a game's results, and saves it when the
 * game was played with the camera. Keyboard play never counts.
 */
export function reportCalories(game: Game, seconds: number, camera: boolean): void {
  const stats = document.getElementById('stats')
  if (!stats) return
  let note = document.getElementById('kcal-note')
  if (!note) {
    note = document.createElement('p')
    note.id = 'kcal-note'
    note.className = 'kcal-note'
    stats.after(note)
  }
  if (!camera) {
    note.textContent = 'Calories count only when you play with the camera.'
    return
  }
  if (seconds < 5) {
    note.textContent = ''
    return
  }
  const line = note
  line.textContent = 'Working out calories…'
  void save(game, seconds).then(({ kcal, saved, weightKnown }) => {
    const estimate = `About ${formatKcal(kcal)} kcal burned, an estimate${weightKnown ? '' : ' for 70 kg'}.`
    line.textContent = !saved ? `${estimate} Sign in to Rep Battle to keep it.`
      : weightKnown ? `${estimate} Added to your health zone.`
      : `${estimate} Added to your health zone; add your weight there for a closer number.`
  })
}
