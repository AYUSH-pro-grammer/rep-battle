import { FilesetResolver, PoseLandmarker, type NormalizedLandmark } from '@mediapipe/tasks-vision'
import { CameraError, openCamera, toCameraError } from './camera'

export interface BodyFrame {
  /** Seconds, on the same clock as performance.now(). */
  t: number
  /** Width over height of the camera picture. */
  aspect: number
  /** The 33 body points as the model gives them (not mirrored), or null if nobody is seen. */
  landmarks: NormalizedLandmark[] | null
}

type Delegate = 'GPU' | 'CPU'

interface Model {
  pose: PoseLandmarker
  delegate: Delegate
}

const BASE = `${import.meta.env.BASE_URL}mediapipe`

async function createModel(delegate: Delegate): Promise<Model> {
  const vision = await FilesetResolver.forVisionTasks(`${BASE}/wasm`)
  const pose = await PoseLandmarker.createFromOptions(vision, {
    baseOptions: { modelAssetPath: `${BASE}/pose_landmarker_lite.task`, delegate },
    runningMode: 'VIDEO',
    numPoses: 1,
    minPoseDetectionConfidence: 0.5,
    minPosePresenceConfidence: 0.5,
    minTrackingConfidence: 0.5,
  })
  return { pose, delegate }
}

let loading: Promise<Model> | null = null

/** Loads the body model once and shares it. A failed load can be retried. */
function loadModel(): Promise<Model> {
  loading ??= createModel('GPU')
    .catch((err) => {
      console.warn('GPU body tracking unavailable, trying CPU.', err)
      return createModel('CPU')
    })
    .catch((err) => {
      loading = null
      console.error(err)
      throw new CameraError('Body tracking could not load. Reload the page and try again.')
    })
  return loading
}

/**
 * Follows the player's whole body with the camera, for games played with the
 * arms and the body rather than only the hands. Only the body model runs, so it
 * is quick enough for fast moves like punches.
 */
export class BodyCamera {
  private run = 0
  private raf = 0
  private stream: MediaStream | null = null
  private video: HTMLVideoElement
  private onFrame: (frame: BodyFrame) => void
  private onError: (error: CameraError) => void

  constructor(video: HTMLVideoElement, onFrame: (frame: BodyFrame) => void, onError: (error: CameraError) => void) {
    this.video = video
    this.onFrame = onFrame
    this.onError = onError
  }

  /** Resolves to false if it was stopped while starting. */
  async start(): Promise<boolean> {
    this.stop()
    const run = this.run
    try {
      const stream = await openCamera()
      if (run !== this.run) {
        for (const track of stream.getTracks()) track.stop()
        return false
      }
      this.stream = stream
      stream.getVideoTracks()[0].addEventListener('ended', () => {
        if (run === this.run) this.fail('The camera was disconnected.')
      })
      this.video.srcObject = stream
      await this.video.play()
      const model = await loadModel()
      if (run !== this.run) return false
      this.loop(run, model)
      return true
    } catch (err) {
      if (run !== this.run) return false
      this.stop()
      throw toCameraError(err)
    }
  }

  get running(): boolean {
    return this.stream !== null
  }

  stop(): void {
    this.run += 1
    cancelAnimationFrame(this.raf)
    for (const track of this.stream?.getTracks() ?? []) track.stop()
    this.stream = null
    this.video.srcObject = null
  }

  private fail(message: string): void {
    this.stop()
    this.onError(new CameraError(message))
  }

  private loop(run: number, model: Model): void {
    let lastVideoTime = -1
    let lastRun = 0
    let cost = 0
    const tick = () => {
      if (run !== this.run) return
      this.raf = requestAnimationFrame(tick)
      const { video } = this
      if (video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA || !video.videoWidth) return
      const now = performance.now()
      // On slow phones, leave time between detections so the game keeps drawing.
      if (video.currentTime === lastVideoTime || now - lastRun < cost * 1.4) return
      lastVideoTime = video.currentTime
      lastRun = now
      let landmarks: NormalizedLandmark[] | null
      try {
        landmarks = model.pose.detectForVideo(video, now).landmarks[0] ?? null
      } catch (err) {
        cancelAnimationFrame(this.raf)
        void this.recover(run, model, err)
        return
      }
      cost += (Math.min(performance.now() - now, 100) - cost) * 0.1
      this.onFrame({ t: now / 1000, aspect: video.videoWidth / video.videoHeight, landmarks })
    }
    this.raf = requestAnimationFrame(tick)
  }

  private async recover(run: number, broken: Model, cause: unknown): Promise<void> {
    console.error('Body tracking failed on', broken.delegate, cause)
    try {
      if (broken.delegate === 'CPU') throw cause
      loading = createModel('CPU')
      const model = await loading
      if (run === this.run) this.loop(run, model)
    } catch {
      loading = null
      if (run === this.run) this.fail('Body tracking stopped working.')
    }
  }
}
