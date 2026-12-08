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
| **Sat 12 Dec** | Gossip: hover → audio → subtitle → notebook · start playout | Hovering a guest plays their line and fills the notebook |
| **Sun 13 Dec** | Finish playout + score · upload · **readability test** (below) | Levels 1–3 fully playable; readability score known |
| **Mon 14 Dec** | Wedding photo + save · levels 4–6 · **feature freeze at end of day** | Levels 1–6 playable, photo works |
| **Tue 15 Dec** | Levels 7–12 + their audio | All 12 levels playable |
| **Wed 16 Dec** | Title, level select, music, ambience · resize/speed fixes · upload, read automated review | Review passes |
| **Thu 17 Dec** | Detail pass · screenshots · listing · tracks: Puzzle & casual + ElevenLabs · **publish** | Published |
| **Fri 18 Dec** | Buffer: fix review notes only | — |

## Rules for the build

- Upload a working build at the end of every day.
- **No new features after 14 Dec.** After that: levels, audio, polish only.
- **Readability test (13 Dec):** 3 people play levels 1–3. Out of 10 table fights, count how often they can say *why* the table fought. Under 7/10 → make the why-lines bigger and add a "replay all gossip" button.
- **If 30% of the time disappears:** cut to 8 levels and drop the wedding photo. Keep the notebook.

## Detail pass (17 Dec)

On the title screen, levels 1–3, dinner playout, results/photo and the listing, find and fix or cut: typos · placeholder text · console errors · default page title or favicon · missing hover states · fake-feeling names or lines · audio clipping or volume jumps · text too small to read · anything that breaks on window resize.
