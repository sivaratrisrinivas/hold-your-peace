import * as THREE from "three";

// A guest: a rounded blob with a face, and the squash-and-stretch that makes it read as
// alive. There is no skeleton and no physics — the body is one sphere, the face is a few
// flat discs stuck to its front, and every change of shape is a scale animation.

const GUEST = {
  bodyRadius: 0.42,
  // Height the root starts at: standing in the queue. Queue, hover and seat heights all
  // live with the seating code, which is the only place that moves guests between them.
  queueY: 0.42, // standing: the sphere's bottom sits on the floor, so centre = radius
};

// The three expressions. Each is just a set of numbers for the same few parts — placing
// a face is moving discs and bars, adding an expression is adding a row of numbers.
const EXPRESSIONS = {
  calm: { eyeScale: 1, eyeX: 0.15, eyeY: 0.08, browAngle: 0, mouthArc: 0.06, mouthScaleY: 1 },
  happy: { eyeScale: 1, eyeX: 0.16, eyeY: 0.1, browAngle: -0.25, mouthArc: 0.18, mouthScaleY: 1.25 },
  angry: { eyeScale: 0.6, eyeX: 0.14, eyeY: 0.04, browAngle: 0.6, mouthArc: -0.14, mouthScaleY: 0.8 },
};

const FACE_COLOR = 0x3a2418;

// One set of geometries, shared by every guest. Fourteen guests on two geometries is one
// vertex buffer instead of fourteen.
let shared = null;
function sharedAssets() {
  if (shared) return shared;
  const bodyMaterials = new Map();
  shared = {
    body: new THREE.SphereGeometry(GUEST.bodyRadius, 20, 14),
    disc: new THREE.CircleGeometry(1, 16),
    bar: new THREE.BoxGeometry(1, 1, 1),
    // A half torus, lying on its back: a smile. Rolled over, a frown.
    mouth: new THREE.TorusGeometry(0.16, 0.032, 6, 16, Math.PI),
    faceMaterial: new THREE.MeshStandardMaterial({ color: FACE_COLOR, roughness: 0.6 }),
    bodyMaterial(color) {
      if (!bodyMaterials.has(color)) {
        bodyMaterials.set(
          color,
          new THREE.MeshStandardMaterial({ color, roughness: 0.55, emissive: color, emissiveIntensity: 0.04 })
        );
      }
      return bodyMaterials.get(color);
    },
  };
  return shared;
}

function makeMesh(geometry, material, { shadow = true } = {}) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = shadow;
  mesh.receiveShadow = shadow;
  return mesh;
}

// The face is stickers on a round head, so it is glued on rather than re-placed. Every
// part sits at its unsquashed depth on the body's surface, and the face group is then
// scaled by exactly the same factor as the body. That mapping is exact, not a fudge: a
// point on a sphere, scaled by S, lands on the sphere that S scaled — so a guest
// squeezed by a drop carries its face onto the new surface with no re-measuring.
function updateFace(blob) {
  const s = blob.squash;
  blob.face.scale.set(1 / Math.sqrt(s), s, 1 / Math.sqrt(s));
}

// Expression is a change of a few numbers on the same parts, never of geometry.
function setExpression(blob, name) {
  const pose = EXPRESSIONS[name];
  if (!pose || blob.expression === name) return;
  blob.expression = name;

  for (const [i, side] of [1, -1].entries()) {
    const eye = blob.eyes[i];
    eye.position.set(side * pose.eyeX, pose.eyeY, surfaceZ(side * pose.eyeX, pose.eyeY));
    eye.scale.set(0.055 * pose.eyeScale, 0.055 * pose.eyeScale, 1);

    const brow = blob.brows[i];
    const bx = side * (0.15 + pose.browAngle * 0.05);
    brow.position.set(bx, 0.19, surfaceZ(bx, 0.19));
    // Mirrored by `side`, so one `browAngle` slopes the pair as a pair: a negative angle
    // lifts both inner ends into the "\_/" of a pleased face, a positive one drops them
    // into the "/\" of a glare. The same angle on both bars unmirrored would lift one
    // inner end and lower the other, which reads as nothing at all.
    brow.rotation.z = side * pose.browAngle;
  }

  // The mouth's arc points up (a hump) by default, so 180° about x flips it into the cup
  // that reads as a smile. Measured, not assumed: a half-torus of arc PI has its midpoint
  // at y=+0.19 and its ends at y=0, which is a frown as drawn. `mouthArc` is positive for
  // a warm mouth and negative for a sour one, so positive is the half that needs flipping.
  const my = -0.14 + pose.mouthArc;
  blob.mouth.rotation.x = pose.mouthArc > 0 ? Math.PI : 0;
  blob.mouth.position.set(0, my, surfaceZ(0, my));
  blob.mouth.scale.set(1, pose.mouthScaleY, 1);
}

// Depth of the body's surface at a given height across its front, so a part rests on the
// head instead of floating clear of it or sinking inside. The body is a sphere of radius
// 0.42; a part past the silhouette has no surface, so it stops at the rim.
function surfaceZ(x, y) {
  const radius = GUEST.bodyRadius;
  const inside = 1 - (x / radius) ** 2 - (y / radius) ** 2;
  return radius * Math.sqrt(Math.max(0, inside)) + 0.02;
}

// Squash-and-stretch in one number: the body's vertical scale. Under 1 it is short and
// wide (squeezed), over 1 it is tall and thin (pulled). Doing the opposite on x and z
// keeps the volume roughly constant, which is what stops a squash reading as a glitch.
function setSquash(blob, squash) {
  const s = Math.max(0.3, squash);
  blob.squash = s;
  blob.body.scale.set(1 / Math.sqrt(s), s, 1 / Math.sqrt(s));
}

function easeOutQuad(t) {
  return 1 - (1 - t) * (1 - t);
}

function easeOutBack(t) {
  // Overshoots slightly past 1 then settles: the "snap" of something landing.
  const c = 1.9;
  const u = t - 1;
  return 1 + (c + 1) * u * u * u + c * u * u;
}

// One squash animation at a time, as a chain of steps. Each step names where to go and
// what to do when it gets there, so a pick-up can be squeeze → stretch → settle without
// a new animation system.
function runSquash(blob, steps) {
  blob.squashSteps = steps.length ? [...steps] : null;
  startNextSquash(blob);
}

function startNextSquash(blob) {
  const step = blob.squashSteps?.shift();
  if (!step) {
    blob.squashSteps = null;
    blob.squashAnim = null;
    return;
  }
  if (!blob.squashSteps.length) blob.squashSteps = null;
  blob.squashAnim = {
    from: blob.squash,
    to: step.to,
    duration: step.duration,
    elapsed: 0,
    ease: step.ease ?? easeOutQuad,
  };
}

function pickUp() {
  return [
    { to: 0.8, duration: 0.1 },
    { to: 1.18, duration: 0.18 },
    { to: 1, duration: 0.22, ease: easeOutBack },
  ];
}

function drop() {
  return [
    { to: 1.12, duration: 0.09 },
    { to: 0.72, duration: 0.1 },
    { to: 1, duration: 0.3, ease: easeOutBack },
  ];
}

// Body movement, kept apart from the squash so being lifted and sitting down never fight
// over one number. Only one move runs at a time; a new one takes over from where it is.
function moveTo(blob, position, duration, ease = easeOutQuad, onDone) {
  blob.baseY = position.y;
  blob.move = {
    from: blob.root.position.clone(),
    to: position.clone(),
    duration,
    elapsed: 0,
    ease,
    onDone,
  };
}

function updateMove(blob, dt) {
  const move = blob.move;
  if (!move) return;
  move.elapsed += dt;
  const t = Math.min(1, move.elapsed / move.duration);
  blob.root.position.lerpVectors(move.from, move.to, move.ease(t));
  if (t >= 1) {
    const done = move.onDone;
    blob.move = null;
    done?.();
  }
}

function updateSquash(blob, dt) {
  if (blob.squashAnim) {
    const anim = blob.squashAnim;
    anim.elapsed += dt;
    const t = Math.min(1, anim.elapsed / anim.duration);
    setSquash(blob, anim.from + (anim.to - anim.from) * anim.ease(t));
    if (t >= 1) blob.squashAnim = null;
    return;
  }
  if (blob.squashSteps) startNextSquash(blob);
}

export function createGuest(character) {
  const assets = sharedAssets();
  const root = new THREE.Group();
  root.position.y = GUEST.queueY;

  const body = makeMesh(assets.body, assets.bodyMaterial(character.color));
  root.add(body);

  // Everything is built facing +z, and a guest turned toward its table needs no sign
  // juggling: `rotation.y` is set on the root alone.
  const face = new THREE.Group();
  root.add(face);

  const eyes = [1, -1].map((side) => {
    const eye = makeMesh(assets.disc, assets.faceMaterial, { shadow: false });
    eye.position.set(side * 0.15, 0.08, 0);
    eye.scale.setScalar(0.055);
    face.add(eye);
    return eye;
  });

  const brows = [1, -1].map((side) => {
    const brow = makeMesh(assets.bar, assets.faceMaterial, { shadow: false });
    brow.scale.set(0.13, 0.03, 0.03);
    brow.position.set(side * 0.15, 0.19, 0.01);
    face.add(brow);
    return brow;
  });

  const mouth = makeMesh(assets.mouth, assets.faceMaterial, { shadow: false });
  face.add(mouth);

  const blob = {
    id: character.id,
    name: character.name,
    root,
    body,
    face,
    eyes,
    brows,
    mouth,
    expression: null, // null so the first setExpression always lays the parts out
    squash: 1,
    squashAnim: null,
    squashSteps: null,
    move: null,
    spin: null,
    seat: null, // the seat id this guest occupies, or null
    // The queue slot the guest returns to when it is not seated.
    home: new THREE.Vector3(),
    // The height the root would sit at with no bob and no animation, which is what the
    // idle bob is measured from.
    baseY: GUEST.queueY,
    // Where the root is drawn while held: dragged guests lift off the floor and hover
    // over whatever is under the mouse.
    held: false,
  };
  root.userData.guest = blob;

  setExpression(blob, "calm");
  return blob;
}

export function setGuestExpression(blob, name) {
  setExpression(blob, name);
}

export function pickUpGuest(blob) {
  blob.held = true;
  // A walk in flight would keep writing the root's position every frame and fight the
  // pointer, so picking a guest up cancels it. Anything queued on the walk is dropped.
  blob.move = null;
  blob.spin = null;
  runSquash(blob, pickUp());
}

export function dropGuest(blob) {
  blob.held = false;
  runSquash(blob, drop());
}

export function walkGuest(blob, position, duration = 0.45, onDone) {
  moveTo(blob, position, duration, easeOutQuad, onDone);
}

// A guest puffing up: a quick swell and a slower settle, run through the same squash
// machinery a pick-up uses. docs/02 asks for a puff on a fight, and squash is the only
// deformation this body has — there is no skeleton to inflate. The swell is deliberately
// centred on 1 rather than ending away from it, so a guest that puffs mid-fight is not
// left permanently fat when the dinner ends.
export function puffGuest(blob) {
  runSquash(blob, [
    { to: 1.28, duration: 0.14 },
    { to: 0.92, duration: 0.12 },
    { to: 1, duration: 0.4, ease: easeOutBack },
  ]);
}

// A quiet shake, for a table that is unhappy without anybody shouting about it: a split
// couple or a child away from a parent. Small and fast, and it returns to rest, so a
// guest that keeps it up for the whole dinner does not drift out of its chair.
export function wobbleGuest(blob) {
  runSquash(blob, [
    { to: 0.9, duration: 0.09 },
    { to: 1.07, duration: 0.1 },
    { to: 1, duration: 0.24, ease: easeOutBack },
  ]);
}

// Turning on the spot, the rotation half of moving somewhere. The shortest way round
// is used, so a guest never spins the long way through 350 degrees to face its table.
export function spinGuest(blob, yaw, duration = 0.3) {
  const from = blob.root.rotation.y;
  let delta = yaw - from;
  while (delta > Math.PI) delta -= Math.PI * 2;
  while (delta < -Math.PI) delta += Math.PI * 2;
  blob.spin = { from, delta, duration, elapsed: 0 };
}

function updateSpin(blob, dt) {
  const spin = blob.spin;
  if (!spin) return;
  spin.elapsed += dt;
  const t = Math.min(1, spin.elapsed / spin.duration);
  blob.root.rotation.y = spin.from + spin.delta * easeOutQuad(t);
  if (t >= 1) blob.spin = null;
}

export function updateGuest(blob, dt, time) {
  updateMove(blob, dt);
  updateSpin(blob, dt);
  updateSquash(blob, dt);
  updateFace(blob);
  // Seated guests hold still: bobbing on a chair would slide them off it.
  if (!blob.move && !blob.held && !blob.seat) {
    // Written, not added: adding the offset every frame would drift the guest upward
    // over time, since each frame's bob would sit on top of the last one's.
    blob.root.position.y = blob.baseY + Math.sin(time * 1.6 + bobPhase(blob.id)) * 0.02;
  }
}

// A small stable offset per id: a handful of multiplications, not a hash worth naming.
function bobPhase(id) {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) % 997;
  return h / 997 * Math.PI * 2;
}