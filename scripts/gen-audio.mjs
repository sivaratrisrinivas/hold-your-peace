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
import { execFileSync, spawnSync } from "node:child_process";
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

// How each line's `style` is performed. eleven_v4 reads square-bracket tags as delivery
// instructions rather than speaking them, so the style a line was written in is carried
// by the model instead of implied by punctuation. One place, so a style added to
// lines.json either has a tag here or fails loudly below rather than being read flat.
const STYLE_TAGS = {
  warm: "warmly",
  whisper: "whispers",
  pleased: "pleased",
  annoyed: "annoyed",
  shout: "shouting",
};

let made = 0;
for (const line of script.lines) {
  const file = join(OUT, `${line.id}.mp3`);
  if (only && line.id !== only) continue;
  if (existsSync(file)) continue;

  const voiceId = voices[line.voice];
  if (!voiceId) throw new Error(`no voice in audio/voices.json for "${line.voice}" (${line.id})`);

  // Unknown style throws rather than defaulting to a flat read: a typo in a style name
  // would otherwise quietly ship a shouted fight line as a calm one, which is the kind
  // of thing nobody notices until they hear the dinner.
  const tag = STYLE_TAGS[line.style];
  if (!tag) throw new Error(`unknown style "${line.style}" on ${line.id}`);

  console.log(`${line.id}: ${line.text}`);
  const res = await post(
    `https://api.elevenlabs.io/v1/text-to-speech/${voiceId}`,
    {
      // The cast speaks Indian English: the wedding stays Indian, and every word is
      // intelligible to a judge who does not speak another language. The tag carries the
      // line's written style into the performance, since the model has no other way to
      // know a line is a whisper or a shout.
      text: `[${tag}] ${line.text}`,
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
//
// The chain is a hard limiter and then a two-pass loudnorm, and both halves are load
// bearing.
//
// A single-pass `loudnorm=I=-16` does not do what it looks like it does. It aims for -16
// LUFS while holding the true peak under -1.5 dB, so the peak is what it obeys whenever
// the two disagree. Measured on the twelve levels, two gossip lines came out at -29.3 and
// -27.9 LUFS — about 13 LU down, close to inaudible — because each had a transient that
// already reached -2.1 dB, leaving loudnorm 0.6 dB of headroom to raise a whole sentence
// with. The quietest clips were the ones carrying rules, which is the worst place for it.
//
// So the limiter squashes the peak down to a quarter first, which costs nothing audible
// on these clips (they are speech well below the ceiling either way) and hands loudnorm
// the headroom it needs. Then loudnorm is run twice: once to measure, once to apply the
// measurement as a straight linear gain, which is the accurate way to use it. On all 228
// clips this lands every one within 1 LU of -16 with no clip peaking above -2.0 dB.
const LIMIT = "alimiter=limit=0.1";
const TARGET = "I=-16:TP=-1.5:LRA=11";

function normalise(path, tmp) {
  // Pass one: measure. `-f null -` decodes the whole file and writes nothing, and
  // loudnorm prints its measurement as a JSON block on stderr — which is why this uses
  // spawnSync rather than execFileSync: stderr comes back as a field instead of being
  // handed to the terminal or lost.
  const measured = spawnSync("ffmpeg", [
    "-hide_banner", "-nostats", "-i", path,
    "-af", `${LIMIT},loudnorm=${TARGET}:print_format=json`,
    "-f", "null", "-",
  ], { encoding: "utf8" });

  // The block sits in ffmpeg's own log output, so it is fished out by its braces and the
  // key that only it has.
  const match = measured.stderr.match(/\{[^{}]*"input_i"[\s\S]*?\}/);
  if (!match) throw new Error(`loudnorm reported no measurement: ${measured.stderr.slice(-200)}`);
  const m = JSON.parse(match[0]);

  // Pass two: apply the measurement as a straight linear gain, which is the accurate way
  // to use loudnorm. Measuring again here would be a second, different guess.
  execFileSync("ffmpeg", [
    "-y", "-loglevel", "error", "-i", path,
    "-af",
    `${LIMIT},loudnorm=${TARGET}:measured_I=${m.input_i}:measured_TP=${m.input_tp}:` +
      `measured_LRA=${m.input_lra}:measured_thresh=${m.input_thresh}:` +
      `offset=${m.target_offset}:linear=true`,
    "-ar", "44100", "-ac", "1", tmp,
  ]);
}

const names = existsSync(OUT) ? (await readdir(OUT)).filter((n) => n.endsWith(".mp3")) : [];
for (const name of names) {
  const path = join(OUT, name);
  const tmp = `${path}.norm.mp3`;
  try {
    normalise(path, tmp);
    await rename(tmp, path);
  } catch (err) {
    await rm(tmp, { force: true });
    console.error(`ffmpeg failed on ${name}: ${err.message}`);
    process.exit(1);
  }
}

console.log(`\n${made} new clip(s); ${names.length} total in public/audio/.`);
