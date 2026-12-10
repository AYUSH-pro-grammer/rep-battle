import { audioNow, hiss, outputDelay, pluck, tone } from './synth'
import { COUNT_IN } from './levels'
import type { RoundEvent } from './round'

// A minor, round and round: A, F, C, G.
const ROOTS = [110, 87.31, 130.81, 98]
const CHORDS = [
  [220, 261.63, 329.63],
  [174.61, 220, 261.63],
  [261.63, 329.63, 392],
  [196, 246.94, 293.66],
]
/** Sounds are scheduled this far ahead, so a slow frame never makes the beat stumble. */
const LOOKAHEAD = 0.15

const kick = (at: number) => tone(150, 42, 0.3, 0.85, 'sine', 0, at)
const snare = (at: number) => {
  hiss(1900, 0.16, 0.32, { at })
  tone(230, 170, 0.08, 0.22, 'triangle', 0, at)
}
const hat = (at: number, open: boolean, volume: number) =>
  hiss(8500, open ? 0.2 : 0.035, volume, { at, filter: 'highpass' })
const click = (at: number, high: boolean) => tone(high ? 1760 : 1320, high ? 1700 : 1280, 0.06, 0.28, 'square', 0, at)

/**
 * The backing beat. It runs on the sound clock, tied to the song time, so the
 * beat you hear and the pads you see stay together.
 */
export class Music {
  private anchorSound = 0
  private anchorSong = 0
  private next = 0
  private step = 0.25
  private end = 0
  private playing = false

  /** Starts, or carries on, from `song` seconds. */
  start(song: number, beat: number, end: number): void {
    const now = audioNow()
    this.playing = now !== null
    if (now === null) return
    this.step = beat / 2
    this.end = end
    this.anchorSound = now + 0.02
    this.anchorSong = song
    this.next = Math.ceil(song / this.step - 0.001)
  }

  stop(): void {
    this.playing = false
  }

  /** Call every frame with the song time. */
  update(song: number): void {
    const now = audioNow()
    if (!this.playing || now === null) return
    // If the two clocks have drifted apart, follow the song.
    const drift = this.anchorSound + (song - this.anchorSong) - now
    if (Math.abs(drift) > 0.04) {
      this.anchorSound = now
      this.anchorSong = song
    }
    const lead = outputDelay()
    while (this.next * this.step <= Math.min(song + LOOKAHEAD, this.end)) {
      const at = this.anchorSound + (this.next * this.step - this.anchorSong) - lead
      if (at >= now - 0.01) this.playStep(this.next, Math.max(now, at))
      this.next += 1
    }
  }

  private playStep(i: number, at: number): void {
    const last = Math.round(this.end / this.step)
    if (i >= last) {
      hiss(5200, 1.4, 0.22, { at, filter: 'highpass', attack: 0.004 })
      kick(at)
      return
    }
    if (i < COUNT_IN * 2) {
      // Count-in: a click on every beat, the first one higher.
      if (i % 2 === 0) click(at, i === 0)
      hat(at, false, 0.05)
      return
    }
    const s = (i - COUNT_IN * 2) % 8
    const bar = Math.floor((i - COUNT_IN * 2) / 8) % 4
    if (s === 0 || s === 3 || s === 4) kick(at)
    if (s === 2 || s === 6) snare(at)
    hat(at, s === 7, s % 2 ? 0.09 : 0.06)
    if (s === 0 || s === 3 || s === 4) pluck(ROOTS[bar], 0.24, 0.32, 'sawtooth', 900, at)
    if (s === 6) pluck(ROOTS[bar] * 2, 0.16, 0.22, 'sawtooth', 1200, at)
    if (s === 2 || s === 5) for (const f of CHORDS[bar]) pluck(f, 0.14, 0.05, 'square', 2400, at)
  }
}

export function playEvent(event: RoundEvent): void {
  switch (event.type) {
    case 'swing':
      hiss(1300, 0.1, 0.1, { attack: 0.02 })
      break
    case 'verdict':
      switch (event.cue.verdict) {
        case 'perfect':
          tone(170, 55, 0.14, 0.65)
          hiss(2600, 0.07, 0.45)
          tone(1320, 1320, 0.16, 0.1, 'triangle', 0.02)
          tone(1980, 1980, 0.2, 0.07, 'triangle', 0.06)
          break
        case 'good':
          tone(150, 55, 0.13, 0.55)
          hiss(2200, 0.06, 0.35)
          break
        case 'close':
          tone(120, 70, 0.1, 0.35)
          hiss(900, 0.05, 0.2)
          break
        case 'miss':
          tone(110, 70, 0.2, 0.22, 'triangle')
          break
      }
      break
    case 'try':
      if (event.ok) {
        tone(660, 660, 0.1, 0.18, 'triangle')
        tone(990, 990, 0.16, 0.18, 'triangle', 0.08)
      } else {
        tone(300, 300, 0.12, 0.16, 'triangle')
        tone(220, 220, 0.18, 0.16, 'triangle', 0.1)
      }
      break
    case 'learned':
      for (const [i, f] of [523, 659, 784, 1046].entries()) tone(f, f, 0.18, 0.16, 'triangle', i * 0.08)
      break
    case 'guard':
    case 'done':
      bell(0)
      bell(0.32)
      if (event.type === 'done') bell(0.64)
      break
    case 'lesson':
    case 'count':
    case 'hint':
      break
  }
}

/** The bell at the start and end of a round. */
function bell(delay: number): void {
  tone(1480, 1460, 0.9, 0.14, 'triangle', delay)
  tone(2220, 2200, 0.6, 0.06, 'sine', delay)
  tone(3700, 3650, 0.3, 0.03, 'sine', delay)
}

/** A click for the countdown after a pause. */
export function tick(high: boolean): void {
  tone(high ? 1760 : 1320, high ? 1700 : 1280, 0.06, 0.28, 'square')
}
