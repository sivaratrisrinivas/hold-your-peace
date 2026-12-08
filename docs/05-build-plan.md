# 05 — Build plan

**Deadline:** 18 Dec, 11:59 pm PT (≈ 1:30 pm IST, 19 Dec). **We submit on 17 Dec.**
**Time:** about 5.5 hours a day, ≈ 55 hours total.

## Scope (the whole build — each number is a time limit)

| Feature | Hours |
|---|---|
| Setup + first upload via OpenGame CLI | 2 |
| Hall, round tables, seats, drag and drop (fixed camera) | 6 |
| Blob guests, 3 face expressions, squash-and-stretch | 5 |
| Gossip: hover → voice → subtitle → notebook | 4 |
| Rules (hates, loves, needsParent) → table score | 4 |
| Dinner playout: reactions, voiced fights, particles, peace score | 6 |
| 12 levels as data files, each playtested | 10 |
| ~160 voice lines + sound effects: write, generate, normalise | 5 |
| Wedding photo + save | 2 |
| Title screen, level select, music, ambience | 3 |
| Resize, speed, automated-review fixes | 2 |
| Detail pass + listing | 4 |
| **Total** | **53 of ~55** |

## Not building

Real physics · endless mode · "Speak Now" reverse mode · Meshy 3D models · live AI calls · a server · accounts · leaderboards · extra venues · branching dialogue · settings beyond volume/mute.

## Day by day

| Day | Work | Done when |
|---|---|---|
| **Wed 9 Dec** | Template in, Orb Run removed, first upload · hall + tables + seats + lighting | A private preview link shows the hall |
| **Thu 10 Dec** | Drag and drop onto seats · blob guests with faces | 4 guests can be seated and look alive |
| **Fri 11 Dec** | `rules.js` + tests · level JSON loader · write + generate audio for levels 1–3 · draft listing text | Level 1 plays start to finish (no playout yet) |
| **Sat 12 Dec** | **Stub the whole loop end to end first** — seat → Serve dinner → tables scored → a number on screen — *then* gossip: hover → audio → subtitle → notebook | Level 1 runs start to finish, however ugly, before gossip is polished; hovering a guest plays their line and fills the notebook |
| **Sun 13 Dec** | Finish playout + score · upload and **read the automated review** · **readability test** + **first-minute test** (below) | Levels 1–3 fully playable; readability score known; first review notes logged |
| **Mon 14 Dec** | Wedding photo + save · levels 4–6 · **feature freeze at end of day** | Levels 1–6 playable, photo works |
| **Tue 15 Dec** | Levels 7–12 + their audio | All 12 levels playable |
| **Wed 16 Dec** | Title, level select, music, ambience · resize/speed fixes · upload, read automated review | Review passes |
| **Thu 17 Dec** | Detail pass · screenshots · GitHub README + architecture diagram · 60–90 s demo video · pitch + judge-Q&A prep · listing · tracks: Puzzle & casual + ElevenLabs · **publish** | Published, with README, demo video and a rehearsed pitch ready |
| **Fri 18 Dec** | Buffer: fix review notes only | — |

## Rules for the build

- Upload a working build at the end of every day, and **check "could we demo right now?" every 2–3 hours while building.** If the answer is no, fix that before starting anything new.
- **No new features after 14 Dec.** After that: levels, audio, polish only.
- **Readability test (13 Dec):** 3 people play levels 1–3. Out of 10 table fights, count how often they can say *why* the table fought. Under 7/10 → make the why-lines bigger and add a "replay all gossip" button.
- **First-minute test (13 Dec):** hand the game to someone who has not read these docs and say nothing. If they have not worked out that hovering a guest makes them talk, and that seating is the goal, within 60 seconds, the first minute needs work before day 5.
- **If 30% of the time disappears:** cut to 8 levels and drop the wedding photo. Keep the notebook.

## Open decisions

- **Four tables in the hall (by ~14 Dec).** Levels 11–12 need four tables; the hall is built and framed for two. The level file already carries its own table list (`docs/02-game-design.md`), so the hall should take its tables from the level when the loader lands (Fri 11 Dec) instead of being widened by hand now.
- **The ElevenLabs track question** (`docs/03-audio.md`) needs an answer before **Fri 11 Dec**, the day levels 1–3 audio is written. Until then: pre-generated files only, no live calls, per CLAUDE.md rule 3.

## Detail pass (17 Dec)

On the title screen, levels 1–3, dinner playout, results/photo and the listing, find and fix or cut: typos · placeholder text · console errors · default page title or favicon · missing hover states · fake-feeling names or lines · audio clipping or volume jumps · text too small to read · anything that breaks on window resize.
