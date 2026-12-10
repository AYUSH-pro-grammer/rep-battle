# Hackathon disclosure

## Third-party parts

| Part | Use | License |
| --- | --- | --- |
| `@mediapipe/tasks-vision` 1.3.0 | Pose detection in the browser | Apache-2.0 (license and notice served in `/mediapipe/`) |
| Pose Landmarker Lite model, float16 v1 | The pose model, unmodified, from Google | See Google's model card |
| `qrcode-generator` 2.0.4 | Draws the join code | MIT |
| `ws` 8.23.2 | Live connection for duels | MIT |
| React, Vite, Vitest, TypeScript | UI, build, tests | See each package |

## References

- [MediaPipe samples](https://github.com/google-ai-edge/mediapipe-samples) (Apache-2.0)
- [montasim/repstate](https://github.com/montasim/repstate) (MIT), also a browser rep counter
  using MediaPipe and a TypeScript state machine

No code was copied from either. Their licenses and descriptions were checked; repstate's
source was not read. The rep engine, duel server, camera handling, drawing, interface and tests were
written for this project.

## How this project differs

It explains why a rep didn't count, reviews each set, and runs live 1v1 duels that start by
themselves once both players hold the start position.

## AI tools

This version was written on 10 December 2026 with Claude Code (Claude Opus 5.5).
