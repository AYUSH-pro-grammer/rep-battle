let audio: AudioContext | null = null

/** Browsers only allow sound after a tap, so call this from a click handler. */
export function unlockSound(): void {
  try {
    audio ??= new AudioContext()
    void audio.resume()
  } catch {
    audio = null
  }
}

/** Short tone, for players who are looking at the floor. */
export function beep(frequency: number, ms: number): void {
  if (audio?.state !== 'running') return
  const tone = audio.createOscillator()
  const volume = audio.createGain()
  const end = audio.currentTime + ms / 1000
  tone.frequency.value = frequency
  volume.gain.setValueAtTime(0.4, audio.currentTime)
  volume.gain.setValueAtTime(0.4, end - 0.03)
  volume.gain.linearRampToValueAtTime(0, end)
  tone.connect(volume).connect(audio.destination)
  tone.start()
  tone.stop(end)
}
