# Rep Battle

Push-up and squat battles, counted by your camera.

## 🔗 Live: [rep-battle.onrender.com](https://rep-battle.onrender.com)

| Open | What's there |
| --- | --- |
| [rep-battle.onrender.com](https://rep-battle.onrender.com) | Battle: ranked 1v1 matches, Rep Bot and the leaderboard |
| [/train](https://rep-battle.onrender.com/train) | Count push-ups or [squats](https://rep-battle.onrender.com/train/squats) on your own, with records and daily goals |
| [/friends](https://rep-battle.onrender.com/friends) | Friend codes, friend matches and group challenges with posts |
| [/programs](https://rep-battle.onrender.com/programs) | Guided handstand and push-up lessons with the pixel mentors Pip and Dex |
| [/games](https://rep-battle.onrender.com/games) | Candy Run, Volleyball Receive, Rhythm Boxing and Ridge Run |
| [/health](https://rep-battle.onrender.com/health) | Calories today and this week, goals and BMI |

Tap **Play as guest** to try everything without an account. The site runs on Render's free plan,
so the first visit after a quiet spell can take about a minute while the server wakes up.

Challenge a friend or someone near your rating to 30 seconds of reps. Your phone or laptop
camera counts every rep on the device, both scores update live, and the winner takes the Elo.
Between battles, train on your own, learn a skill with a mentor, play four camera games, and
watch your calories and daily goals in your health zone.

Built overnight for the Codex Community Hackathon Kochi – Fitness Edition (10–11 December 2026).

> Rep Battle tracks range of motion. It does not judge whether your form is correct or safe.

## Two-minute demo

1. Open [the live site](https://rep-battle.onrender.com), tap **Play as guest** and answer the
   short questions. The leaderboard already shows two demo players.
2. **Battle → Warm up against Rep Bot**: allow the camera, tap **I'm ready**, and do push-ups for 30 seconds.
3. **Train → Programs → Learn a handstand**: pick Pip or Dex, answer one question at a time and
   see why you start where you do. Finish the first drill, say how it felt, and see the next one.
4. **Battle → Friends**: share your code with a second phone, accept the request, then tap
   **Challenge to match** or **Create challenge** and post to the group.
5. **Games**: try Ridge Run or Rhythm Boxing, then open **Health** to see the calories counted.

## What you can do

| | |
| --- | --- |
| **Sign in** | Google, email and password, or as a guest. Google brings your profile photo; everyone else gets initials on a colour they pick. |
| **Get placed** | Short questions (how often you train, how many push-ups you can do) suggest a level and a starting rating. Weight, height, age and gender are optional, each with a way to skip. |
| **Battle** | Ranked matches by Elo, a warm-up race against Rep Bot, or a friend invite by code, QR or link. Both players see each other's picture, name and live score. |
| **Train** | Count a set on your own, with calories as you go. Records show today's reps against your goal, your best set, your all-time total, the last 7 days and your streak, with a banner the moment you beat your best. |
| **Friends** | Add friends by a 6-letter code, see their workout streak, send a push-up or squat match straight to their phone, and run group challenges with a daily target, a post feed and opt-in miss-day memes. |
| **Programs** | Guided skill lessons (Learn a handstand, Push-up consistency) with two pixel mentors, Pip and Dex. A short assessment places you with a fixed decision table, each lesson has a setup, one cue, an exit and an easier option, and how it felt decides the next drill. |
| **Health** | Calories burned today and this week, daily goals (for example 100 push-ups and 100 squats), your BMI on a scale with what it means, and exactly how every estimate is worked out. |
| **Play** | Candy Run, Volleyball Receive, Rhythm Boxing and Ridge Run, all controlled with your body. Cardio games count toward your calories. |
| **Profile** | Stats, your answers, password, sign out and delete account. Guests can save their progress later without losing it. |

## How a ranked match works

1. **Find a match** searches the same exercise within ±100 Elo (Close), ±500 (Wider, the
   default) or any rating (Anyone). You can widen the search while you wait. After 8 seconds
   Rep Bot is offered, so nobody waits long.
2. A VS screen shows both players. Each turns on their camera and taps **I'm ready** within
   20 seconds.
3. A 3-second countdown, then 30 seconds of reps. Scores and a tug-of-war bar update live.
4. The result shows the winner's crown and the Elo change. Equal ratings move 16 points
   (K = 32).

Starting ratings by level:

| Level | Starting Elo | Rep Bot pace per 30 s |
| --- | --- | --- |
| Starter | 400 | about 10 |
| Mover | 500 | about 15 |
| Athlete | 600 | about 20 |
| Titan | 700 | about 25 |

Rep Bot races and friend invites are unranked. A dropped connection gets 5 seconds to rejoin.
Ready timeouts, 0–0 scores and failed reconnects don't change ratings. The server checks match
membership, timing, duplicate reps and at least 350 ms between reps.

## The games

Each game is its own page, linked from the **Games** tab, in two sections: **Reflex** (Volleyball
Receive, not counted toward calories) and **Cardio** (Candy Run, Rhythm Boxing and Ridge Run). Cardio games
save their calories when played with the camera; keyboard play never counts.

- **Candy Run**: run on the spot while the light is green, freeze when the bear turns, and
  copy the shape in each wall. Easy, Normal and Hard. **Play with keys** works without a camera.
- **Volleyball Receive**: read each serve (straight, float, curve, drop, smash) and get your
  joined hands under the ball before it lands.
- **Rhythm Boxing**: pads come down two lanes to a synthesized beat; punch each one as it
  reaches its ring. Five levels (jab and cross, uppercuts, hooks, duck, title fight), and each
  new move gets a short lesson first. Keyboard: F jab, J cross, R and U uppercuts, D and K
  hooks, Space ducks.
- **Ridge Run**: a first-person, three-lane endless runner drawn in 3D. Step left or right to
  change lane around dark blocks, jump the lime hurdles and squat under the coral beams. Your
  camera picture sits at the top with your body points over it. **Play with keys** uses the
  arrow keys (or WASD and Space), or swipes on a touch screen.

## Programs and mentors

Open **Train → Programs**. Pick a mentor (Pip or Dex; switch any time from the program page or
Profile), answer one question at a time, and the first lesson is chosen by a fixed table in
`src/programs/curriculum.ts`. For example, someone comfortable with supported holds but new to pike
work starts on an elevated pike hold; no clear wall or no practised exit keeps every session on the
ground; pain pauses loaded work. Weight is optional and never changes placement. After each drill,
Easy / About right / Too hard / Pain gives a recommendation to repeat, step back or move on, and
the exact next drill is saved on the server. The lesson text is a template that hasn't been reviewed
by a coach, and nothing here judges technique.

The mentor sprites are drawn in code (`src/mentors/sprites.ts`); `npm run mentors` writes them as
PNGs to `public/mentors/`.

## Friends and group challenges

Open **Battle → Friends** (top right). **Add friend** shows your code and a box for theirs; they
accept the request. Each friend has **View profile** (level, current and longest workout streak,
shared challenges) and **Challenge to match**, which sends a friendly match. When they tap
Accept, both phones go to the Ready screen.

**Create challenge** picks friends, exercise, reps a day, days and time zone (30 push-ups a day
for 10 days, Kolkata time, by default) and shows the terms before anyone joins. It starts once
two people have joined. The challenge page shows today's progress for everyone, a
**Finish my N** button that opens the camera tracker, and a **Write a post** box with an optional
photo and a preview. Each member can **Choose my miss-day meme** (a built-in card or their own
picture, with a caption). After midnight in the challenge's time zone the server closes the
day: a member who hit the target extends their challenge streak; one who missed has it reset,
and only if they opted in does one group post with their meme appear. The workout streak is
separate and counts any saved training. Days are written once, so a restart never posts twice.

## Admin

`/admin` lists the email address of every account, behind one admin login. Set two private
settings in `.env` locally and in Render's Environment tab, never in the code:

```
ADMIN_EMAIL=you@example.com
ADMIN_PASSWORD_HASH=...   # from: npm run admin-hash
```

`npm run admin-hash` asks for the password and prints only its scrypt hash.

## Demo players

On every start the server adds two demo players if they're missing: Ayush Kumar and Divyanshu, with
one ranked push-up match (17 to 10) and 20 squats for Ayush Kumar, so the leaderboard isn't empty
after a Render restart. Set `DEMO_PLAYERS=0` to leave them out.

## Calories and health

Calories are estimates, and the Health tab shows how each one is worked out. Each activity has a MET
value, how much harder it is than sitting still, from the Compendium of Physical Activities. Only the
extra burn is counted:

    (MET − 1) × weight in kg × hours

| Activity | MET | Time used |
| --- | --- | --- |
| Push-ups, squats | 8 (vigorous calisthenics) | about 2 seconds a rep |
| Candy Run | 6 (running on the spot, lowered for the freezes) | the game's playing time |
| Rhythm Boxing | 5.5 (punching-bag boxing) | the time the music plays |
| Ridge Run | 4.5 (a step, jump or squat every 2 to 3 seconds, between moderate and vigorous calisthenics) | the time spent running |

Without a weight, estimates use 70 kg and say so. Every estimate uses today's weight, so updating it
updates the history. BMI uses the WHO adult ranges and isn't labelled for under-18s; resting burn
uses the Mifflin–St Jeor formula. None of it is medical advice. Body details are only shown to you.

## Camera tips

- Prop the camera up; don't hold it. Use good light, with one person in frame.
- **Push-ups:** camera low, facing you or side-on. Shoulders, elbows and hands in frame; your
  legs can be out of view.
- **Squats:** side-on, 2–3 metres away, whole body in frame.
- **Rhythm Boxing:** about 2 metres back, visible from the waist up.
- **Ridge Run:** two or three steps back, visible from the head to at least the hips, with room
  to step a stride either way. Hold still at the start: that spot becomes your middle lane.
- Keep the page in front. Browsers pause hidden tabs.

## Built with

- **Front end:** React 19 and TypeScript, built with Vite. Ridge Run's 3D world uses three.js.
- **Pose tracking:** MediaPipe Pose Landmarker and Hand Landmarker, running in the browser.
- **Server:** TypeScript on Node.js, attached to Vite's server: a JSON API under `/api/` and
  WebSockets (`ws`) for live matches.
- **Storage:** SQLite through Node's built-in `node:sqlite`.
- **Sign-in:** HttpOnly session cookies, scrypt password hashes, and Google Identity Services
  with the ID token checked on the server.
- **Tests:** Vitest, 265 tests covering the rep engine, accounts, matches, calories, programs and all four games.
- **Hosting:** Render.

## Run it locally

You need Node 24 or newer (for built-in SQLite).

```bash
npm install
```

```bash
npm run dev
```

Open http://localhost:5173. The first run downloads the pose and hand models (13.6 MB) from
Google and checks them; after that the app serves every file itself.

Other commands:

| Command | What it does |
| --- | --- |
| `npm test` | Runs the tests |
| `npm run build` | Type-checks and builds |
| `npm run preview` | Serves the build at http://localhost:4173 |
| `npm start` | Serves the build on `$PORT`, for hosting |

### On a phone

Phone browsers only allow the camera over HTTPS. Either use the live site, or run
`npm run build` and `npm run preview`, then `ngrok http 4173` in another terminal and open the
`https://` address it prints. Invite links and QR codes pick up that address automatically.

### Google sign-in

1. In Google Cloud, create an **OAuth client ID** of type **Web application**.
2. Under **Authorized JavaScript origins**, add every address the app runs on, for example
   `http://localhost`, `http://localhost:5173`, `http://localhost:4173`, your ngrok address and
   `https://rep-battle.onrender.com`. No redirect URI is needed, and the client secret isn't used.
3. Put the client ID in a `.env` file in this folder (it's git-ignored), then restart the server:

   ```
   GOOGLE_CLIENT_ID=1234-abc.apps.googleusercontent.com
   ```

4. While the consent screen's audience is **Testing**, only the test users you add can sign in.
   Publish it to let anyone in.

Without a client ID, email and guest sign-in still work and the Google button says it isn't set up.

## Deploy on Render

Static hosts such as Vercel can't run Rep Battle: the accounts, database and live matches need a
Node server that keeps running. Render can, using `render.yaml` in this repository.

1. Push the repository to GitHub.
2. In Render, choose **New > Blueprint**, pick the repository and apply.
3. Set `GOOGLE_CLIENT_ID` in the service's environment if you want Google sign-in, and add the
   Render address to the OAuth client's origins.

Render runs `npm ci && npm run build`, then `npm start`. `TRUST_PROXY=1` makes sign-in rate
limits count each visitor rather than Render's proxy.

On Render's free plan, the service sleeps after 15 minutes without visitors, and the next visit
takes about a minute. The database file is also wiped on every deploy or restart, so accounts
don't last. To keep them, use an instance with a persistent disk and set `BATTLE_DB` to a file on
it, for example `/var/data/rep-battle.sqlite`.

## Project layout

| Path | What's there |
| --- | --- |
| `src/engine/` | The rep engine: plain TypeScript, no camera or UI. Thresholds are in `config.ts`. |
| `src/camera/` | Camera, pose model and skeleton drawing |
| `src/app/` | App shell, routing, design system (`app.css`) and avatars |
| `src/auth/` | Sign-in and the first-time questions |
| `src/pages/` | Battle, Train, Games, Health, Programs, Profile and Admin |
| `src/programs/`, `src/mentors/` | Skill programs, placement rules, lesson screens and the Pip and Dex sprites |
| `src/social/` | Friends, profiles, group challenges, posts and miss-day memes |
| `src/account/health.ts` | Calorie formula, BMI, body details and goals, shared by the server, app and games |
| `src/match/` | Matchmaking and match screens |
| `src/games/` | The four games, plus shared camera, tracking, sound and styles |
| `server/` | Accounts, Google token checks, records, ratings, programs, friends and challenges, live matches, admin and the database |
| `games/` | The HTML page for each game |
| `scripts/` | `npm run mentors` (sprite PNGs) and `npm run admin-hash` |
| `tests/` | Vitest tests |

`?duel` still opens the first live duel prototype.

## Privacy

- Camera frames are processed on your device. Video is never recorded or uploaded, and the
  microphone is never used.
- The server stores your email, display name, picture, your answers, any body details you choose to
  share, goals, ratings, match results, training sets (rep counts and times), cardio game times, program lessons, friends, challenge posts and
  photos you post. Challenge posts and photos are visible only to that challenge's members. Deleting
  your account removes all of it.
- The page may only connect to its own server and to Google's sign-in service. Google photos are
  fetched by the server, so your browser never loads images from Google.
- MediaPipe tries to send usage metrics (not images) to Google; the page's security policy blocks
  it, so a blocked `odml.pa.googleapis.com` message in the console is expected.

## Known limits

- Each device counts its own reps. The server rejects impossible scores but can't stop a
  determined cheat.
- Thresholds are demo defaults. Baggy clothes and poor light hurt accuracy, and face-on push-up
  depth is an estimate.
- Matches in progress and admin sign-ins live in memory, so a server restart drops them.
- Friends are added by code only: there's no user search, messaging or push notifications.
- No password reset or email verification, since there's no email service.
- Rhythm Boxing and Ridge Run have been tested inside this site with the keyboard only; their
  move detectors have their own tests.

## Credits

Third-party parts, licenses and how AI tools were used are listed in [DISCLOSURE.md](DISCLOSURE.md).
