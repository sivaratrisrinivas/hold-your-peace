import * as THREE from "three";
import { og } from "@opengamehq/sdk";
import manifest from "../opengame.json";
import { LEVELS, levelById, nextLevelId } from "./data/levels/index.js";
import { buildHall } from "./scene/hall.js";
import { createSeating } from "./game/seating.js";
import { evaluate, peaceScore } from "./game/rules.js";
import { createPlayer } from "./audio/player.js";
import { createGossip } from "./game/gossip.js";
import { createPlayout } from "./game/playout.js";
import { createScreens } from "./ui/screens.js";
import { characterById } from "./data/cast.js";
import {
  readProgress,
  writeProgress,
  recordResult,
  ringsFor,
  isUnlocked,
} from "./game/progress.js";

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

// The camera is fixed: it never moves or turns during play, which keeps dragging simple
// because a point under the mouse maps to the same spot on the floor every frame.
//
// The walls are `|x| = width/2` and `z = -depth/2`, so the hall's open side is at
// `z = +depth/2`. The camera stands out there and looks back and down into the room at
// about 39 degrees above the floor — shallow enough to see faces and chairs side-on,
// which seating decisions are read from, rather than a near-overhead plan view.
const cameraDirection = new THREE.Vector3(0, -0.63, -0.78).normalize();

// Everything about the level now being played, replaced wholesale by loadLevel. Held in
// one object rather than a scatter of consts because a level is a thing that is loaded,
// played and thrown away — the previous version of this file built its hall at module
// load, which is exactly what made a second level impossible.
let current = null; // { level, hall, seating, gossip, playout, dispose }
// The level-1 furniture the title card is shown over, until the first level replaces it.
// Kept separate from `current` because it is not a level: nothing is seated on it, no
// guest exists, and the HUD is not on screen. Null once loadLevel has disposed it.
let titleHall = null;

// The audio graph is built once and outlives every level: the platform's mute state, the
// unlocked AudioContext and the fetched clip buffers are all things a level should not
// throw away and re-fetch when the player picks the next one.
const player = createPlayer();

// --- the DOM the game talks to ----------------------------------------------
//
// Each of these is a small object with a method or two rather than a reference to an
// element: the gossip and playout modules say *what* to show and *where* it belongs in
// the world, and this file decides how that becomes a div. That seam is what lets those
// modules be tested with no document at all.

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
  // Cleared at the start of every level: the notebook is what you have learned *in this
  // level*, and a grudge heard two levels ago is not a fact about this seating.
  reset() {
    notebookList.replaceChildren();
    notebookEmpty.hidden = false;
  },
  add(entry) {
    const row = document.createElement("li");
    if (!entry.reliable) row.className = "unreliable";
    const mark = document.createElement("span");
    mark.className = "mark";
    mark.textContent = entry.mark;
    const names = [
      characterById.get(entry.a)?.name ?? entry.a,
      characterById.get(entry.b)?.name ?? entry.b,
    ];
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

const overlayElement = document.querySelector("#overlay");
const overlay = {
  add({ text, mood }) {
    const element = document.createElement("div");
    element.className = `why why-${mood}`;
    element.textContent = text;
    overlayElement.append(element);
    return element;
  },
  move(element, { x, y }) {
    element.style.display = "";
    element.style.left = `${x}px`;
    element.style.top = `${y}px`;
  },
  hide(element) {
    element.style.display = "none";
  },
  remove(element) {
    element.remove();
  },
  // Every why-line goes when a level does. They are absolutely-positioned children of a
  // fixed layer, so one left behind would hang over the next level's hall.
  clear() {
    overlayElement.replaceChildren();
  },
};

const counter = document.querySelector("#seated");
const serveButton = document.querySelector("#serve");
const score = document.querySelector("#score");
// #notebook is not looked up here: screens.js owns the level chrome, including the
// notebook's visibility. See the note in unloadLevel.

// --- progress ---------------------------------------------------------------

// localStorage is behind the readProgress/writeProgress pair, which swallow the ways it
// can fail (private mode, cookies blocked), so progress not saving never stops a level.
let progress = readProgress(localStorage);

const screens = createScreens({
  // Start goes to the level select, not into level 1. The select is where the game says
  // how it is played, and a returning player with eight levels open wants the list, not
  // level 1 again.
  onStart: () => showLevelSelect(),
  onPlay: (id) => loadLevel(id),
  onRetry: (id) => id !== null && loadLevel(id),
  onNext: (id) => loadLevel(id),
  onLevels: () => {
    unloadLevel();
    showLevelSelect();
  },
});

// The level list, with the rings earned so far. Every route back to it goes through here
// so the grid is always rebuilt from the progress that is current at that moment.
function showLevelSelect() {
  screens.showLevels(progress, LEVELS, isUnlocked, ringsFor);
}

// --- loading a level --------------------------------------------------------

function unloadLevel() {
  // The title card's furniture goes the first time any level loads, and stays gone: the
  // title is shown once at boot, so there is nothing to rebuild it for. Freed here rather
  // than in loadLevel so it cannot be forgotten by a caller added later — this runs
  // before the `!current` return below, which is exactly the state the title leaves.
  if (titleHall) { titleHall.dispose(); titleHall = null; }
  if (!current) return;
  // Listeners first: the seating's dispose removes the pointer handlers it added, and
  // without that every level played would leave another set on the window.
  current.seating.dispose();
  current.hall.dispose();
  current.playout.clear();
  overlay.clear();
  player.stop();
  player.ambience(null);
  subtitle.clear();
  // The notebook is not hidden here. It is level chrome, so screens.js shows and hides it
  // with the rest of the chrome when a panel goes up or a level starts — and having this
  // file make it invisible as well is what let it be left up over the results panel: two
  // owners meant the one that ran was the one that did not know about the panel.
  score.hidden = true;
  current = null;
}

function loadLevel(id) {
  const level = levelById.get(id);
  if (!level) return;

  unloadLevel();

  const hall = buildHall(scene, level.tables);
  const seating = createSeating(scene, hall.seats, level);
  const playout = createPlayout({
    level, player, hall, guests: seating.guests, overlay, camera,
  });
  const gossip = createGossip({ level, player, subtitle, notebook });

  seating.bind(camera);

  // Hover is the entry point: seating fires onHover exactly once per guest the pointer
  // enters, so one entry is one line. Moving off everyone stops the line and clears the
  // subtitle rather than letting a half-heard sentence hang.
  seating.state.onHover = (guest) => { gossip.hear(guest?.id ?? null); };

  // Seating state, in one place: how many guests are down, and whether dinner may be
  // served. Serve is gated on a full seating, which is also what the level check assumes
  // when it searches for a seating that works.
  //
  // The score is cleared the moment a guest moves again, so a number on screen always
  // describes the chairs that are on screen right now rather than a seating the player
  // has since undone.
  // The score belongs to one seating, so it goes when the seating does. Both callers of
  // this are the same rule: a guest moved, or a level loaded.
  seating.state.onChange = () => {
    const seated = seating.state.seatedCount;
    counter.textContent = `Seated ${seated} / ${seating.guests.length}`;
    serveButton.disabled = seated !== seating.guests.length;
    score.hidden = true;
    playout.clear();
  };

  notebook.reset();
  score.hidden = true;
  counter.textContent = `Seated 0 / ${seating.guests.length}`;
  serveButton.disabled = true;

  // The hall's own sound, and the host's first line — both for this level. `ambience` is
  // idempotent in the player: asking again for the loop already playing does not restart
  // it, so the room does not hiccup between levels.
  player.ambience("sfx_hall");
  player.play(level.intro);

  current = { level, hall, seating, playout, gossip };

  screens.showLevel(level);
  // The camera is framed from this hall's own extent, so a four-table level is framed as
  // wide as it needs and a two-table level is not lost in the middle of the frame.
  placeCamera(hall);
}

// --- the camera -------------------------------------------------------------

let cameraDistance = 1;

function placeCamera(hall) {
  cameraDistance = (hall.radius / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))) * 1.06;
  frameHall(hall);
}

function frameHall(hall) {
  camera.position.copy(hall.center).addScaledVector(cameraDirection, -cameraDistance);
  camera.lookAt(hall.center);
}

function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  // Whichever hall is on screen: the level being played, or the title card's furniture
  // before the first level has loaded. `cameraDistance` was set for that same hall by
  // placeCamera, so the two always describe one another.
  const hall = current?.hall ?? titleHall;
  if (!hall) return;
  // Portrait and very narrow windows shrink the horizontal field of view, so pull back
  // just far enough to keep the seating framed. A wider window is left alone.
  const needed = (hall.radius / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))) / camera.aspect;
  camera.position.copy(hall.center).addScaledVector(
    cameraDirection,
    -Math.max(cameraDistance, needed * 1.04)
  );
  camera.lookAt(hall.center);
}
addEventListener("resize", resize);

// A why-line is positioned in screen space, which the window can change under it. The
// camera is fixed and the tables do not move, so this only has to run when the window
// changes shape — not every frame.
addEventListener("resize", () => current?.playout.place());

// --- serving dinner ---------------------------------------------------------

let serving = false;

serveButton.addEventListener("click", async () => {
  if (serving || !current) return;
  serving = true;
  serveButton.disabled = true;

  const { level, playout, seating } = current;
  const tables = seating.byTable();
  const results = evaluate(level.rules, tables);
  const played = await playout.serve(results, tables);

  serving = false;
  // Serving again is allowed: dinner is a thing you can watch as often as you like while
  // you work out which table is unhappy. Without this the button would stay dead after the
  // first playout and the score could never be re-read against a new seating.
  serveButton.disabled = false;
  if (!current || current.level !== level) return;

  // A dinner the player interrupted by moving a guest comes back null, and gets no score:
  // the rings and why-lines for that seating have already been cleared, so a number here
  // would be the only thing on screen still describing chairs that have changed.
  if (!played) return;

  const earned = peaceScore(results);
  const broken = results.flatMap((table) => table.broken);

  // Progress is written before the results screen is shown, so the card the player is
  // about to go back to already shows the rings they just earned.
  progress = recordResult(progress, level.id, earned);
  writeProgress(localStorage, progress);

  score.innerHTML = "";
  score.append(`Peace ${"●".repeat(earned)}${"○".repeat(3 - earned)} — `);
  score.append(
    broken.length === 0
      ? "no rules broken"
      : `${broken.length} rule${broken.length === 1 ? "" : "s"} broken`
  );
  score.hidden = false;

  // The results panel follows the score after a beat, so the rings and the why-lines over
  // the tables are seen first and the panel does not cover the dinner it is reporting on.
  setTimeout(() => {
    if (!current || current.level !== level) return;
    // The panel repeats the rings, so the strip beneath it goes when it arrives. Both
    // showing at once left the old score showing through the panel's blurred backdrop —
    // the same number twice, one of them half-visible, which reads as a fault.
    score.hidden = true;
    // The cards over the tables go for the same reason: the panel's backdrop is
    // translucent, so a card left standing blends with it rather than being covered, and
    // its text reads as a grey smear across the score. The rings and the cross faces stay
    // — those are the hall still showing which tables went wrong, and they are what the
    // panel is reporting on.
    current.playout.lowerWhyLines();
    screens.showResults({
      level,
      rings: earned,
      broken,
      // Next goes to the level after this one in the list, not to the furthest unlocked:
      // a player replaying level 3 wants level 4, not the frontier they already reached.
      next: nextLevelId(level.id),
    });
  }, 900);
});

// --- platform wiring --------------------------------------------------------

const state = { paused: false };

// The page pauses the game when its tab is hidden or its own menu is open.
og.onPause((paused) => { state.paused = paused; });
// The page's own mute button reaches the mixer: whatever is on screen goes quiet, and
// whatever comes after it does not start loud. The player read the platform's current
// mute state when it was built, so this only has to handle changes.
og.audio.onHostMute((muted) => player.setMuted(muted));

// The first gesture unlocks audio. Every control in the game is a pointer or a key, so
// binding it on the window catches whichever the player reaches for first.
addEventListener("pointerdown", () => player.unlock(), { capture: true });
addEventListener("keydown", () => player.unlock(), { capture: true });

// Keyboard, per docs/02: R retry, N next, Esc back to the level list, Space replay the
// last line heard, M mute. Bound on the window and ignored while a level is not on
// screen, so a key press on the level select cannot start a dinner nobody can see.
addEventListener("keydown", (event) => {
  if (event.metaKey || event.ctrlKey || event.altKey) return;
  // M is a global mute and works on the level list too, since that is where a player
  // would reach for it before starting.
  if (event.key === "m" || event.key === "M") {
    player.setMuted(!player.muted);
    return;
  }
  const text = event.target;
  // A key press aimed at a focused button is the player using that button, not the game.
  // Without this, Space on a focused "Serve dinner" would replay a line *and* serve.
  if (text instanceof HTMLElement && text.tagName === "BUTTON") return;
  if (document.querySelector("#levels").hidden === false) return;
  if (!current) return;
  switch (event.key) {
    case "r": case "R": loadLevel(current.level.id); break;
    case "n": case "N": {
      const next = nextLevelId(current.level.id);
      if (next) loadLevel(next);
      break;
    }
    case " ": {
      // Space scrolls the page by default, and on a focused button it clicks it.
      event.preventDefault();
      current.gossip.replayLast();
      break;
    }
    case "Escape": {
      unloadLevel();
      showLevelSelect();
      break;
    }
    default: break;
  }
});

// --- the loop ---------------------------------------------------------------

// Timer rather than Clock, which three.js deprecated in r183. Connecting it to the
// document gives a zero step while the tab is hidden, so a long absence does not land
// as one huge frame. It reads performance.now() itself: a requestAnimationFrame
// timestamp can predate the timer's own start and make the first step negative.
const timer = new THREE.Timer();
timer.connect(document);
let readySent = false;

function frame() {
  timer.update();
  if (!state.paused && current) {
    current.seating.update(timer.getDelta(), timer.getElapsed());
  }
  renderer.render(scene, camera);

  // Tell the page the first playable frame is on screen. It measures time to
  // playable from this, and stops showing its own loading state.
  if (!readySent) { readySent = true; og.ready(); }
  requestAnimationFrame(frame);
}

// The boot: the title card, over the room it is inviting you into.
//
// The hall behind it is level 1 furniture, built and framed exactly as it is in play and
// then simply left unoccupied. A flat colour would be less to run, but the invitation is
// the game's whole pitch and a dark warm hall with marigolds lit behind a cream card says
// "Indian wedding" before a word is read — which is the one thing the first screen has to
// do. It costs one hall build at boot, and loadLevel disposes it the moment a level
// starts, so nothing is double-held.
//
// It is built here rather than inside showTitle because a level build is this file's job,
// not the screens': screens.js only decides which panel is on top (see its header).
titleHall = buildHall(scene, LEVELS[0].tables);
placeCamera(titleHall);

renderer.setSize(innerWidth, innerHeight, false);
camera.aspect = innerWidth / innerHeight;
camera.updateProjectionMatrix();
screens.showTitle();
requestAnimationFrame(frame);

// A hook for driving the game from outside: where each guest and chair is on screen, and
// which level is loaded. Nothing in the game reads this — it exists so that an automated
// check can drag a guest onto a chair and serve a dinner the way a player would, without
// guessing at screen coordinates or re-deriving three's projection and drifting from it.
//
// Deliberately narrow: it exposes positions and the loaded level's id, not the modules or
// the scene, so it cannot become an alternative way to reach game state.
window.__game = {
  get level() { return current?.level.id ?? null; },
  get guests() { return current?.seating.guests ?? []; },
  get seats() { return current?.hall.seats ?? []; },
  project(world) {
    const point = new THREE.Vector3(world.x, world.y, world.z).project(camera);
    return {
      x: (point.x * 0.5 + 0.5) * innerWidth,
      y: (-point.y * 0.5 + 0.5) * innerHeight,
    };
  },
};
