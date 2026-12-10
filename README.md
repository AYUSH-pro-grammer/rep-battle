# Rep Counter

Counts push-ups and squats from a phone or laptop camera, with a live skeleton and
feedback on reps that didn't count. Two people can duel live from their own phones.

It tracks range of motion only. It does not judge whether form is correct or safe.

## Run

    npm install
    npm run dev        # http://localhost:5173
    npm test           # rep engine and duel tests
    npm run build      # type-check and production build
    npm run preview    # serves the build at http://localhost:4173

The first `dev` or `build` downloads the 5.8 MB pose model from Google and checks it.
After that the app serves every file itself.

## Duels

1. Tap **Challenge a friend**, then **Create duel**. Your friend scans the QR code or types the code.
2. Both start their cameras and hold the start position. The countdown starts by itself.
3. Most full reps in 60 seconds wins. Both set reviews show at the end, with a rematch button.

`vite` and `vite preview` run the duel server on the same port as the app, so one ngrok
address covers everything. If you open the app on localhost while ngrok is running, the QR
code uses the ngrok address. For shorter rounds: `DUEL_SECONDS=30 npm run preview`.

A dropped phone has 20 seconds to come back and keeps its score. Duels live in memory, so
restarting the server ends them.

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

## 60-second test

1. Push-ups: start the camera and wait for **Ready**. Do 3 full reps and 1 shallow one. Expect **3**.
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
is never requested. A duel sends only names, scores, readiness and the set review. MediaPipe tries to send usage metrics (not images) to Google; the
`connect-src 'self'` rule in `index.html` blocks that. A blocked `odml.pa.googleapis.com`
message in the console is expected.

## Known limits

- Each phone counts its own reps. The server rejects impossible scores but can't stop a determined cheat.
- Thresholds are demo defaults. Baggy clothes and poor light will hurt accuracy.
- Face-on push-ups are judged partly by how far your shoulders drop, so depth is an estimate.
- Hip comments need a side-on view with your feet visible.
- Hip comments on push-ups are rough hints and never change the count.
- Keep the page visible. Browsers pause hidden tabs, which drops the rep in progress.
