import { FilesetResolver, HandLandmarker, PoseLandmarker } from '@mediapipe/tasks-vision'
import type { HandSample, Point } from './handTracker'

/** An error whose message is ready to show to the player. */
export class CameraError extends Error {}

export interface HandFrame {
  /** Seconds, on the same clock as performance.now(). */
  t: number
  /** Mirrored, so left on screen is the player's left. */
  hands: HandSample[]
}

type Vision = Awaited<ReturnType<typeof FilesetResolver.forVisionTasks>>
type Delegate = 'GPU' | 'CPU'

interface Models {
  hand: HandLandmarker
  pose: PoseLandmarker
  delegate: Delegate
}

const BASE = `${import.meta.env.BASE_URL}mediapipe`
const MIN_VISIBILITY = 0.5
/** Stricter, because a wrong second hand would move the middle of both. */
const SECOND_HAND_VISIBILITY = 0.6

async function createModels(delegate: Delegate): Promise<Models> {
  const vision: Vision = await FilesetResolver.forVisionTasks(`${BASE}/wasm`)
  const hand = await HandLandmarker.createFromOptions(vision, {
    baseOptions: { modelAssetPath: `${BASE}/hand_landmarker.task`, delegate },
    runningMode: 'VIDEO',
    numHands: 2,
    minHandDetectionConfidence: 0.4,
    minHandPresenceConfidence: 0.4,
    minTrackingConfidence: 0.4,
  })
  const pose = await PoseLandmarker.createFromOptions(vision, {
    baseOptions: { modelAssetPath: `${BASE}/pose_landmarker_lite.task`, delegate },
    runningMode: 'VIDEO',
    numPoses: 1,
  })
  return { hand, pose, delegate }
}

let loading: Promise<Models> | null = null

/** Loads both models once and shares them. A failed load can be retried. */
function loadModels(): Promise<Models> {
  loading ??= createModels('GPU')
    .catch((err) => {
      console.warn('GPU hand tracking unavailable, trying CPU.', err)
      return createModels('CPU')
    })
    .catch((err) => {
      loading = null
      console.error(err)
      throw new CameraError('Hand tracking could not load. Reload the page and try again.')
    })
  return loading
}

const average = (points: Point[]): Point => ({
  x: points.reduce((sum, p) => sum + p.x, 0) / points.length,
  y: points.reduce((sum, p) => sum + p.y, 0) / points.length,
})

/**
 * Finds the player's hands in the camera picture. The hand model is precise but
 * struggles when you stand far away or clasp your hands, so whenever it misses a
 * hand the body model's wrist and knuckles are used for that hand instead.
 */
export class HandCamera {
  private run = 0
  private raf = 0
  private stream: MediaStream | null = null
  private video: HTMLVideoElement
  private onFrame: (frame: HandFrame) => void
  private onError: (error: CameraError) => void

  constructor(
    video: HTMLVideoElement,
    onFrame: (frame: HandFrame) => void,
    onError: (error: CameraError) => void,
  ) {
    this.video = video
    this.onFrame = onFrame
    this.onError = onError
  }

  /** Resolves to false if it was stopped while starting. */
  async start(): Promise<boolean> {
    this.stop()
    const run = this.run
    try {
      if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
        throw new CameraError('The camera needs a secure page. Open the game on localhost or over HTTPS.')
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: { ideal: 'user' },
          width: { ideal: 640 },
          height: { ideal: 480 },
          frameRate: { ideal: 60 },
        },
      })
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
      const models = await loadModels()
      if (run !== this.run) return false
      this.loop(run, models)
      return true
    } catch (err) {
      if (run !== this.run) return false
      this.stop()
      throw toCameraError(err)
    }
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

  private loop(run: number, models: Models): void {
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
      let hands: HandSample[]
      try {
        hands = this.detect(models, now)
      } catch (err) {
        cancelAnimationFrame(this.raf)
        void this.recover(run, models, err)
        return
      }
      cost += (Math.min(performance.now() - now, 100) - cost) * 0.1
      this.onFrame({ t: now / 1000, hands })
    }
    this.raf = requestAnimationFrame(tick)
  }

  private detect(models: Models, now: number): HandSample[] {
    const { video } = this
    const aspect = video.videoWidth / video.videoHeight
    const found = models.hand.detectForVideo(video, now).landmarks.map((landmarks) => {
      const points = landmarks.map((p) => ({ x: 1 - p.x, y: p.y }))
      const palm = average([points[0], points[5], points[17]])
      const around = points.map((p) => ({ x: (p.x - palm.x) * aspect, y: p.y - palm.y }))
      const size = Math.max(...around.map((p) => Math.hypot(p.x, p.y))) || 1
      return { ...palm, size, shape: around.map((p) => ({ x: p.x / size, y: p.y / size })) }
    })
    if (found.length === 2) return found

    const body = models.pose.detectForVideo(video, now).landmarks[0]
    if (!body) return found
    // A hand is about a third as long as the shoulders are wide.
    const size = Math.hypot((body[11].x - body[12].x) * aspect, body[11].y - body[12].y) / 3
    // Wrist, little finger and index finger of each arm.
    const arms = [[15, 17, 19], [16, 18, 20]].map((ids) => {
      const { x, y } = average(ids.map((i) => body[i]))
      const inPicture = x > 0 && x < 1 && y > 0 && y < 1
      return { hand: { x: 1 - x, y, size }, visibility: inPicture ? body[ids[0]].visibility : 0 }
    })
    const [hand] = found
    if (!hand) return arms.filter((arm) => arm.visibility > MIN_VISIBILITY).map((arm) => arm.hand)
    // The nearer arm belongs to the hand already found; the other one is missing.
    const gap = (p: Point) => Math.hypot((p.x - hand.x) * aspect, p.y - hand.y)
    const other = gap(arms[0].hand) > gap(arms[1].hand) ? arms[0] : arms[1]
    return other.visibility > SECOND_HAND_VISIBILITY ? [hand, other.hand] : found
  }

  private async recover(run: number, broken: Models, cause: unknown): Promise<void> {
    console.error('Hand tracking failed on', broken.delegate, cause)
    try {
      if (broken.delegate === 'CPU') throw cause
      loading = createModels('CPU')
      const models = await loading
      if (run === this.run) this.loop(run, models)
    } catch {
      loading = null
      if (run === this.run) this.fail('Hand tracking stopped working.')
    }
  }
}

function toCameraError(err: unknown): CameraError {
  if (err instanceof CameraError) return err
  switch (err instanceof Error ? err.name : '') {
    case 'NotAllowedError':
    case 'SecurityError':
      return new CameraError('Camera access is blocked. Allow it for this site in your browser settings, then try again.')
    case 'NotFoundError':
    case 'OverconstrainedError':
      return new CameraError('No suitable camera was found. Connect one, or play with the mouse.')
    case 'NotReadableError':
    case 'AbortError':
      return new CameraError('The camera is busy. Close other apps or tabs that use it, then try again.')
    default:
      return new CameraError('The camera could not start. Try again, or reload the page.')
  }
}
