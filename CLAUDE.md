# Hold Your Peace

A browser game for **OpenGame Game Jam #1** (opengame.io/jam). Solo developer, first game.

**One line:** Seat the wedding guests so nobody starts a fight — but you only learn who hates whom by eavesdropping.

## Read these before writing code

| File | What's in it |
|---|---|
| `docs/01-idea.md` | What, why, who it's for, what makes it different |
| `docs/02-game-design.md` | Rules, screens, levels, data formats |
| `docs/03-audio.md` | Voices, ElevenLabs plan, how audio is judged |
| `docs/04-tech.md` | Stack, folders, architecture, OpenGame CLI |
| `docs/05-build-plan.md` | Day-by-day plan, scope limits, cut order |
| `docs/06-jam-rules.md` | Jam rules the build must pass, submission checklist |

## Hard rules (never break these)

1. **Build only what's in the scope table** in `docs/05-build-plan.md`. If something isn't listed, ask before building it.
2. **Each feature's hours are its time limit.** Over the limit → stop and tell me; we cut or simplify.
3. **No API keys in the build.** No server. All audio is pre-generated files in `public/audio/`.
4. **Commit small and often** with clear messages. Git history is our proof the game was made during the jam.
5. **The game must work at every commit** on `main`. Upload a build at the end of every day.
6. **Desktop, mouse and keyboard.** Must resize cleanly with the window. No touch-only controls.
7. **Plain, readable code.** I'm learning; explain non-obvious game-dev ideas in a short comment.
8. After 30 minutes stuck on one bug, stop and tell me, with what you tried.

## Status

- Setting: **Indian wedding — confirmed on day 1.** Names, voices and decor all follow it.
- Open question: whether pre-generated ElevenLabs audio qualifies for the ElevenLabs track (asked on the jam Discord). Until answered, build with pre-generated files.
