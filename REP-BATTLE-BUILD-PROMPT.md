# Build Rep Battle — skill programs, pixel mentors, weekly plans and friend challenges

## The experience to build

A player opens Train and chooses **Learn a handstand**. Two pixel coaches introduce themselves. The player picks **Pip**, answers “Can you comfortably support your weight on your hands?” and “Do you have a clear wall and a stable raised surface?”, skips the optional weight question, and chooses three short sessions per week. Their first session reflects those answers. They finish one drill, save their progress, switch to **Dex**, and resume at the next drill. A friend follows the same program and gets their own starting point.

Build this journey first. Then connect it to the weekly meal and workout planner, progress replays, and social challenges below. Deliver working screens, real persistence and tests. Keep each feature demonstrable on a phone. Preserve the current accounts, ranked play, ratings, camera games, Health data and training records.

## Start from the actual checkout

- Inspect the current branch and uncommitted work. The inspected checkout uses React, TypeScript, Vite, Node, WebSockets and node:sqlite. Extend the existing router, authenticated API, migration mechanism and components.
- Start with src/app/Root.tsx, src/app/Shell.tsx, src/pages/Train.tsx, src/engine/repEngine.ts, src/account/types.ts, server/api.ts, server/db.ts and server/records.ts. Train already saves sets with a stable key through finishSet(). Connect to that path.
- The supplied planner report describes src/analyzer/videoAnalyzer.ts, src/engine/dynamicEngine.ts and src/pages/CustomTrain.tsx. Those paths were absent in the inspected checkout. Recheck before implementation. Treat custom video-to-tracker generation as a later integration unless a working implementation is present. Exercises without a supported counter must still be fully usable with timed holds or manual logging. Do not invent form scores.
- Use the existing five mobile tabs. Place Programs and Today’s Plan under Train, meals under Planner with an entry from Health, and Friends under Battle. Give each feature a dedicated URL, back navigation and refresh support. Keep the default Battle screen focused on matchmaking.

## 1. Create two switchable pixel mentors from the attached portraits

Use the two portrait attachments accompanying this prompt. The names below are fictional character names. Make finished pixel-art portraits for both, and use the art in the mentor picker, assessment, session and milestone screen. If the build environment cannot see the attachments, request the originals for the art task and continue the other work. Never silently substitute unrelated avatars.

| Mentor | Art direction grounded in the reference | Voice and example |
| --- | --- | --- |
| **Pip** — first photo, green accent | Smiling face, shoulder-length dark hair tucked back, clear glasses and dark hoodie. Keep the glasses legible against the hair silhouette. | Warm and patient. “Let’s find a starting point you’d want to come back to.” |
| **Dex** — second photo, amber accent | Swept-up wavy dark hair, broad dark glasses, moustache, short beard and dark collared shirt. | Concise and practical. “One drill today. How did the last set feel?” |

Make a matching pair of 64 × 64 bust sprites. Use the same crop, eye line, light direction, transparent background and limited palette. Redraw the shapes on a pixel grid, with enough contrast to tell the mentors apart at 48 px. Remove the room, lanyard text and logos. Export crisp PNGs at integer scales. Make neutral, cue and celebration expressions; one restrained two-frame celebration is enough. Honor reduced motion. Keep body text in the app’s readable typeface. Ship the derived sprites; keep the source photos out of public assets.

**Choose mentor** appears during the first program setup. **Change mentor** is available from the program header and Profile. Show both portraits, names, a sample cue and a clear selection state. Save the choice per authenticated user, including guests. A switch immediately updates portrait, name and coaching copy across the app. Preserve assessment answers, exercise difficulty, history, plan version and current drill. Both mentors teach the same curriculum.

## 2. Build Programs as guided lessons

Separate three concepts in the data and interface: a **program** teaches a skill through milestones; a **weekly plan** schedules sessions and meals; a **challenge** is a shared goal. A program session can appear in Today once, even if the user also follows its author.

**Screens:** /programs → /programs/handstand → assessment → placement preview → current session → recap. Also ship a Push-up Consistency program to prove the engine supports a second curriculum. Add a program detail page showing what the player will learn, prerequisites, equipment, time commitment, available regressions and lesson sequence before they enroll.

**Assessment:** Ask one question at a time. Include Back, progress, and “Unsure” wherever ability is self-reported. Reuse relevant saved answers after showing them for confirmation. Ask about:

1. Goal: first wall-supported hold, more control against the wall, or preparation for freestanding practice.
2. Baseline: experience supporting weight on hands, comfortable incline plank or pike hold, and experience entering **and exiting** a wall-supported position. Use plain descriptions alongside exercise names.
3. Equipment and space: clear wall, stable raised surface, floor space and access to supervision.
4. Current comfort: whether wrist or shoulder loading is uncomfortable today. A pain response offers a pause or non-loading alternative; it never triggers a harder drill.
5. Schedule: minutes per session and days per week.
6. Optional body weight: show kg/lb, Skip, and the value from Health if the player chooses to reuse it. Explain that weight is optional context for activity estimates. Placement depends on ability, comfort and setup. A skipped weight must produce a complete program.

**Placement must visibly change the first lesson.** Implement a deterministic decision table with tests. AI may phrase a cue, but the table chooses the supported drill.

| Answers | First lesson | What changes |
| --- | --- | --- |
| New or unsure about hand loading; stable surface available | Foundations: introduce supported weight shifts and a short incline support hold | Teach setup and exit; offer an easier variation |
| Comfortable supported holds; new to pike work | Pike preparation: elevated pike position and a scaled pushing drill | Log holds with the timer and pike reps manually |
| Comfortable with pike work and supported practice; clear wall and a known controlled exit | Wall-supported control lesson | Offer a short supported practice block with a repeat-stage option |
| No clear wall or no controlled exit | Continue ground-based preparation | Remove inversion tasks from that session |
| Pain during hand loading | Pause loaded work | Offer to end or reschedule the session |

**Lesson contract:** Each lesson has an objective, equipment, illustrated setup, one cue, dose, rest, easier option, completion method and exit instructions. A sample pike lesson may offer **up to 10 scaled pike push-ups across comfortable sets** for a player already ready for that drill. Show a lower-volume option. Treat this as an illustrative template to review, never a universal entry test. Use appropriately reviewed instructional content for inversion skills. A camera frame or completed count cannot establish safe technique or readiness for freestanding handstands.

After each drill ask **Easy / About right / Too hard / Pain**. Save the result. Offer repeat, regress or advance based on curriculum prerequisites and the player’s choice. Explain the next recommendation in one sentence tied to their answer. Store the exact next drill so closing the app midweek resumes correctly. Add rest days and manual rescheduling. Programs affect personal progress only; preserve competitive Elo.

## 3. Put one useful day on the Planner screen

Build /planner with Today, a seven-day strip, and a weekly overview. The primary card answers “What do I do next?” Show scheduled program lessons, other workouts, recovery and meals. One tap launches the right tracker or timer and returns to the original day and item.

- Generate a seven-day plan from goal, available time, equipment, frequency and enrolled program. Use the program’s scheduled sessions as fixed inputs to avoid doubling the workload.
- Provide **15 minutes today**, **Low energy** and **No equipment**. Preview the exact substitutions and apply only to the selected day’s unfinished items. Preserve completed history.
- Give workouts stable item IDs, sets, reps or hold duration, rest, one cue and an execution mode: built-in push-up, built-in squat, supported custom tracker, timer or manual. Save actuals against the planned item. Two saved sets must accumulate toward a three-set target; a replayed save must add zero.
- At week’s end show three grounded observations: sessions completed, one measurable change and one next-week suggestion. Distinguish missing tracking data from zero reps. Let the user approve an increase, hold, or lighter week. Use tracking issues as observations. Avoid converting a shallow rep or lost landmarks into a diagnosis or a fixed percentage increase.

**Meals:** Make meals optional. Collect diet, allergies, dislikes, cuisine, servings, budget and prep time. Offer Indian home-style, vegetarian, eggetarian, vegan and other supported choices. Each meal has a slot, name, serving size, ingredients with quantities and units, prep minutes, up to four steps and estimated nutrition. Check off meals and recompute totals from the checked servings. A single-meal swap preserves the rest of the week. **Cook with my fridge** accepts ingredients and a time limit, produces two usable recipes, and lets the user replace a specific meal. The weekly grocery list combines compatible units, deduplicates ingredients, groups by aisle and retains checked items across reloads.

Use a curated ingredient and recipe catalog for nutritional estimates and allergen metadata. Filter before generation and revalidate every substitution afterward. If no vetted option fits, explain which constraint prevents a match. Keep targets optional; never infer a restrictive diet from weight, BMI or a competitive goal. Offer ordinary balanced-meal examples when age or nutritional context is unknown. The report’s hard-coded calorie floors, deficits and exact cost estimates are not product guarantees.

## 4. Use AI where it earns its place

Keep API keys and model selection on the server. Implement a provider interface for weekly generation, one-day adaptation, meal swaps, fridge recipes and weekly recap. Request structured responses using the supported SDK in the project environment; validate schema **and meaning** before saving. Validate seven distinct dates, known exercise/recipe IDs, reasonable quantities, equipment compatibility, allergens, permitted tracking modes and references to the current user’s plan. Handle refusal, invalid output, timeout and quota exhaustion without overwriting a usable plan.

Send only relevant preferences and aggregated training observations. Exclude videos, photos, names of friends, personal journal text and raw landmarks. Provide a deterministic, clearly labeled template mode so the entire judge demo works without a key. Reserve per-user generation quotas transactionally, deduplicate retries, and record actual usage by operation. Make model IDs and budgets configurable. Never depend on the report’s historical model prices.

## 5. Let players create, follow and challenge

**Follow a plan.** Let a player author a workout plan, publish a shareable version to friends, inspect a friend’s weekly schedule and follow it. Save a versioned enrollment; each follower gets independent check-ins and can pause, resume or unfollow. Show proposed author updates before adopting them. Sharing a plan exposes the template only, never the author’s body data, diet restrictions or private progress.

**Friends and matchmaking.** Add request, accept, decline, cancel and remove flows using account IDs and a shareable code. Handle duplicate and crossed requests. From Battle, pick an available friend, select an exercise and send a private unranked invite. Deliver it live; both devices enter the existing ready screen after acceptance.

**Group challenge.** Invite friends to a challenge such as “30 push-ups daily for 10 days.” Start with at least two joined participants total. Capture timezone, dates, exercise and daily target. From 23/30, **Finish my 7** launches the real counter. A successful seven-rep save updates both phones to 30/30. Use canonical session IDs so one set can update a personal record, plan item and eligible challenge once each. Snapshot day targets; later rule changes take effect the following challenge day.

**Journal and missed-day memes.** Add a members-only Markdown feed with photo posts, completion events and proposals. Sanitize Markdown and check media access on every read. Each participant may preview and opt into one built-in or self-uploaded missed-day card. The member can remove it before the deadline or opt out. When their local challenge day closes below goal, post their selected card once in that challenge and notify them in-app. Keep journal media, meme permissions and private progress videos separate. For starter cards use original captions such as “My warm-up has been extended by one business day” with a turtle, or “The floor and I agreed to see other people today” with a melting face. Use original artwork or attributed, appropriately licensed icons.

**Votes.** Any active member may propose changing 30 daily reps to 40. Snapshot voters; the proposer counts as yes. All yes approves early. Any no rejects immediately and shows who declined. At 24 hours, a strict majority yes with zero no approves; otherwise expire. Four members: 3 yes + 1 silent passes at the deadline, 3 yes + 1 no fails, 2 yes + 2 silent expires. Show names, votes, deadline and effective date. Settle proposals and missed days idempotently using server time, including after Render sleeps.

## 6. Give the player something worth sharing

**Progress replay:** Offer explicit, video-only recording during solo training using the existing camera stream. Include recording indicator, stop, preview, save, discard, export and delete. Keep clips local for the prototype and label them “On this device.” If recording fails, the counter keeps working. Compare two dated sets with exercise, reps and duration. Use side-by-side playback on desktop and an A/B switch at the same playback time on mobile. A short local recording for comparison and a reference video used to build a custom tracker are separate workflows.

**Win Story:** From a settled win, generate a 1080 × 1920 score card with actual score, exercise and Elo change or Unranked label. Optionally include the winner’s selected pixel mentor celebrating. On a user tap, share the image file through the device share sheet when supported and offer Save for Instagram Story otherwise. The player chooses the destination and publishes. A cancelled share returns to the result.

## 7. Persistence and API contract

Extend existing authenticated endpoints and SQLite migrations. Keep migrations additive and test against an existing account with training history. Reuse existing entities where possible.

| Domain | Persist | Main operations |
| --- | --- | --- |
| Mentors and programs | Mentor preference, versioned curriculum, enrollment, assessment, placement reason, next drill, session logs | Select/change mentor, assess, enroll, resume, complete drill, review |
| Planner | Preferences, weekly plan version, day/item IDs, source set keys, check-ins, swaps, grocery checks, usage | Generate week, fetch day, adapt, swap, fridge recipes, save check-in, recap |
| Social | Unique friendship pairs, invites, plan versions/follows, challenges, members, daily totals, posts, consent, votes | Request/accept, invite, follow, credit reps, post, propose/vote, settle |
| Media | Access-controlled group media metadata; device-local progress clip index | Upload authorized photos, view/delete, save/export local clips |

Scope every write and read to the authenticated user or authorized group. Use unique constraints for session credit, challenge/day/member events and proposal/voter pairs. Apply rule decisions and resulting feed entries in one transaction. On reconnect fetch authoritative state before applying new live updates. Use durable private storage for group uploads in the deployed environment. Keep notification delivery and social posting confined to the selected audience.

## 8. Delivery order and acceptance demo

1. **First playable slice:** both actual pixel portraits, mentor selection, adaptive handstand assessment, first lesson, logging, resume and mentor switch. Test two different ability profiles and one skipped-weight profile.
2. **Planner slice:** seven days, real push-up/squat links, timed/manual drills, meals, swaps, fridge, groceries and recap. Demonstrate template mode and test the AI adapter separately with mocked responses.
3. **Social slice:** two accounts become friends, follow one plan independently and complete a challenge day together. Test missed-day consent, every vote result and restart recovery.
4. **Replay and share:** save two local clips, compare them, complete a real match and preview its Story card. Keep camera, model-backed and fixture-based verification clearly identified.
5. Run the existing tests and production build. Verify portrait widths of 320, 360 and 390 px, landscape, keyboard navigation, text zoom, refresh, Back, camera denial and storage failure. Check that switching mentors survives sign-out/sign-in and leaves today’s logged work intact. Keep demo footage and the fast-forward clock in isolated fixtures.

**Judge walkthrough:** Choose Pip → skip weight → answer “new to pike holds” → see why the first drill was selected → log it → switch to Dex and resume → open Today and adapt the next workout → finish the last seven push-ups of a friend challenge → watch both devices update → end on a Day 1/Day 10 comparison or a victory Story card.

Hand back run/build/test commands, changed routes, demo setup and observed test results. Identify any hardware-only or provider-dependent steps still unverified. Keep deployment under the project owner’s control.
