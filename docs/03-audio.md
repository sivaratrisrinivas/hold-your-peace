# 03 — Audio (the core of the game)

Sound is not decoration here: **listening is how you play.** This is our case for the ElevenLabs track.

## How the ElevenLabs track is judged

| Criterion | What we do |
|---|---|
| **Sound quality** — clean, well mixed | All clips normalised to one loudness (-16 LUFS). Music and ambience duck while a guest whispers. |
| **Creativity** — sound that drives play | Grudges are learned only by listening. |
| **Fit** — matches world, mood, pace | Whispers are close and quiet; fights are loud; hall chatter and a band loop set the scene. |
| **Meaningful use** — feedback, atmosphere, character | One designed voice per character; reactions tell you how a table is doing before the score. |
| **Craft** — nothing repetitive or jarring | 2–3 variants of every repeated reaction; never the same clip twice in a row. |

## What we generate (all ahead of time, shipped as files)

| Kind | Tool | Count |
|---|---|---|
| Character voices | ElevenLabs Voice Design | ~16 cast + 1 host |
| Gossip lines | ElevenLabs TTS | ~55 (about 3–6 per level) |
| Reactions (happy ×2, annoyed ×2, fight ×2 per character) | ElevenLabs TTS | ~90 |
| Host lines (intros, results) | ElevenLabs TTS | ~12 |
| Hall ambience, plate crash, chime, crowd gasp | ElevenLabs Sound Effects | ~6 |
| Wedding-band loop (optional, only if quick) | ElevenLabs Music | 1 |

Budget: about 160 lines × ~70 characters ≈ 11,000 credits, well inside the Starter plan's 30,000, with room for retakes.

## Files

- `audio/lines.json` — the script: one entry per clip.
  ```json
  { "id": "l01_meena_1", "voice": "meena", "text": "If Lata sits with me, I'm leaving.", "style": "whisper" }
  ```
- `audio/voices.json` — character id → ElevenLabs voice id (filled after Voice Design).
- `scripts/gen-audio.mjs` — reads `lines.json`, calls the ElevenLabs API, writes `public/audio/<id>.mp3`. **Skips files that already exist** (saves credits). Reads the key from `.env` (`ELEVENLABS_API_KEY`), which is in `.gitignore`.
- `scripts/normalize.sh` — runs `ffmpeg -af loudnorm=I=-16` on every file.

The key is used **only by the script on my laptop**. It is never imported by game code and never in `dist/`.

## Playback rules

- One voice line at a time; a new hover cuts off the previous line.
- Subtitles always shown (accessibility + noisy rooms).
- Reaction picker avoids repeating the last variant used.
- Master volume and mute toggle on the menu (`M` key).
- Audio starts only after the first click (browser autoplay rules).

## Writing the lines

- Short: under 12 words for gossip, under 6 for reactions.
- Every gossip line must clearly reveal its rule. Test by reading it aloud to someone.
- Funny, specific, warm. Family grudges about money, property, old weddings, exes — universal, so judges anywhere get the joke.
- No real people, no brand names, no slurs.

## Open question

Asked on the jam Discord whether pre-generated audio counts for the ElevenLabs track. If live calls are required, the smallest change is a tiny server that generates only the uncle's random lies on the fly. **Don't build that unless the answer requires it.**
