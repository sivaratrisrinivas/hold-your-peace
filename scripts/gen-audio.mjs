#!/usr/bin/env node
// Generate every clip in audio/lines.json that is not already in public/audio/, then
// normalise them all to one loudness. Skips files that exist so a re-run costs nothing
// but the few lines that are missing — retakes and additions are the expensive part.
//
//   ELEVENLABS_API_KEY=... node scripts/gen-audio.mjs          everything missing
//   node scripts/gen-audio.mjs --id l01_meena_1                just one line
//
// The key is read from the environment or from a .env beside it. Neither is ever
// imported by game code: this script runs on a laptop, the game ships static files,
// and a key inside dist/ would fail the jam's build rules (docs/06).
import { readFile, writeFile, mkdir, readdir, rename, rm } from "node:fs/promises";
import { existsSync, readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const OUT = join(root, "public", "audio");

// .env is a handful of KEY=value lines; it is not shell, so it is parsed here rather
// than sourced, and only the keys this script asks for are read out of it.
function envFile() {
  const path = join(root, ".env");
  if (!existsSync(path)) return {};
  const out = {};
  for (const line of readFileSync(path, "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m) out[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
  return out;
}

const key = process.env.ELEVENLABS_API_KEY ?? envFile().ELEVENLABS_API_KEY;
if (!key) {
  console.error("No ELEVENLABS_API_KEY. Set it in the environment or in .env beside this script.");
  process.exit(1);
}

const only = process.argv.includes("--id") ? process.argv[process.argv.indexOf("--id") + 1] : null;
const script = JSON.parse(await readFile(join(root, "audio", "lines.json"), "utf8"));
await mkdir(OUT, { recursive: true });

const post = (url, body) =>
  fetch(url, {
    method: "POST",
    headers: { "xi-api-key": key, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  }).then(async (res) => {
    if (!res.ok) throw new Error(`${url} -> ${res.status} ${await res.text()}`);
    return res;
  });

// Voices are filled into audio/voices.json after Voice Design, keyed by the same
// character ids the level files use. Until then this stops rather than guessing an id:
// a wrong voice id is a wasted generation, and generation is charged.
const voices = existsSync(join(root, "audio", "voices.json"))
  ? JSON.parse(await readFile(join(root, "audio", "voices.json"), "utf8"))
  : {};

let made = 0;
for (const line of script.lines) {
  const file = join(OUT, `${line.id}.mp3`);
  if (only && line.id !== only) continue;
  if (existsSync(file)) continue;

  const voiceId = voices[line.voice];
  if (!voiceId) throw new Error(`no voice in audio/voices.json for "${line.voice}" (${line.id})`);

  console.log(`${line.id}: ${line.telugu ?? line.text}`);
  const res = await post(
    `https://api.elevenlabs.io/v1/text-to-speech/${voiceId}`,
    {
      // The cast speaks Hyderabadi Telugu (docs/01); `text` stays the English the
      // player reads. eleven_v4 rather than the older multilingual model, whose
      // language list has no Telugu at all — it would fall back to English delivery.
      text: line.telugu ?? line.text,
      model_id: "eleven_v4",
      voice_settings: {
        // A fixed seed keeps two runs of the same line identical, so re-generating
        // after a crash does not hand the player a different take of a line they
        // have already heard.
        seed: 42,
        stability: line.style === "shout" ? 0.4 : 0.6,
        similarity_boost: 0.8,
      },
    }
  );
  await writeFile(file, Buffer.from(await res.arrayBuffer()));
  made++;
}

// Sound effects go through the sound-generation endpoint rather than TTS: they have no
// voice and no script, only a description.
for (const fx of script.sfx) {
  const file = join(OUT, `${fx.id}.mp3`);
  if (only && fx.id !== only) continue;
  if (existsSync(file)) continue;

  console.log(`${fx.id}: ${fx.text}`);
  const res = await post("https://api.elevenlabs.io/v1/sound-generation", {
    text: fx.text,
    duration_seconds: fx.loop ? 12 : 2.5,
    prompt_influence: 0.4,
  });
  await writeFile(file, Buffer.from(await res.arrayBuffer()));
  made++;
}

// One loudness for every clip, so a fight and a whisper sit at the same level and the
// player never has to reach for the volume between two lines. ffmpeg only; no API call.
// The whole of public/audio/ is normalised on every run: normalising twice is
// idempotent enough to be harmless, and it means a file left behind by a failed run
// still ends up at -16 LUFS.
const names = existsSync(OUT) ? (await readdir(OUT)).filter((n) => n.endsWith(".mp3")) : [];
for (const name of names) {
  const path = join(OUT, name);
  const tmp = `${path}.norm.mp3`;
  try {
    execFileSync("ffmpeg", [
      "-y", "-loglevel", "error", "-i", path,
      "-af", "loudnorm=I=-16:TP=-1.5:LRA=11",
      "-ar", "44100", "-ac", "1",
      tmp,
    ]);
    await rename(tmp, path);
  } catch (err) {
    await rm(tmp, { force: true });
    console.error(`ffmpeg failed on ${name}: ${err.message}`);
    process.exit(1);
  }
}

console.log(`\n${made} new clip(s); ${names.length} total in public/audio/.`);
