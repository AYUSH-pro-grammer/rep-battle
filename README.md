# Rep Battle

Counts push-ups and squats from a phone or laptop camera, with a live skeleton and
feedback on reps that didn't count. Two people can duel live from their own phones.

It tracks range of motion only. It does not judge whether form is correct or safe.

## Run

Use Node 24 or newer with built-in SQLite.

    npm install
    npm run dev        # http://localhost:5173
    npm test           # rep engine and duel tests
    npm run build      # type-check and production build
    npm run preview    # serves the build at http://localhost:4173

The first `dev` or `build` downloads the 5.8 MB pose model from Google and checks it.
After that the app serves every file itself.

## Ranked and private matches

Open Battle and choose **Find match** on either exercise. Both players enable their
camera and tap **Ready** within 20 seconds. Queue widening is a personal choice after
30 seconds. Both players must accept the rating gap. A dropped connection has five
seconds to rejoin, bounded by the match end. Ready timeouts, 0–0 scores and failed
reconnects do not award ratings. **Private match** uses a six-character invite code
and the same 30-second clock. Private rooms and practice are unranked.

Guest credentials are issued by the server and saved in the browser. Clearing site
data creates a fresh identity. Keep one Node process and a writable persistent
volume for SQLite. The default database is `.rep-battle.sqlite`, with an optional
`BATTLE_DB` path. Queues and live rooms are in memory. A server restart drops
unfinished matches. Completed scores, both ratings and match counts are durable.

## Camera placement

- Prop the camera up. Don't hold it.
- Push-ups: put it low, facing you or side-on. Shoulders, elbows and hands must be in frame;
  your legs can be out of view.
- Squats: turn side-on, 2 to 3 metres away, with your whole body in frame.
- Use good light, with only one person in frame.

## Open on a phone

Phone browsers only allow the camera over HTTPS, so a `http://192.168...` address won't
work. With ngrok set up, run `npm run build`, `npm run preview`, then `ngrok http 4173`
in another terminal and open the `https://` address it prints. Anyone with that address
can open the app while ngrok is running. Camera video still stays on each device.

## Solo camera check

1. Open **Practice** from the Push-up Battle card. Start the camera and wait for **Ready**. Do 3 full reps and 1 shallow one. Expect **3**.
2. Squats: switch mode and wait for **Ready**. Do 3 full reps, then step out of frame
   halfway through a fourth. Expect **3** and **Tracking paused**.
3. Tap **Stop camera**. The camera light should go off and a set review should appear.

## How it fits together

- `src/engine/` is plain TypeScript with no camera or UI. `RepEngine.update(frame)` returns
  the phase, count, tracking state and events (`rep-completed`, `rep-rejected`). Duels are
  scored from those events.
- `src/engine/config.ts` holds every threshold. Tune here.
- `server/hub.ts` runs the duels; `server/plugin.ts` connects it to Vite's server.
- `src/duel/` is the phone side: messages, reconnecting, scoring a round and the screens.
- `src/camera/` owns the camera, the pose model and the skeleton drawing.

## Privacy

Frames are processed on the device. Video is never recorded or uploaded, and the microphone
is never requested. Ranked matches exchange guest authentication, readiness, rep IDs, accepted scores and ratings. MediaPipe tries to send usage metrics (not images) to Google; the
`connect-src 'self'` rule in `index.html` blocks that. A blocked `odml.pa.googleapis.com`
message in the console is expected.

## Known limits

- Each phone counts its own reps. The server rejects impossible scores but can't stop a determined cheat.
- Thresholds are demo defaults. Baggy clothes and poor light will hurt accuracy.
- Face-on push-ups are judged partly by how far your shoulders drop, so depth is an estimate.
- Hip comments need a side-on view with your feet visible.
- Hip comments on push-ups are rough hints and never change the count.
- Keep the page visible. Browsers pause hidden tabs, which drops the rep in progress.

## Phase 2 screen and match sketch

First launch collects a guest display name and training level, then opens Battle.
Battle offers ranked push-ups and squats, solo practice, and an unranked invite.
Battle displays the selected exercise leaderboard and your rank below the heading.
The bottom bar links Battle, Games, and Profile. Saving a guest profile locks its
display name and training level.

Find match → same-exercise queue → camera and Ready → three-second countdown
→ thirty-second match → result. The queue offers range choices after thirty
seconds. Ready timeout cancels the match. A lost connection has a short grace
period inside the running clock. A failed reconnect or a 0–0 finish is no contest.

## Two-phone acceptance test

1. Open the same trusted HTTPS preview on both phones. Use separate browser storage
   on each phone. Create two guest profiles and check that both exercise cards start at 500.
2. Choose **Find match** on Push-up Battle on both phones. Enable both cameras and
   tap **Ready**. After the three-second countdown, complete different numbers of full
   reps. Check both phones show the same scores at the buzzer.
3. For two fresh profiles, a win gives 516 and a loss gives 484. Check both rows on
   the Push-ups leaderboard. Open Squats and verify that both profiles are still unranked.
4. Repeat with Squat Battle. A side-on camera view should include the whole body.
   Check the Squats leaderboard and revisit Push-ups to verify its earlier result.

The server validates match membership, timing, duplicate IDs and the minimum 350 ms
between accepted reps. A client supplies its own camera events, so validation is demo-grade.
# rep-battle
