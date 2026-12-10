import type { Landmark } from '../engine/types'
import { CameraError, toCameraError } from './errors'
import { loadLandmarker, switchToCpu, type LoadedLandmarker } from './landmarker'

export interface CameraFrame {
  t: number
  landmarks: Landmark[] | null
  width: number
  height: number
}

export interface SessionHandlers {
  onFrame(frame: CameraFrame): void
  onError(error: CameraError): void
}

export interface StartedCamera {
  mirrored: boolean
  canFlip: boolean
}

type CameraChoice = { facingMode: 'user' | 'environment' } | { deviceId: string }

const MIN_INTERVAL_MS = 33

/**
 * Owns the camera stream and the one inference loop. Each start gets a run
 * number; anything still pending from an older run stops when it sees that the
 * number has moved on, so two loops can never be active together.
 */
export class CameraSession {
  private run = 0
  private stream: MediaStream | null = null
  private raf = 0
  private choice: CameraChoice = { facingMode: 'user' }
  private video: HTMLVideoElement
  private handlers: SessionHandlers

  constructor(video: HTMLVideoElement, handlers: SessionHandlers) {
    this.video = video
    this.handlers = handlers
  }

  /** Resolves to null if the session was stopped or restarted meanwhile. */
  async start(): Promise<StartedCamera | null> {
    this.stop()
    const run = this.run
    try {
      if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
        throw new CameraError(
          'The camera needs a secure page. Open this app on localhost or over HTTPS.',
        )
      }
      // Ask for the camera first, while the button tap still counts as a gesture.
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          ...('deviceId' in this.choice
            ? { deviceId: { exact: this.choice.deviceId } }
            : { facingMode: { ideal: this.choice.facingMode } }),
          width: { ideal: 960 },
          height: { ideal: 720 },
          frameRate: { ideal: 30 },
        },
      })
      if (run !== this.run) {
        stopTracks(stream)
        return null
      }
      this.stream = stream
      const track = stream.getVideoTracks()[0]
      track.addEventListener('ended', () => {
        if (run === this.run) this.fail(new CameraError('The camera was disconnected. Try again.'))
      })
      this.video.srcObject = stream
      await this.video.play()
      const pose = await loadLandmarker()
      const cameras = (await navigator.mediaDevices.enumerateDevices()).filter(
        (d) => d.kind === 'videoinput',
      )
      if (run !== this.run) return null
      this.loop(run, pose)
      return {
        mirrored: track.getSettings().facingMode !== 'environment',
        canFlip: cameras.length > 1,
      }
    } catch (err) {
      if (run !== this.run) return null
      this.stop()
      throw toCameraError(err)
    }
  }

  /** Switches between front and back, or to the next webcam on a laptop. */
  async flip(): Promise<StartedCamera | null> {
    const run = this.run
    const current = this.stream?.getVideoTracks()[0]?.getSettings()
    if (current?.facingMode) {
      this.choice = { facingMode: current.facingMode === 'environment' ? 'user' : 'environment' }
    } else {
      const cameras = (await navigator.mediaDevices.enumerateDevices()).filter(
        (d) => d.kind === 'videoinput',
      )
      // Stop may have been tapped while the list was loading.
      if (run !== this.run) return null
      const index = cameras.findIndex((d) => d.deviceId === current?.deviceId)
      const next = cameras[(index + 1) % cameras.length]
      if (next?.deviceId) this.choice = { deviceId: next.deviceId }
    }
    return this.start()
  }

  /** Back to the default front camera, e.g. after a chosen webcam was unplugged. */
  forgetChoice(): void {
    this.choice = { facingMode: 'user' }
  }

  stop(): void {
    this.run += 1
    cancelAnimationFrame(this.raf)
    if (this.stream) stopTracks(this.stream)
    this.stream = null
    this.video.srcObject = null
  }

  private fail(error: CameraError): void {
    this.stop()
    this.handlers.onError(error)
  }

  private loop(run: number, pose: LoadedLandmarker): void {
    let lastVideoTime = -1
    let lastT = 0
    let cost = 0

    const tick = () => {
      if (run !== this.run) return
      this.raf = requestAnimationFrame(tick)
      const { video } = this
      const now = performance.now()
      // Leave the phone some time between inferences so the page stays responsive.
      const interval = Math.max(MIN_INTERVAL_MS, cost * 1.5)
      if (video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA || !video.videoWidth) return
      if (video.currentTime === lastVideoTime || now - lastT < interval - 4) return
      lastVideoTime = video.currentTime
      lastT = now

      let landmarks: Landmark[] | null
      try {
        landmarks = pose.landmarker.detectForVideo(video, now).landmarks[0] ?? null
      } catch (err) {
        cancelAnimationFrame(this.raf)
        void this.recover(run, pose, err)
        return
      }
      const took = performance.now() - now
      cost = cost ? cost * 0.9 + took * 0.1 : Math.min(took, 100)
      this.handlers.onFrame({
        t: now,
        landmarks,
        width: video.videoWidth,
        height: video.videoHeight,
      })
    }
    this.raf = requestAnimationFrame(tick)
  }

  private async recover(run: number, pose: LoadedLandmarker, cause: unknown): Promise<void> {
    console.error('Pose tracking failed on', pose.delegate, cause)
    try {
      if (pose.delegate === 'CPU') throw cause
      const cpu = await switchToCpu(pose)
      if (run === this.run) this.loop(run, cpu)
    } catch {
      if (run === this.run) {
        this.fail(new CameraError('Pose tracking stopped working. Try again, or reload the page.'))
      }
    }
  }
}

function stopTracks(stream: MediaStream): void {
  for (const track of stream.getTracks()) track.stop()
}
