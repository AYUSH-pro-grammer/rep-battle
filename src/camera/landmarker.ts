import { FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision'
import { CameraError } from './errors'

// Served by this app; scripts/setup-assets.mjs puts the files there.
const WASM_PATH = `${import.meta.env.BASE_URL}mediapipe/wasm`
const MODEL_PATH = `${import.meta.env.BASE_URL}mediapipe/pose_landmarker_lite.task`

export type Delegate = 'GPU' | 'CPU'

export interface LoadedLandmarker {
  landmarker: PoseLandmarker
  delegate: Delegate
}

async function create(delegate: Delegate): Promise<LoadedLandmarker> {
  const fileset = await FilesetResolver.forVisionTasks(WASM_PATH)
  const landmarker = await PoseLandmarker.createFromOptions(fileset, {
    baseOptions: { modelAssetPath: MODEL_PATH, delegate },
    runningMode: 'VIDEO',
    numPoses: 1,
  })
  return { landmarker, delegate }
}

let loading: Promise<LoadedLandmarker> | null = null

/** Loads the model once and shares it. A failed load can be retried. */
export function loadLandmarker(): Promise<LoadedLandmarker> {
  loading ??= create('GPU')
    .catch((err) => {
      console.warn('GPU pose tracking unavailable, trying CPU.', err)
      return create('CPU')
    })
    .catch((err) => {
      loading = null
      console.error(err)
      throw new CameraError(
        'The pose model could not load. Check your connection to this page, then try again.',
      )
    })
  return loading
}

/** Replaces a GPU landmarker that failed while running. */
export function switchToCpu(broken: LoadedLandmarker): Promise<LoadedLandmarker> {
  try {
    broken.landmarker.close()
  } catch {
    // Already unusable.
  }
  loading = create('CPU').catch((err) => {
    loading = null
    throw err
  })
  return loading
}
