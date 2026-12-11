# Hackathon disclosure

## Third-party parts

| Part | Use | License |
| --- | --- | --- |
| `@mediapipe/tasks-vision` 1.3.0 | Pose detection in the browser | Apache-2.0 (license and notice served in `/mediapipe/`) |
| Pose Landmarker Lite model, float16 v1 | The pose model, unmodified, from Google | See Google's model card |
| Hand Landmarker model, float16 v1 | The hand model for Volleyball Receive, unmodified, from Google | See Google's model card |
| `qrcode-generator` 2.0.4 | Draws the join code | MIT |
| `ws` 8.23.2 | Live connection for duels | MIT |
| `three` 0.187.0 | Ridge Run's 3D world | MIT |
| Google Identity Services | "Continue with Google" button, loaded from Google only when a client ID is set | Google APIs Terms of Service |
| React, Vite, Vitest, TypeScript | UI, build, tests | See each package |

Every build writes the license text of each bundled package to `dist/licenses.md`, which the site
serves at `/licenses.md`.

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

This version was written on 10 December 2026 with an AI coding assistant.

Volleyball Receive (`src/games/`, `games/` and `tests/volleyball.test.ts`) was written on
11 December 2026 with an AI coding assistant. Its rules are based on an arcade game seen in
[this video](https://www.youtube.com/shorts/4LDLyEFs5G0). The code, characters and art are original.

Candy Run (`src/games/candy-run/`, `games/candy-run/` and `tests/candyRun.test.ts`) was written on
11 December 2026 with an AI coding assistant. Its rules are based on the run-and-freeze and
pose-wall levels in [this video](https://www.youtube.com/shorts/JiPziMPJHJg). The code, the bear,
the sweets and all other art are original.

Rhythm Boxing (`src/games/boxing/`, `games/boxing/`, `src/games/shared/camera.ts`,
`src/games/shared/bodyCamera.ts` and `tests/boxing.test.ts`) was written on 11 December 2026 with
an AI coding assistant as a separate project, then copied into this site the same night.
Apart from MediaPipe it uses no outside code, music or images: the beat is synthesized in the
browser, spoken cues use only voices built into the device, and the ring, pads and demo figure
are drawn in code.

Ridge Run (`src/games/ridge-run/`, `games/ridge-run/`, `tests/ridgeRun.test.ts` and
`tests/ridgeRunMoves.test.ts`) was written on 11 December 2026 with an AI coding assistant as a
separate project, then copied into this site the same night, where it uses the site's shared camera,
sound and calorie code. Apart from MediaPipe and three.js it uses no outside code, models, music or
images: the world, obstacles and sounds are made in code.

The accounts, sign-in (Google, email and guest), first-time questions, Rep Bot, training
records, the new matchmaking and match screens, and the redesign of every page (`server/accounts.ts`,
`server/api.ts`, `server/google.ts`, `server/records.ts`, `server/db.ts`, `server/store.ts`, `src/app/`,
`src/auth/`, `src/pages/`, `src/match/`, `tests/accounts.test.ts` and changes to the battle server,
the game menus and their tests) were written on 11 December 2026 with an AI coding assistant.

Calorie estimates, daily goals and the Health tab (`src/account/health.ts`, `src/pages/Health.tsx`,
`src/health/`, `src/games/shared/calories.ts`, `tests/health.test.ts` and changes to the server, the
first-time questions, Train, the match result and the cardio games) were written on 11 December 2026
with an AI coding assistant. MET values are from the Compendium of Physical Activities, BMI
ranges from the WHO, and resting burn uses the published Mifflin–St Jeor equation. No code was copied.

Skill programs, the pixel mentors Pip and Dex, the mentor and program screens, the demo leaderboard
players and the redrawn phone-placement pictures (`src/programs/`, `src/mentors/`, `src/pages/Programs.tsx`,
`src/pages/MentorPage.tsx`, `server/programs.ts`, `server/demo.ts`, `scripts/export-mentors.ts`,
`tests/programs.test.ts` and `public/mentors/`) were written on 11 December 2026 with an AI coding assistant. The mentor sprites were drawn in code from written descriptions; no photo was used
or bundled. The lesson content is an unreviewed template.

Friends, friend match invites, group challenges with posts and miss-day memes, the admin email
list and the redrawn lesson pictures (`src/social/`, `server/social.ts`, `server/admin.ts`,
`src/pages/Admin.tsx`, `scripts/admin-hash.ts`, `tests/social.test.ts`, `tests/admin.test.ts`
and changes to the battle server, Train, Home and `src/programs/PoseArt.tsx`) were written on
11 December 2026 with an AI coding assistant. The meme cards and lesson figures are drawn in code;
no outside images are used. Reference pictures the team supplied were stock images, so they were
used only as a style guide and are not included.
