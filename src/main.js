import * as THREE from "three";
import { og } from "@opengamehq/sdk";
import manifest from "../opengame.json";
import level1 from "./data/levels/01.json";
import { buildHall } from "./scene/hall.js";
import { createSeating } from "./game/seating.js";
import { evaluate, peaceScore } from "./game/rules.js";
import { createPlayer } from "./audio/player.js";
import { createGossip } from "./game/gossip.js";
import { characterById } from "./data/cast.js";

// The platform handshake. Outside OpenGame this resolves straight away with a local
// mock, so `npm run dev` works with no account. Passing the manifest lets the mock's
// leaderboards read the boards declared in opengame.json.
await og.init({ manifest });

const canvas = document.querySelector("#game");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.1;
renderer.shadowMap.enabled = true;
// PCFShadowMap is three's own default; PCFSoftShadowMap was deprecated in r185.
renderer.shadowMap.type = THREE.PCFShadowMap;

const scene = new THREE.Scene();
// A warm haze for a little aerial depth. The camera stands about 17 m from the tables
// and 32 m from the back wall, so the haze only touches the far half of the room: near
// fog would darken the wall behind the seating into a band.
scene.background = new THREE.Color(0x2a1c14);
scene.fog = new THREE.Fog(0x2a1c14, 26, 60);

const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 200);

// The level being played. Everything that differs between levels — how many tables, how
// many chairs, who is at the wedding — is in the level file, so the hall is built from
// `level.tables` and the queue from `level.guests`. There is no level select yet; this
// is the one level that loads.
//
// The import is a static one rather than a fetch: the level is a module, so it is in the
// bundle, it needs no request, and the first frame draws offline. docs/04 wants levels
// read as data files, and a bundled JSON file is still a data file — the only cost is
// that a new level means a rebuild, which a 12-level game with a 3-second load can pay.
const level = level1;

const hall = buildHall(scene, level.tables);
const seating = createSeating(scene, hall.seats, level);

// The camera is fixed: it never moves or turns during play, which keeps dragging simple
// because a point under the mouse maps to the same spot on the floor every frame.
//
// The walls are `|x| = width/2` and `z = -depth/2`, so the hall's open side is at
// `z = +depth/2`. The camera stands out there and looks back and down into the room at
// about 39 degrees above the floor — shallow enough to see faces and chairs side-on,
// which seating decisions are read from, rather than a near-overhead plan view.
const cameraDirection = new THREE.Vector3(0, -0.63, -0.78).normalize();
const cameraDistance = (hall.radius / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))) * 1.06;

function placeCamera() {
  camera.position.copy(hall.center).addScaledVector(cameraDirection, -cameraDistance);
  camera.lookAt(hall.center);
}

function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  // Portrait and very narrow windows shrink the horizontal field of view, so pull back
  // just far enough to keep the seating framed. A wider window is left alone.
  const needed = (hall.radius / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))) / camera.aspect;
  camera.position.copy(hall.center).addScaledVector(cameraDirection, -Math.max(cameraDistance, needed * 1.04));
  camera.lookAt(hall.center);
}
addEventListener("resize", resize);
placeCamera();
resize();

// Input is bound only now, because picking needs the camera that placeCamera just set.
seating.bind(camera);

const state = { paused: false };

// --- audio + gossip ---------------------------------------------------------
//
// The player speaks; gossip decides what is said and what that teaches you. Both are
// built before anything hovers, because the host's opening line is queued as the level
// loads and would otherwise be thrown away.
const player = createPlayer();

const subtitleElement = document.querySelector("#subtitle");
const subtitle = {
  show({ speaker, text }) {
    const character = characterById.get(speaker);
    document.querySelector("#subtitle-speaker").textContent = character?.name ?? speaker;
    document.querySelector("#subtitle-text").textContent = text;
    subtitleElement.hidden = false;
  },
  hide() {
    subtitleElement.hidden = true;
  },
  clear() {
    this.hide();
  },
};

const notebookList = document.querySelector("#notebook-entries");
const notebookEmpty = document.querySelector("#notebook-empty");
const notebook = {
  add(entry) {
    const row = document.createElement("li");
    if (!entry.reliable) row.className = "unreliable";
    const mark = document.createElement("span");
    mark.className = "mark";
    mark.textContent = entry.mark;
    const names = [characterById.get(entry.a)?.name ?? entry.a,
      characterById.get(entry.b)?.name ?? entry.b];
    row.append(mark, document.createTextNode(`${names[0]} — ${names[1]}`));
    if (!entry.reliable) {
      const tag = document.createElement("span");
      tag.className = "tag";
      tag.textContent = " (said)";
      row.append(tag);
    }
    notebookList.append(row);
    notebookEmpty.hidden = true;
  },
};

const gossip = createGossip({ level, player, subtitle, notebook });

// Hover is the entry point: seating fires onHover exactly once per guest the pointer
// enters, so one entry is one line. Moving off everyone stops the line and clears the
// subtitle rather than letting a half-heard sentence hang.
seating.state.onHover = (guest) => { gossip.hear(guest?.id ?? null); };

// The hall's own sound, and the host's first line. Both ask for clips that have not
// been fetched yet; the player holds them until the first click or key press, because
// no browser will play a sound before the player has touched the page.
player.ambience("sfx_hall");
player.play(level.intro);
// The first gesture unlocks audio. Every control in the game is a pointer or a key, so
// binding it on the window catches whichever the player reaches for first.
addEventListener("pointerdown", () => player.unlock(), { capture: true });
addEventListener("keydown", () => player.unlock(), { capture: true });

// Seating state, in one place: how many guests are down, and whether dinner may be
// served. Serve is gated on a full seating, which is also what the level check assumes
// when it searches for a seating that works.
//
// The score is cleared the moment a guest moves again, so a number on screen always
// describes the chairs that are on screen right now rather than a seating the player
// has since undone.
const counter = document.querySelector("#seated");
const serveButton = document.querySelector("#serve");
const score = document.querySelector("#score");

function showSeated() {
  const seated = seating.state.seatedCount;
  counter.textContent = `Seated ${seated} / ${seating.guests.length}`;
  serveButton.disabled = seated !== seating.guests.length;
  score.hidden = true;
}
seating.state.onChange = showSeated;
showSeated();

// Serve dinner: score the seating against the level's rules, let every table say
// something, then put the peace score up.
//
// The score is shown *after* the reactions rather than instantly: the point of serving
// is watching the tables, and a number landing before anyone has spoken would make the
// reactions decoration. Full playout — tables one at a time with particles and why-lines
// over them — is day 5; today each table speaks in turn and then the score appears.
serveButton.disabled = true;
let serving = false;

// The prefix every clip for this level carries: "l01_meena_fight1" for level 1.
const CLIP_TAG = `l${String(level.id).padStart(2, "0")}`;

// What each guest at a table should say about it. A happy table gets one voice — four
// people all complimenting the same chair would be a chorus nobody asked for — while a
// broken table gets everyone, with the two who are actually in the grudge shouting.
//
// Fight clips exist for every guest, but only a `hates` rule puts two of them at each
// other's throats. Anything else at dinner (a split couple, a child away from a parent)
// is a grumble rather than a shouting match, so it reads as `annoyed`.
function reactionsFor(result, guestsAtTable) {
  if (result.ok) {
    const one = guestsAtTable[Math.floor(Math.random() * guestsAtTable.length)];
    return [{ guest: one, kind: "happy" }];
  }
  const byGuest = new Map();
  for (const rule of result.broken) {
    const mood = rule.type === "hates" ? "fight" : "annoyed";
    byGuest.set(rule.a, mood);
    byGuest.set(rule.b, mood);
  }
  for (const guest of guestsAtTable) if (!byGuest.has(guest)) byGuest.set(guest, "annoyed");
  return [...byGuest].map(([guest, kind]) => ({ guest, kind }));
}

// One table, in turn: its voices, one after another. `player.play` resolves when the
// line ends, so the next one waits for the last — one line at a time, as docs/03 says,
// without a timer counting seconds of audio nobody has measured.
async function reactTable(result, guestsAtTable) {
  for (const { guest, kind } of reactionsFor(result, guestsAtTable)) {
    // The picker is keyed by guest and mood, so Meena's two happy lines alternate rather
    // than one of them becoming her only line for the rest of the level.
    const line = player.pick(`${guest}:${kind}`, [
      `${CLIP_TAG}_${guest}_${kind}1`,
      `${CLIP_TAG}_${guest}_${kind}2`,
    ]);
    await player.play(line);
  }
  // A beat between tables, so two tables in a row do not run together as one sentence.
  await new Promise((resolve) => setTimeout(resolve, 400));
}

serveButton.addEventListener("click", () => {
  if (serving) return;
  serving = true;
  serveButton.disabled = true;

  const tables = seating.byTable();
  const results = evaluate(level.rules, tables);

  (async () => {
    for (let i = 0; i < results.length; i += 1) {
      await reactTable(results[i], tables[i]);
    }

    const rings = peaceScore(results);
    const broken = results.reduce((count, table) => count + table.broken.length, 0);

    // Rings, then the count they came from. Two rings with "1 rule broken" under it is
    // enough to see the scoring is real before the why-lines that explain it exist.
    score.innerHTML = "";
    score.append(`Peace ${"●".repeat(rings)}${"○".repeat(3 - rings)} — `);
    score.append(broken === 0 ? "no rules broken" : `${broken} rule${broken === 1 ? "" : "s"} broken`);
    score.hidden = false;
    serving = false;
    // Serving again is allowed: dinner is a thing you can watch as often as you like
    // while you work out which table is unhappy. Without this the button would stay dead
    // after the first playout and the score could never be re-read against a new seating.
    serveButton.disabled = false;
  })();
});

// The page pauses the game when its tab is hidden or its own menu is open.
og.onPause((paused) => { state.paused = paused; });
// The page's own mute button reaches the mixer: whatever is on screen goes quiet, and
// whatever comes after it does not start loud. The player read the platform's current
// mute state when it was built, so this only has to handle changes.
og.audio.onHostMute((muted) => player.setMuted(muted));

// Timer rather than Clock, which three.js deprecated in r183. Connecting it to the
// document gives a zero step while the tab is hidden, so a long absence does not land
// as one huge frame. It reads performance.now() itself: a requestAnimationFrame
// timestamp can predate the timer's own start and make the first step negative.
const timer = new THREE.Timer();
timer.connect(document);
let readySent = false;

function frame() {
  timer.update();
  if (!state.paused) seating.update(timer.getDelta(), timer.getElapsed());
  renderer.render(scene, camera);

  // Tell the page the first playable frame is on screen. It measures time to
  // playable from this, and stops showing its own loading state.
  if (!readySent) { readySent = true; og.ready(); }
  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
