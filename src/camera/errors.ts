/** An error whose message is ready to show to the user. */
export class CameraError extends Error {}

export function toCameraError(err: unknown): CameraError {
  if (err instanceof CameraError) return err
  switch (err instanceof Error ? err.name : '') {
    case 'NotAllowedError':
    case 'SecurityError':
      return new CameraError(
        'Camera access is blocked. Allow the camera for this site in your browser settings, then try again.',
      )
    case 'NotFoundError':
    case 'OverconstrainedError':
      return new CameraError('No camera was found. Connect one, then try again.')
    case 'NotReadableError':
    case 'AbortError':
      return new CameraError(
        'The camera is busy. Close other apps or tabs that use it, then try again.',
      )
    default:
      return new CameraError('The camera could not start. Try again, or reload the page.')
  }
}
