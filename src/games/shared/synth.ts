let audio: AudioContext | null = null
let noise: AudioBuffer | null = null
let muted = false

/** Browsers only allow sound after a tap, so call this from a click handler. */
export function unlockSound(): void {
  try {
    audio ??= new AudioContext()
    void audio.resume()
  } catch {
    audio = null
  }
}

export function setMuted(value: boolean): void {
  muted = value
}

/** A note that slides from one pitch to another. */
export function tone(from: number, to: number, length: number, volume: number, type: OscillatorType = 'sine', delay = 0): void {
  if (!audio) return
  const start = audio.currentTime + delay
  const osc = audio.createOscillator()
  const gain = audio.createGain()
  osc.type = type
  osc.frequency.setValueAtTime(from, start)
  osc.frequency.exponentialRampToValueAtTime(to, start + length)
  gain.gain.setValueAtTime(volume, start)
  gain.gain.exponentialRampToValueAtTime(0.001, start + length)
  osc.connect(gain).connect(audio.destination)
  osc.start(start)
  osc.stop(start + length)
}

/** A burst of filtered noise. */
export function hiss(frequency: number, length: number, volume: number, attack = 0.003): void {
  if (!audio) return
  if (!noise) {
    noise = audio.createBuffer(1, audio.sampleRate * 2, audio.sampleRate)
    const data = noise.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
  }
  const start = audio.currentTime
  const source = audio.createBufferSource()
  const filter = audio.createBiquadFilter()
  const gain = audio.createGain()
  source.buffer = noise
  filter.type = 'bandpass'
  filter.frequency.value = frequency
  filter.Q.value = 0.7
  gain.gain.setValueAtTime(0.001, start)
  gain.gain.exponentialRampToValueAtTime(volume, start + attack)
  gain.gain.exponentialRampToValueAtTime(0.001, start + length)
  source.connect(filter).connect(gain).connect(audio.destination)
  source.start(start)
  source.stop(start + length)
}

/** Seconds on the sound clock, or null while no sound may be heard. */
export function soundTime(): number | null {
  return !muted && audio?.state === 'running' ? audio.currentTime : null
}
