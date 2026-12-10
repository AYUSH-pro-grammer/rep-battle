/** An error whose message is ready to show to the player. */
export class CameraError extends Error {}

/** Opens the front camera. Throws a CameraError the player can read. */
export async function openCamera(): Promise<MediaStream> {
  if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
    throw new CameraError('The camera needs a secure page. Open the game on localhost or over HTTPS.')
  }
  try {
    return await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        facingMode: { ideal: 'user' },
        width: { ideal: 640 },
        height: { ideal: 480 },
        frameRate: { ideal: 60 },
      },
    })
  } catch (err) {
    throw toCameraError(err)
  }
}

export function toCameraError(err: unknown): CameraError {
  if (err instanceof CameraError) return err
  switch (err instanceof Error ? err.name : '') {
    case 'NotAllowedError':
    case 'SecurityError':
      return new CameraError('Camera access is blocked. Allow it for this site in your browser settings, then try again.')
    case 'NotFoundError':
    case 'OverconstrainedError':
      return new CameraError('No suitable camera was found. Connect one, or play without the camera.')
    case 'NotReadableError':
    case 'AbortError':
      return new CameraError('The camera is busy. Close other apps or tabs that use it, then try again.')
    default:
      return new CameraError('The camera could not start. Try again, or reload the page.')
  }
}
