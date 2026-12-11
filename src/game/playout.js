// Dinner: the payoff. The seating has been scored (rules.js), and this is the part the
// player watches — every table taking its turn, saying what it thinks of the chairs it
// got, and an unhappy table saying *why* in one line over it.
//
// Two halves, kept apart on purpose:
//
//   planReactions / whyText   pure. Who speaks about a table and what the why-line says,
//                             given a table's verdict. Unit-tested with no renderer.
//   createPlayout             the show. Faces, puffs, the floor ring, the audio, the beat
//                             between tables, and projecting a why-line onto the screen.
//
// The why-line is the readability safety net (docs/02). A judge who has been playing for
// ninety seconds and seats a grudge at one table must be able to learn *why* that table
// blew up without having heard the gossip line that warned them — otherwise the game
// teaches nothing and the score is a number with no cause.

import * as THREE from "three";
import { setGuestExpression, puffGuest, wobbleGuest } from "../scene/guest.js";

// The dinner's clock, in seconds.
//
// docs/02 says tables react "about 1.5 s each". That is a floor, not a cap: a table's turn
// cannot be shorter than this, so even a table whose one speaker has a 1.2-second line still
// reads as *this table's* turn rather than a flicker. A table where a grudge actually broke
// plays several voices and runs longer than 1.5 s, and cutting them off mid-sentence to hit
// a number would lose the fight — which is the thing the player is here to watch.
//
// Injectable rather than fixed: a test that had to sit through a real 1.5 seconds per table
// would be slow and flaky, and the *mechanism* (tables one at a time, a line after the
// voices) is what is worth pinning down. Exported so the numbers that actually ship can be
// asserted, rather than living only in a comment a later edit could contradict.
export const TIMING = {
  tableMin: 1.5,
  betweenTables: 0.25,
  // How long a why-line stays up on its own before the next table starts. Long enough to
  // read a 12-word sentence at a glance. The line is not taken down afterwards — it stands
  // for the rest of the dinner, so the score at the end is read against the reasons still
  // hanging over the tables that went wrong.
  whyHold: 1.2,
};
// How high above a table its why-line floats. Above the tablecloth and the heads of the
// guests seated round it, so the line never covers the people it is explaining.
//
// The anchor is in world space, but the card is drawn in screen space, and a guest on the
// near side of a table sits between the two: measured in the browser, 1.75 m left the card
// grazing the head of a guest at the front of a table in a narrow window. 2.15 m clears
// them at both window shapes the game was checked at.
const WHY_HEIGHT = 2.15;

// What each guest at a table should say about it.
//
// A happy table gets one voice, not four: four people all complimenting the same chair is
// a chorus nobody asked for, and one happy line reads as a settled table just as well.
// A broken table gets everyone, so the table sounds like it is falling apart rather than
// like one person complaining — but the two guests the rule actually names are the ones
// who get the fight lines. That distinction is the readability: the shouting comes from
// the pair in the grudge, so the audio alone points at who the problem is.
//
// Fight clips exist for every guest, but only a `hates` rule puts two of them at each
// other's throats. Anything else at dinner — a couple split across tables, a child away
// from a parent — is a grumble rather than a shouting match, so it reads as `annoyed`.
export function planReactions(result, guestsAtTable, random = Math.random) {
  if (result.ok) {
    const one = guestsAtTable[Math.floor(random() * guestsAtTable.length)];
    return one ? [{ guest: one, kind: "happy" }] : [];
  }

  // `at` matters: a split couple's rule names two guests who are at *different* tables, and
  // the half of the pair sitting elsewhere must not be made to speak about this one. Only
  // the guests actually at this table get a line — the rule is reported on `a`'s table, so
  // `b` is often somewhere else entirely.
  const at = new Set(guestsAtTable);
  const byGuest = new Map();
  for (const rule of result.broken) {
    const mood = rule.type === "hates" ? "fight" : "annoyed";
    if (at.has(rule.a)) byGuest.set(rule.a, mood);
    if (at.has(rule.b)) byGuest.set(rule.b, mood);
  }
  for (const guest of guestsAtTable) if (!byGuest.has(guest)) byGuest.set(guest, "annoyed");
  return [...byGuest].map(([guest, kind]) => ({ guest, kind }));
}

// The one short line over an unhappy table. A rule carries its own `why` (docs/02 puts it
// on the rule rather than on the gossip that reveals it, because the same line is shown
// however the player came to learn the rule), so this joins them — usually one sentence.
// Happy tables get nothing: a why-line on a table that went fine would be noise, and the
// absence of a line is itself the signal that this table was all right.
export function whyText(result) {
  if (!result || result.ok || !result.broken.length) return null;
  return result.broken.map((rule) => rule.why).join(" ");
}

export function createPlayout({ level, player, hall, guests, overlay, camera, timing = TIMING }) {
  // Reactions are keyed by the character, not by the level: "react_meena_fight1", not
  // "l01_meena_fight1".
  //
  // A winge about a chair is the same sentence in any hall. Making it per-level meant
  // every one of the twelve levels re-recorded six lines for every guest in it — 300
  // clips saying "Good spot, this one" over and over — at about a third of the whole
  // audio budget, for something no player can hear the difference in, because nobody
  // holds two levels' chair-complaints side by side. Per character, each guest has six
  // reaction lines for the whole game, and the ones generated for level 1 already exist,
  // so the reuse costs nothing.
  //
  // The gossip line stays level-specific (it reveals that level's rules), and so does the
  // host's intro. Only the reactions are shared.
  const blobById = new Map(guests.map((blob) => [blob.id, blob]));

  // The why-lines currently standing, with the table each belongs to, so they can be
  // re-projected onto the screen whenever the window resizes.
  const standing = []; // { table, element }
  let running = false;
  // Bumped whenever the seating changes under a dinner that is already running. A dinner
  // reads this when it starts and checks it as it goes; if it has moved, the dinner is
  // void and stops. Without this, dragging a guest mid-dinner leaves the room describing
  // the seating that was there a moment ago — a why-line accusing someone who has since
  // moved to another table, which is worse than showing nothing.
  let generation = 0;

  function wait(seconds) {
    return new Promise((resolve) => setTimeout(resolve, seconds * 1000));
  }

  // Put one guest in the mood their line is in, and let their body show it. The face is
  // the day-1 expression set; the puff and the wobble are the only deformation this body
  // has, and they differ so that a fight and a grumble do not look the same from across
  // the hall.
  function setMood(blob, kind) {
    if (!blob) return;
    setGuestExpression(blob, kind === "happy" ? "happy" : "angry");
    if (kind === "fight") puffGuest(blob);
    else if (kind === "annoyed") wobbleGuest(blob);
  }

  // One table's turn: its floor ring lights, its guests speak in order, and an unhappy
  // table gets its why-line once they have finished.
  //
  // `mine` is the dinner this table belongs to. Every await is a chance for the player to
  // drag a guest, so the generation is re-read after each one: a table that has been
  // invalidated stops where it is rather than speaking for a seating that has changed.
  async function reactTable(result, tableIndex, guestsAtTable, mine) {
    hall.mark(tableIndex, result.ok ? "happy" : "angry");

    const started = performance.now();
    const mood = result.ok ? "happy" : "angry";

    const who = planReactions(result, guestsAtTable);
    for (const { guest, kind } of who) {
      if (mine !== generation) return;
      // Face and body change as this guest's line starts, not before: a fight that
      // escalates guest by guest reads as an argument building, where four faces already
      // angry before anyone speaks reads as a static picture of one.
      setMood(blobById.get(guest), kind);
      // The picker is keyed by guest and mood, so a guest with two lines for a mood
      // alternates them rather than repeating one all dinner.
      const line = player.pick(`${guest}:${kind}`, [
        `react_${guest}_${kind}1`,
        `react_${guest}_${kind}2`,
      ]);
      // A chime on a happy table and a crash on a bad one, under the first voice. docs/02
      // asks for the fight to be a fight; the plate is what makes it one with the sound
      // down, which is how a lot of people will meet this game.
      if (kind === "happy" && who.length === 1) player.effect("sfx_chime");
      if (kind === "fight") player.effect("sfx_crash");
      await player.play(line);
    }

    // Hold the floor for the rest of the minimum. A table that spoke for longer than
    // `tableMin` is already over it and passes straight through — the subtraction is
    // clamped at zero rather than allowed to go negative, which would sleep backwards.
    const spoken = (performance.now() - started) / 1000;
    await wait(Math.max(0, timing.tableMin - spoken));
    if (mine !== generation) return;

    const why = whyText(result);
    if (why) {
      showWhy(tableIndex, why, mood);
      await wait(timing.whyHold);
    }
  }

  function showWhy(tableIndex, text, mood) {
    const table = hall.tables[tableIndex];
    if (!table || !overlay) return;
    // The overlay owns its own elements: the playout says *what* to show and *where* it
    // belongs in the world, and the overlay is the thing that knows about the DOM. That
    // split is what lets this file run in a test with no document at all.
    const element = overlay.add({ text, mood });
    standing.push({ table, element });
    place();
  }

  // Project every standing why-line from its table's place in the world onto the screen.
  //
  // This runs on every resize and after every line appears, rather than every frame: the
  // camera is fixed and the tables never move, so the only thing that can change where a
  // line belongs is the window changing shape. A per-frame update would be a projection
  // per line per frame for a position that is constant between resizes.
  function place() {
    if (!camera) return;
    for (const { table, element } of standing) {
      const point = new THREE.Vector3(table.x, WHY_HEIGHT, table.z).project(camera);
      // z outside -1..1 means the point is behind the camera or past its far plane, which
      // would put the line somewhere nonsense; hide it instead of drawing it mirrored.
      if (point.z < -1 || point.z > 1) { overlay.hide(element); continue; }
      overlay.move(element, {
        x: (point.x * 0.5 + 0.5) * innerWidth,
        y: (-point.y * 0.5 + 0.5) * innerHeight,
      });
    }
  }

  // Take the why-lines down without disturbing anything else. The results panel is
  // translucent, so a card left standing behind it blends with it rather than being
  // covered, and its text reads as a grey smear across the score.
  //
  // Separate from clear() on purpose: clear() also puts the floor rings out and every face
  // back to calm, which is right when the seating changes — those marks describe chairs
  // that are no longer there — but wrong here, because a finished dinner is exactly the
  // state the player is being asked to read. The rings and the cross faces are the hall
  // still saying which tables went wrong; only the cards leave, because the results panel
  // says the same thing in words.
  function lowerWhyLines() {
    for (const { element } of standing) overlay?.remove(element);
    standing.length = 0;
  }

  // Take every why-line down and forget it. Called when the seating changes: a why-line
  // explains the chairs that were on the table when dinner was served, so leaving one up
  // over a table the player has since rearranged would be explaining a seating that is no
  // longer there.
  //
  // Bumping the generation is what makes this reach a dinner that is already running: it
  // is the signal every step of a dinner checks before it speaks, marks or writes. Serving
  // also calls this, so starting a dinner voids any previous one before the new one runs.
  function clear() {
    generation += 1;
    for (const { element } of standing) overlay?.remove(element);
    standing.length = 0;
    hall.clearMarks();
    // Every guest back to its resting face. The puffs and wobbles settle on their own, so
    // the faces are the only thing that would otherwise be left cross.
    for (const blob of guests) setGuestExpression(blob, "calm");
  }

  // Serve dinner: score the seating, then let every table take its turn, then hand the
  // score back. The caller shows it — this returns the verdict rather than drawing the
  // peace score, because the score is a results-screen concern and the playout is a
  // performance.
  //
  // Returns null if dinner is already being served: the button is the only way in, and
  // double-clicking it must not run two dinners over the top of each other. A dinner that
  // is abandoned part-way (the player moved a guest) also returns null, so the caller knows
  // not to put a score up for a seating it has already lost.
  async function serve(results, seatingByTable) {
    if (running) return null;
    running = true;
    clear();
    const mine = generation;
    try {
      for (let index = 0; index < results.length; index += 1) {
        await reactTable(results[index], index, seatingByTable[index], mine);
        // A seating change mid-dinner voids the rest: the remaining tables' verdicts
        // describe chairs nobody is sitting in any more.
        if (mine !== generation) return null;
        if (index < results.length - 1) await wait(timing.betweenTables);
      }
    } finally {
      running = false;
    }
    return mine === generation ? results : null;
  }

  return { serve, clear, lowerWhyLines, place, get running() { return running; } };
}
