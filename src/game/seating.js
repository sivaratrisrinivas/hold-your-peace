import * as THREE from "three";
import {
  createGuest,
  pickUpGuest,
  dropGuest,
  walkGuest,
  spinGuest,
  setGuestExpression,
  updateGuest,
} from "../scene/guest.js";
import { TABLE_DROP_RADIUS } from "../scene/hall.js";
import { characterById, queueSlot } from "../data/cast.js";

// Dragging guests onto seats. This decides everything the player can do to a guest:
// what can be picked up, what a held guest is over, and what happens on release.

// A guest's body centre when seated: the chair's seat surface (0.46 m pad + 0.035 of
// its thickness = 0.495) plus the body's own radius, so the blob rests on the chair
// rather than sinking through it. Standing is the same sum against the floor.
const SEAT_Y = 0.495 + 0.42;
const HOVER_Y = 1.5; // how high a held guest floats while being dragged
const QUEUE_Y = 0.42;

const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
// The drag plane. A fixed camera means one plane maps the mouse to a floor spot every
// frame, which is what makes dragging predictable without any camera maths.
const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const hitPoint = new THREE.Vector3();

// `level.guests` is the level's own cast, listed in its own file, so seating the right
// people for this level is a map over that list rather than a separate list to keep in
// step. A name in a level that has no character entry is a data bug, not a silent gap.
export function createSeating(scene, seats, level) {
  const guests = [];
  const seatById = new Map(seats.map((s) => [s.id, s]));

  level.guests.forEach((id, index) => {
    const character = characterById.get(id);
    if (!character) throw new Error(`level ${level.id} names an unknown guest: ${id}`);
    const guest = createGuest(character);
    const slot = queueSlot(index);
    guest.home.set(slot.x, QUEUE_Y, slot.z);
    guest.root.position.copy(guest.home);
    // A guest is built facing +z, so turning it to look along `facing` is one atan2.
    guest.root.rotation.y = Math.atan2(slot.facing[0], slot.facing[2]);
    // Kept so a guest turned toward its table can be turned back when it is unseated,
    // rather than walking home with its back to the room.
    guest.homeYaw = guest.root.rotation.y;
    scene.add(guest.root);
    guests.push(guest);
  });

  const state = {
    held: null, // the guest under the mouse button
    hovered: null, // the guest under the pointer when nothing is held
    hoveredSeat: null, // the seat a held guest is over, so it can light up
    dragPoint: new THREE.Vector3(),
    seatedCount: 0,
    onChange: null, // called with seatedCount after every seat or unseat
    onHover: null, // called with the guest the pointer has just entered, or null
  };

  // Set once main.js knows its camera. Input cannot be handled before then.
  let camera = null;
  // The teardown bind() installs, so dispose() can take this level's pointer handlers
  // off the window when the level is left.
  let removeListeners = null;
  // Last known pointer position, so hover can be recomputed on release without waiting
  // for the mouse to move again.
  const lastPointer = { x: 0, y: 0 };

  function setPointer(event) {
    lastPointer.x = event.clientX;
    lastPointer.y = event.clientY;
    // NDC: x and y in -1..1 with y up, which is what three's raycaster expects.
    pointer.set((event.clientX / innerWidth) * 2 - 1, -(event.clientY / innerHeight) * 2 + 1);
    raycaster.setFromCamera(pointer, camera);
  }

  // Re-read what is under the pointer and put the faces in the right state. Without
  // this a guest dropped right in front of the player would keep the smile it had when
  // it was picked up, because nothing else sets a face until the mouse moves.
  function refreshHover() {
    // Called before the next render, so world matrices still describe where guests were
    // last drawn. Refresh them or the pick would read the previous frame's positions.
    scene.updateMatrixWorld(true);
    setPointer({ clientX: lastPointer.x, clientY: lastPointer.y });
    applyHover();
  }

  // The one place hover is decided: what is under the pointer, then the faces to match.
  // `state.hovered` is what the outside world reads — a gossip line is played from it —
  // so it is set here rather than by the caller, and a change is reported once: hovering
  // the same guest across ten mouse moves must not play its line ten times.
  function applyHover() {
    const hovered = pickGuest();
    const changed = hovered !== state.hovered;
    state.hovered = hovered;
    for (const guest of guests) {
      setGuestExpression(guest, guest === hovered ? "happy" : "calm");
    }
    if (changed) state.onHover?.(hovered);
  }

  function pickGuest() {
    const hit = raycaster.intersectObjects(guests.map((g) => g.body), false)[0];
    return hit ? hit.object.parent.userData.guest : null;
  }

  function pointerOnFloor() {
    return raycaster.ray.intersectPlane(floorPlane, hitPoint) ? hitPoint : null;
  }

  // The seat the floor point belongs to, if any: nearest within the drop radius.
  function seatOver(point) {
    let best = null;
    let bestDistance = Infinity;
    for (const seat of seats) {
      const d = Math.hypot(seat.x - point.x, seat.z - point.z);
      if (d < TABLE_DROP_RADIUS && d < bestDistance) {
        best = seat;
        bestDistance = d;
      }
    }
    return best;
  }

  function seatIn(guest, seat) {
    if (guest.seat) seatById.get(guest.seat).occupant = null;
    guest.seat = seat.id;
    seat.occupant = guest;
    walkGuest(guest, new THREE.Vector3(seat.x, SEAT_Y, seat.z), 0.35, () => {
      // Face the table. The seat's `facing` points outward from the table, so the
      // guest's face (+z) is turned 180° off it: back to the wall, eyes on the table.
      spinGuest(guest, Math.atan2(-seat.facing.x, -seat.facing.z));
      setGuestExpression(guest, "calm");
    });
    state.seatedCount += 1;
  }

  // Back to the queue: walk there and turn around on the way, so the guest arrives
  // facing the room instead of standing with its back to the player.
  function walkHome(guest) {
    walkGuest(guest, guest.home, 0.4, () => spinGuest(guest, guest.homeYaw));
  }

  function unseat(guest) {
    if (!guest.seat) return;
    seatById.get(guest.seat).occupant = null;
    guest.seat = null;
    state.seatedCount -= 1;
  }

  function bind(cam) {
    camera = cam;

    // Named rather than inline so they can be removed again. A level is loaded by calling
    // bind on a fresh seating, and if the old seating's listeners were left on the window
    // every drag would fire once per level ever played — a guest picked up four times on
    // the fourth level. `dispose` is what stops that, and main.js calls it when a level
    // is left.
    const onMove = (event) => {
      setPointer(event);

      if (state.held) {
        const point = pointerOnFloor();
        if (point) {
          state.dragPoint.copy(point);
          // Held guests lift off the floor so they clear the furniture they pass over.
          state.held.root.position.set(point.x, HOVER_Y, point.z);
          state.hoveredSeat = seatOver(point);
        }
        return;
      }

      applyHover();
    };

    const onDown = (event) => {
      if (event.button !== 0 || !camera) return;
      // Only the scene takes part. The button is the one element over the canvas, and a
      // click on it bubbles to here — picking a guest up behind it would drag a chair's
      // occupant out from under a press that was meant to serve dinner.
      if (!(event.target instanceof HTMLCanvasElement)) return;
      setPointer(event);
      const guest = pickGuest();
      if (!guest) return;
      // Guests move freely until dinner, so a seated one is pickable too — and lifting
      // it empties its chair rather than leaving it half booked.
      unseat(guest);
      state.held = guest;
      state.hoveredSeat = null;
      pickUpGuest(guest);
      // Keep the drag alive if the mouse leaves the window: without capture, releasing
      // outside the page fires no pointerup here and the guest stays held forever.
      event.target?.setPointerCapture?.(event.pointerId);
      const point = pointerOnFloor();
      if (point) state.dragPoint.copy(point);
    };

    // pointercancel is the same ending as pointerup — a touch gesture stealing the
    // pointer, or the page losing it — and must not leave a guest stuck in mid-air.
    const release = () => {
      if (!state.held) return;
      const guest = state.held;
      state.held = null;
      dropGuest(guest);

      const seat = seatOver(state.dragPoint);
      if (seat && seat.occupant && seat.occupant !== guest) {
        // Dropped on an occupied chair: the new arrival takes it and the one already
        // sitting there goes back to the queue. A whole swap (A to B's chair, B to A's)
        // is the later, neater version of this.
        const displaced = seat.occupant;
        unseat(displaced);
        walkHome(displaced);
      }

      if (seat && !seat.occupant) {
        seatIn(guest, seat);
      } else {
        // Over open floor, or over a chair still held by someone: back to the queue.
        unseat(guest);
        walkHome(guest);
      }
      state.hoveredSeat = null;
      refreshHover();
      state.onChange?.(state.seatedCount);
    };

    addEventListener("pointermove", onMove);
    addEventListener("pointerdown", onDown);
    addEventListener("pointerup", release);
    addEventListener("pointercancel", release);

    // Stored rather than returned and forgotten: `dispose` on the way out is the same
    // function, so main.js can tear a level down without holding what `bind` gave back.
    removeListeners = function dispose() {
      removeEventListener("pointermove", onMove);
      removeEventListener("pointerdown", onDown);
      removeEventListener("pointerup", release);
      removeEventListener("pointercancel", release);
      // Anything mid-drag is put down first: a guest left `held` keeps its root lifted
      // and would still be following a pointer that no longer belongs to this level.
      if (state.held) {
        state.held.held = false;
        state.held = null;
      }
      for (const guest of guests) scene.remove(guest.root);
    };
    return removeListeners;
  }

  // A level's guests and their pointer handlers, given back. Called when a level is left;
  // without it every level played would leave another set of listeners on the window.
  function dispose() {
    removeListeners?.();
    removeListeners = null;
  }

  function update(dt, time) {
    for (const guest of guests) updateGuest(guest, dt, time);
  }

  // The chairs collapsed into the shape rules.js wants: one array of guest ids per
  // table, indexed the same way `seat.table` indexes them, empty chairs left out. The
  // order inside a table cannot matter — no rule cares who is on whose left — so the
  // chairs are simply walked in seat order. This is the whole bridge between dragging
  // and scoring: seating knows chairs, rules know tables, this converts.
  function byTable() {
    const tables = level.tables.map(() => []); // one array per table, not per chair
    for (const seat of seats) {
      if (seat.occupant) tables[seat.table].push(seat.occupant.id);
    }
    return tables;
  }

  return { guests, seats, state, bind, update, byTable, dispose };
}