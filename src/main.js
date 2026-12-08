import * as THREE from "three";
import { og } from "@opengamehq/sdk";
import manifest from "../opengame.json";
import level1 from "./data/levels/01.json";
import { buildHall } from "./scene/hall.js";
import { createSeating } from "./game/seating.js";
import { evaluate, peaceScore } from "./game/rules.js";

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

// Serve dinner: score the seating against the level's rules and put the peace score up.
// This is the whole loop closed — drag, drop, serve, score. There is no playout yet:
// tables do not react one at a time, no one shouts, and the why-lines are not placed
// over the table. Those are the next day's work; today a number on screen is the bar.
serveButton.addEventListener("click", () => {
  const results = evaluate(level.rules, seating.byTable());
  const rings = peaceScore(results);
  const broken = results.reduce((count, table) => count + table.broken.length, 0);

  // Rings, then the count they came from. Two rings with "1 rule broken" under it is
  // enough to see the scoring is real before the reactions that will explain it exist.
  score.innerHTML = "";
  score.append(`Peace ${"●".repeat(rings)}${"○".repeat(3 - rings)} — `);
  score.append(broken === 0 ? "no rules broken" : `${broken} rule${broken === 1 ? "" : "s"} broken`);
  score.hidden = false;
});

// The page pauses the game when its tab is hidden or its own menu is open.
og.onPause((paused) => { state.paused = paused; });
// The page's mute button. There is no audio yet; wire it to the mixer when it lands.
og.audio.onHostMute(() => {});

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
