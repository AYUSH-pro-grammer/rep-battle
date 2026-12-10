# Hackathon disclosure

## Third-party parts

| Part | Use | License |
| --- | --- | --- |
| `@mediapipe/tasks-vision` 1.3.0 | Pose detection in the browser | Apache-2.0 (license and notice served in `/mediapipe/`) |
| Pose Landmarker Lite model, float16 v1 | The pose model, unmodified, from Google | See Google's model card |
| Hand Landmarker model, float16 v1 | The hand model for Volleyball Receive, unmodified, from Google | See Google's model card |
| `qrcode-generator` 2.0.4 | Draws the join code | MIT |
| `ws` 8.23.2 | Live connection for duels | MIT |
| Google Identity Services | "Continue with Google" button, loaded from Google only when a client ID is set | Google APIs Terms of Service |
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

Volleyball Receive (`src/games/`, `games/` and `tests/volleyball.test.ts`) was written on
11 December 2026 with Claude Code (Claude Opus 5.5). Its rules are based on an arcade game seen in
[this video](https://www.youtube.com/shorts/4LDLyEFs5G0). The code, characters and art are original.

Candy Run (`src/games/candy-run/`, `games/candy-run/` and `tests/candyRun.test.ts`) was written on
11 December 2026 with Claude Code (Claude Opus 5.5). Its rules are based on the run-and-freeze and
pose-wall levels in [this video](https://www.youtube.com/shorts/JiPziMPJHJg). The code, the bear,
the sweets and all other art are original.

Rhythm Boxing (`src/games/boxing/`, `games/boxing/`, `src/games/shared/camera.ts`,
`src/games/shared/bodyCamera.ts` and `tests/boxing.test.ts`) was written on 11 December 2026 with
Claude Code (Claude Opus 5.5) as a separate project, then copied into this site the same night.
Apart from MediaPipe it uses no outside code, music or images: the beat is synthesized in the
browser, spoken cues use only voices built into the device, and the ring, pads and demo figure
are drawn in code.

The accounts, sign-in (Google, email and guest), first-time questions, Rep Bot, training
records, the new matchmaking and match screens, and the redesign of every page (`server/accounts.ts`,
`server/api.ts`, `server/google.ts`, `server/records.ts`, `server/db.ts`, `server/store.ts`, `src/app/`,
`src/auth/`, `src/pages/`, `src/match/`, `tests/accounts.test.ts` and changes to the battle server,
the game menus and their tests) were written on 11 December 2026 with Claude Code (Claude Opus 5.5).
