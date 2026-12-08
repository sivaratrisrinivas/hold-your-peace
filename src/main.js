import * as THREE from "three";
import { og } from "@opengamehq/sdk";
import manifest from "../opengame.json";

// The platform handshake. Outside OpenGame this resolves straight away with a local
// mock, so `npm run dev` works with no account. Passing the manifest lets the mock's
// leaderboards read the boards declared in opengame.json.
await og.init({ manifest });

const canvas = document.querySelector("#game");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0a0a0b);

const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 100);
camera.position.set(0, 18, 16);
camera.lookAt(0, 0, 0);

// Resizing the window must resize the drawing buffer and the camera together, or the
// picture stretches. Done on day 1 so nothing built later has to think about it.
function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener("resize", resize);
resize();

const state = { paused: false };

// The page pauses the game when its tab is hidden or its own menu is open.
og.onPause((paused) => { state.paused = paused; });
// The page's mute button. This starter has no audio; wire it to your mixer.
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
  renderer.render(scene, camera);

  // Tell the page the first playable frame is on screen. It measures time to
  // playable from this, and stops showing its own loading state.
  if (!readySent) { readySent = true; og.ready(); }
  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
