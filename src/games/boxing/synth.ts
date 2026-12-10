// Small synthesizer for game sounds and music. Nothing is downloaded.

let audio: AudioContext | null = null
let master: GainNode | null = null
let noiseBuffer: AudioBuffer | null = null
let muted = false

/** Browsers only allow sound after a tap, so call this from a click handler. */
export function unlockSound(): void {
  try {
    if (!audio) {
      audio = new AudioContext({ latencyHint: 'interactive' })
      master = audio.createGain()
      master.gain.value = muted ? 0 : 1
      master.connect(audio.destination)
    }
    void audio.resume()
  } catch {
    audio = null
    master = null
  }
}

export function setMuted(value: boolean): void {
  muted = value
  if (audio && master) master.gain.setTargetAtTime(value ? 0 : 1, audio.currentTime, 0.01)
}

export const isMuted = () => muted

/** The sound clock in seconds, or null while sound can't play. */
export function audioNow(): number | null {
  return audio?.state === 'running' ? audio.currentTime : null
}

/** How long after it is scheduled a sound reaches the speakers, in seconds. */
export function outputDelay(): number {
  if (!audio) return 0
  return Math.min(0.3, (audio.outputLatency || 0) + (audio.baseLatency || 0))
}

const startAt = (at: number | undefined, delay: number) => Math.max(audio!.currentTime, (at ?? audio!.currentTime) + delay)

/** A note that slides from one pitch to another. `at` is on the sound clock; default now. */
export function tone(
  from: number, to: number, length: number, volume: number,
  type: OscillatorType = 'sine', delay = 0, at?: number,
): void {
  if (!audio || !master || muted) return
  const start = startAt(at, delay)
  const osc = audio.createOscillator()
  const gain = audio.createGain()
  osc.type = type
  osc.frequency.setValueAtTime(from, start)
  osc.frequency.exponentialRampToValueAtTime(to, start + length)
  gain.gain.setValueAtTime(volume, start)
  gain.gain.exponentialRampToValueAtTime(0.001, start + length)
  osc.connect(gain).connect(master)
  osc.start(start)
  osc.stop(start + length + 0.02)
}

/** A note through a low-pass filter, for bass lines and chords. */
export function pluck(frequency: number, length: number, volume: number, type: OscillatorType, cutoff: number, at?: number): void {
  if (!audio || !master || muted) return
  const start = startAt(at, 0)
  const osc = audio.createOscillator()
  const filter = audio.createBiquadFilter()
  const gain = audio.createGain()
  osc.type = type
  osc.frequency.value = frequency
  filter.type = 'lowpass'
  filter.frequency.setValueAtTime(cutoff, start)
  filter.frequency.exponentialRampToValueAtTime(Math.max(80, cutoff * 0.25), start + length)
  gain.gain.setValueAtTime(0.001, start)
  gain.gain.exponentialRampToValueAtTime(volume, start + 0.008)
  gain.gain.exponentialRampToValueAtTime(0.001, start + length)
  osc.connect(filter).connect(gain).connect(master)
  osc.start(start)
  osc.stop(start + length + 0.02)
}

/** A burst of filtered noise. */
export function hiss(
  frequency: number, length: number, volume: number,
  options: { attack?: number; filter?: BiquadFilterType; at?: number; q?: number } = {},
): void {
  if (!audio || !master || muted) return
  if (!noiseBuffer) {
    noiseBuffer = audio.createBuffer(1, audio.sampleRate * 2, audio.sampleRate)
    const data = noiseBuffer.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
  }
  const start = startAt(options.at, 0)
  const attack = options.attack ?? 0.003
  const source = audio.createBufferSource()
  const filter = audio.createBiquadFilter()
  const gain = audio.createGain()
  source.buffer = noiseBuffer
  filter.type = options.filter ?? 'bandpass'
  filter.frequency.value = frequency
  filter.Q.value = options.q ?? 0.7
  gain.gain.setValueAtTime(0.001, start)
  gain.gain.exponentialRampToValueAtTime(volume, start + attack)
  gain.gain.exponentialRampToValueAtTime(0.001, start + length)
  source.connect(filter).connect(gain).connect(master)
  source.start(start, Math.random() * 1.5)
  source.stop(start + length + 0.02)
}

let voice: SpeechSynthesisVoice | null | undefined

/**
 * Speaks a short phrase with a voice built into the device. Voices that would
 * send the text to an online service are never used.
 */
export function say(text: string): void {
  if (muted || !('speechSynthesis' in window)) return
  if (voice === undefined || voice === null) {
    const voices = speechSynthesis.getVoices().filter((v) => v.localService && v.lang.startsWith('en'))
    voice = voices.find((v) => v.default) ?? voices[0] ?? null
    if (!voice) {
      voice = undefined
      return
    }
  }
  speechSynthesis.cancel()
  const line = new SpeechSynthesisUtterance(text)
  line.voice = voice
  line.lang = voice.lang
  line.rate = 1.05
  speechSynthesis.speak(line)
}

export function stopSpeaking(): void {
  if ('speechSynthesis' in window) speechSynthesis.cancel()
}
