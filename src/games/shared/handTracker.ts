export interface Point {
  x: number
  y: number
}

/** One detected hand. `shape` is the 21 hand points around the palm, when known. */
export interface HandSample extends Point {
  shape?: Point[]
  /** Palm to fingertip, as a share of the picture's height. */
  size?: number
}

export interface TrackedHand extends HandSample {
  id: number
  /** Seconds since the camera last saw this hand. */
  lostFor: number
}

/** Smooths slow jitter but follows fast moves closely (the "one euro" filter). */
class Smoother {
  value: number
  speed = 0

  constructor(value: number) {
    this.value = value
  }

  push(next: number, dt: number): void {
    const blend = (cutoff: number) => 1 / (1 + 1 / (2 * Math.PI * cutoff * dt))
    this.speed += ((next - this.value) / dt - this.speed) * blend(6)
    this.value += (next - this.value) * blend(MIN_CUTOFF + SPEED_GAIN * Math.abs(this.speed))
  }
}

const MIN_CUTOFF = 2
const SPEED_GAIN = 10
/** How far ahead a hand may be guessed between camera frames, in seconds. */
const MAX_LEAD = 0.07
/** A hand further than this from its last spot is treated as a different hand. */
const MAX_JUMP = 0.3
const DROP_AFTER = 0.3

interface Track {
  id: number
  x: Smoother
  y: Smoother
  shape?: Point[]
  size?: number
  seenAt: number
}

/**
 * Follows up to two hands. The last hand is never forgotten: if the camera loses
 * it, it stays where it was and `lostFor` grows, so a game can always show it.
 * Positions are 0..1 across the mirrored camera picture; times are in seconds.
 */
export class HandTracker {
  private tracks: Track[] = []
  private nextId = 1

  update(samples: HandSample[], t: number): void {
    const free = samples.slice(0, 2)
    const unmatched = new Set(this.tracks)
    // Closest pairs first, so two hands keep their identity.
    const pairs = this.tracks
      .flatMap((track) =>
        free.map((sample) => ({
          track,
          sample,
          gap: Math.hypot(sample.x - track.x.value, sample.y - track.y.value),
        })),
      )
      .sort((a, b) => a.gap - b.gap)
    for (const { track, sample, gap } of pairs) {
      if (gap > MAX_JUMP || !unmatched.has(track) || !free.includes(sample)) continue
      unmatched.delete(track)
      free.splice(free.indexOf(sample), 1)
      const dt = t - track.seenAt
      if (dt > DROP_AFTER) {
        track.x = new Smoother(sample.x)
        track.y = new Smoother(sample.y)
      } else if (dt > 0) {
        track.x.push(sample.x, dt)
        track.y.push(sample.y, dt)
      }
      track.shape = sample.shape
      track.size = sample.size
      track.seenAt = t
    }
    for (const sample of free) {
      this.tracks.push({
        id: this.nextId++,
        x: new Smoother(sample.x),
        y: new Smoother(sample.y),
        shape: sample.shape,
        size: sample.size,
        seenAt: t,
      })
    }
    this.tracks.sort((a, b) => b.seenAt - a.seenAt)
    this.tracks = this.tracks.filter((track, i) => i === 0 || (i < 2 && t - track.seenAt < DROP_AFTER))
  }

  hands(now: number): TrackedHand[] {
    return this.tracks.map((track) => {
      const age = Math.max(0, now - track.seenAt)
      const lead = Math.min(age, MAX_LEAD)
      return {
        id: track.id,
        x: track.x.value + track.x.speed * lead,
        y: track.y.value + track.y.speed * lead,
        shape: track.shape,
        size: track.size,
        lostFor: age,
      }
    })
  }

  reset(): void {
    this.tracks = []
  }
}
