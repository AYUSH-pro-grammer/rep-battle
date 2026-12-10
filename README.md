# Rep Battle

Push-up and squat battles counted by your phone or laptop camera. Sign in with Google, email or
as a guest, race someone near your rating or Rep Bot, track your training records, and play two
camera games.

It tracks range of motion only. It does not judge whether form is correct or safe.

## Run

Use Node 24 or newer with built-in SQLite.

    npm install
    npm run dev        # http://localhost:5173
    npm test           # rep engine, accounts, matches and games
    npm run build      # type-check and production build
    npm run preview    # serves the build at http://localhost:4173

The first `dev` or `build` downloads the pose and hand models (13.6 MB) from Google and checks them.
After that the app serves every file itself.

## How it flows

Welcome → sign in (Google, email or guest) → five short questions → Battle home.

- **Battle**: find a ranked match, warm up against Rep Bot, invite a friend, see the leaderboard.
- **Train**: count a set on your own, with your records for push-ups and squats.
- **Games**: Candy Run, Volleyball Receive and Rhythm Boxing.
- **Profile**: picture, stats, your answers, password, sign out and delete account.

Phones get a tab bar at the bottom; wider screens get a bar at the top.

## Accounts

- **Google**: one tap. Your Google photo becomes your picture. If an email account already
  uses the same address, Google signs into it and its password is removed, since the email
  was never verified.
- **Email and password**: at least 8 characters. Passwords are hashed with scrypt.
- **Guest**: no details needed. Guests live on one browser. **Save my progress** on the
  Profile page turns a guest into a Google or email account and keeps ratings and records.

Without a photo, each person gets their initials on a colour they pick. Sessions last 180
days in an HttpOnly cookie. Sign-in attempts are rate-limited. There is no password reset,
because the app has no email service.

### Turn on Google sign-in

1. In Google Cloud Console, open **APIs & Services → Credentials** and create an
   **OAuth client ID** of type **Web application**. Set up the consent screen if asked.
2. Under **Authorized JavaScript origins**, add `http://localhost`, `http://localhost:5173`,
   `http://localhost:4173` and your ngrok `https://` address. No redirect URI is needed.
3. Create a file named `.env` in this folder (it is git-ignored) with:

       GOOGLE_CLIENT_ID=1234-abc.apps.googleusercontent.com

4. Restart `npm run dev` or `npm run preview`. Until then the Google button shows as
   "not set up on this server yet".

## First-time questions

Name and picture colour, how often you work out, how many push-ups you can do in one go,
and what brings you here. The first two answers suggest a level, which you can change.
Each level sets your starting rating until your first ranked match:

| Level | Starting Elo | Rep Bot pace in 30 s |
| --- | --- | --- |
| Starter | 400 | about 10 |
| Mover | 500 | about 15 |
| Athlete | 600 | about 20 |
| Titan | 700 | about 25 |

## Ranked matches, Rep Bot and friends

**Find a match** searches the same exercise for someone within ±100 Elo (Close), ±500
(Wider, the default) or any rating (Anyone). You can widen the range while searching. After
eight seconds, Rep Bot is offered so nobody waits for long.

When a match is found, both players see a VS screen with each other's picture, name and
rating, turn on their cameras and tap **I'm ready** within 20 seconds. Then a three-second
countdown, thirty seconds of reps and the result: winner's crown, the Elo change and
confetti for a win. Both scores update live with a tug-of-war bar.

A dropped connection has five seconds to rejoin. Ready timeouts, 0–0 scores and failed
reconnects do not change ratings. **Rep Bot** races and **friend invites** (six-character
code, QR code or a `/?battle=CODE` link) are unranked. Queues and live matches are in memory,
so a server restart drops unfinished matches.

## Training records

The Train page saves each set when you tap **Finish set** or **Save and restart**, switch
exercise or leave the page. It shows reps today, your best set, your all-time total, the last
seven days and your streak. A banner appears during a set as soon as you beat your best.
Match scores count toward your records too.

## Database

One SQLite file, `.rep-battle.sqlite` by default, or the path in `BATTLE_DB`. Keep one Node
process and a writable, persistent disk. The first start of this version upgrades an older
file in place. Guest names from the old version are kept, but old browsers can't sign back
into them, so those players start with a new account.

## Camera placement

- Prop the camera up. Don't hold it.
- Push-ups: put it low, facing you or side-on. Shoulders, elbows and hands must be in frame;
  your legs can be out of view.
- Squats: turn side-on, 2 to 3 metres away, with your whole body in frame.
- Use good light, with only one person in frame.

## Open on a phone

Phone browsers only allow the camera over HTTPS, so a `http://192.168...` address won't
work. With ngrok set up, run `npm run build`, `npm run preview`, then `ngrok http 4173`
in another terminal and open the `https://` address it prints. Invite links and QR codes use
that address automatically. Add it to the Google origins too if you use Google sign-in.
Anyone with that address can open the app while ngrok is running. Camera video still stays
on each device.

## Solo camera check

1. Open **Train**, start the camera and wait for **Ready**. Do 3 full reps and 1 shallow one.
   Expect **3**.
2. Switch to **Squats** and wait for **Ready**. Do 3 full reps, then step out of frame
   halfway through a fourth. Expect **3** and **Tracking paused**.
3. Tap **Finish set**. The camera light should go off, a set review should appear, and the
   records card should add the set.

## Two-phone check

1. Open the same HTTPS address on both phones. Sign in with a different account on each
   and pick the same level (Mover starts both at 500).
2. Tap **Find a match** on both. Turn on both cameras and tap **I'm ready**. After the
   countdown, do different numbers of full reps. Both phones should show the same scores
   at the buzzer.
3. A win between two fresh Mover accounts gives 516 and a loss 484. Check both rows on the
   push-ups leaderboard, and that squats are still unranked.
4. Repeat with squats, side-on with the whole body in view.

The server checks match membership, timing, duplicate rep IDs and at least 350 ms between
accepted reps. Each phone supplies its own camera events, so this is demo-grade validation.

## Put it online (Render)

Vercel and other static hosts can't run this app: the accounts, the database and live matches
need a Node server that keeps running. Render's free web service can, with `render.yaml`:

1. Push this repository to GitHub.
2. In the Render dashboard choose **New > Blueprint**, pick the repository and apply. Leave
   `GOOGLE_CLIENT_ID` empty unless you have one.
3. The first build takes a few minutes (it downloads the models). Then open the
   `https://...onrender.com` address it shows. Phones can use the camera there, since it's HTTPS.
4. For Google sign-in, add that address to the OAuth client's authorised JavaScript origins and
   set `GOOGLE_CLIENT_ID` under the service's Environment.

Render runs `npm ci && npm run build`, then `npm start`, which serves the build on Render's `PORT`.
`TRUST_PROXY=1` makes sign-in limits count each visitor rather than Render's proxy.

On the free plan:

- The service sleeps after 15 minutes with no visitors; the next visit waits about a minute.
- The database file is wiped on every deploy and every restart, including waking from sleep,
  so accounts and records don't last. To keep them, use a paid instance with a persistent disk
  and set `BATTLE_DB` to a file on that disk, for example `/var/data/rep-battle.sqlite`.

## How it fits together

- `src/engine/` is plain TypeScript with no camera or UI. `RepEngine.update(frame)` returns
  the phase, count, tracking state and events (`rep-completed`, `rep-rejected`).
  `src/engine/config.ts` holds every threshold.
- `src/camera/` owns the camera, the pose model and the skeleton drawing.
- `server/plugin.ts` adds the server to Vite's dev and preview servers: the account API under
  `/api/` (`server/api.ts`) and the live match connection (`server/battle.ts`).
- `server/accounts.ts` handles sign-up, sign-in, sessions and profiles; `server/google.ts`
  checks Google sign-in tokens; `server/records.ts` keeps training sets; `server/ratings.ts`
  keeps Elo; `server/db.ts` creates and upgrades the database.
- `src/app/` is the app shell, routing, design system (`app.css`) and avatars. `src/auth/`
  has sign-in and the first-time questions, `src/pages/` the four tabs and `src/match/` the
  matchmaking and match screens.
- `src/games/volleyball/` is Volleyball Receive, served at `/games/volleyball/` as its own
  page. Speeds, ring size and hints are in `modes.ts`; ball paths are in `balls.ts`.
  `src/games/shared/` holds the camera, hand and body tracking, sound and page styles shared by
  the games.
- `src/games/candy-run/` is Candy Run, served at `/games/candy-run/`: run on the spot on green,
  freeze when the bear turns, copy the shape in each wall. Easy, Normal and Hard are in
  `modes.ts`, the rules in `run.ts`, the shapes in `poses.ts`, and step, stillness and shape
  checks in `body.ts`. **Play with keys** works without a camera.
- `src/games/boxing/` is Rhythm Boxing, served at `/games/boxing/`: pads come down two lanes to
  a synthesized beat, and you punch each one as it reaches its ring. Five levels (jab and cross,
  uppercuts, hooks, duck, title fight); each new move gets a short lesson first. Bars and tempo
  are in `levels.ts`, timing and points in `round.ts`, and punch detection from the body model
  in `punches.ts`. It keeps its own `synth.ts`, because its sound needs more than the shared one.
  **Play with keyboard**: F jab, J cross, R and U uppercuts, D and K hooks, Space ducks. Add
  `?debug` to the address to see what the punch detector measured.
- `?duel` still opens the first live duel prototype (`src/App.tsx`, `server/hub.ts`).

## Privacy

Frames are processed on the device. Video is never recorded or uploaded, and the microphone
is never requested. The server stores your email, display name, picture colour or Google
photo, your answers, ratings, match results and training sets (rep counts and times).
Deleting your account removes all of it.

The page may only connect to its own server and to Google's sign-in service
(`https://accounts.google.com/gsi/`), which is loaded only when Google sign-in is set up.
Google photos are fetched by the server, so the page never loads images from Google.
MediaPipe tries to send usage metrics (not images) to Google; the `connect-src` rule in
`index.html` blocks that. A blocked `odml.pa.googleapis.com` message in the console is
expected.

## Known limits

- Each phone counts its own reps. The server rejects impossible scores but can't stop a
  determined cheat.
- Thresholds are demo defaults. Baggy clothes and poor light will hurt accuracy.
- Face-on push-ups are judged partly by how far your shoulders drop, so depth is an estimate.
- Hip comments need a side-on view with your feet visible, are rough hints and never change
  the count.
- Keep the page visible. Browsers pause hidden tabs, which drops the rep in progress.
- Rhythm Boxing's punch detection hasn't been tried with a camera inside this site yet, only
  with the keyboard. Its own project's tests (copied here) cover the detector.
- No password reset or email verification, since there is no email service.
