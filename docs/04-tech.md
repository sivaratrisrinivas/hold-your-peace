# 04 — Tech

## Stack

- **Three.js** + **Vite**, started from OpenGame's `templates/three-vite`.
- Plain JavaScript or TypeScript (TypeScript preferred if the template supports it without extra setup).
- **No physics engine.** Tweens for movement (a small tween helper or GSAP).
- **No server, no accounts, no live API calls.**

## Setup (already partly done)

The repo `hold-your-peace` is cloned and empty. Bring the template in:

```bash
git clone https://github.com/opengamehq/opengame /tmp/opengame
cp -R /tmp/opengame/templates/three-vite/. .
npm i
npm i @opengamehq/sdk@latest
git add . && git commit -m "Start from OpenGame three-vite template"
```

Then **remove all of the template's sample gameplay (Orb Run)** in a separate commit, so history shows our game starting from an empty scene. Keep only the build setup and `opengame.json`.

Template config to keep: `vite.config.js` has `base: "./"`; build output is `dist/`.

## OpenGame CLI

```bash
opengame dev . --build      # run locally
opengame check . --build    # same checks as upload
opengame deploy .           # upload a private preview, prints the URL
```

Also read the installed OpenGame skills: `~/.claude/skills/opengame-router/SKILL.md`.

## Folder layout

```
src/
  main.js            # boot, renderer, resize, game loop
  scene/hall.js      # floor, tables, seats, lights, decor
  scene/guest.js     # blob mesh, faces, squash-and-stretch
  game/level.js      # load level JSON, state, seating
  game/rules.js      # table evaluation, peace score  (pure functions, unit-tested)
  game/gossip.js     # hover → audio → subtitle → notebook
  game/playout.js    # dinner sequence
  ui/                # title, level select, notebook, results, photo (HTML/CSS over the canvas)
  audio/player.js    # playback, ducking, no-repeat picker
  data/cast.json
  data/levels/*.json
audio/lines.json, audio/voices.json
scripts/gen-audio.mjs, scripts/normalize.sh
public/audio/*.mp3
tests/rules.test.js, tests/levels.test.js
```

## Architecture

```
mouse (hover / drag / click)
  → raycast against guests and seats (fixed camera)
  → game state (level.js) ── rules.js → table results → playout.js
  → gossip.js → audio/player.js (pre-made mp3) + subtitle + notebook
  → UI overlays (HTML)
```

## Performance (a judging criterion)

- Target: first frame under 3 s on an ordinary laptop, 60 fps.
- Low-poly shapes, one shadow-casting light max, reuse geometries and materials.
- Audio as small mp3s (mono, 64–96 kbps), loaded per level, not all at start.
- Handle window resize (renderer size + camera aspect) from day 1.
- Cap device pixel ratio at 2.

## Testing

- `rules.js` is pure → unit tests for every rule type.
- `levels.test.js`: every level's rules are revealed by reliable gossip, and a happy seating exists (brute-force is fine at these sizes).
