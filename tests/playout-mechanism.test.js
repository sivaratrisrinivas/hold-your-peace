import test from "node:test";
import assert from "node:assert/strict";
import { createPlayout, TIMING } from "../src/game/playout.js";
import { createGuest } from "../src/scene/guest.js";

// The playout's mechanism, driven with a stub player and a stub hall.
//
// The pure halves of dinner (who speaks, what the why-line says) are covered in
// playout.test.js. This file is about the *shape in time* of a dinner: that tables take
// their turn one at a time, that a table's voices come in order and finish before the next
// table starts, that a why-line appears only over an unhappy table and only after its
// voices, and that a second dinner cannot start on top of the first.
//
// It runs with no audio and no renderer on purpose. Measuring a dinner through a real
// AudioContext is unreliable — a busy main thread delays `onended`, so a 1.84 s clip can
// appear to take 3.5 s — whereas the ordering and sequencing this file is about are exact,
// and a stub records them exactly.

const level = {
  id: 1,
  tables: [{ id: "t1" }, { id: "t2" }],
  rules: [
    { type: "hates", a: "meena", b: "lata", oneWay: false, why: "the property case" },
    { type: "loves", a: "ravi", b: "priya", why: "the honeymooners" },
  ],
};

// A player that records what was asked of it and waits to be told when a line ends.
// `play` does not resolve on its own: a test that forgets to release a line hangs visibly
// rather than passing by accident on a promise that settled itself.
function stubPlayer() {
  const events = [];
  let release = null;
  return {
    events,
    play(id) {
      events.push({ what: "play", id });
      return new Promise((resolve) => {
        release = () => { events.push({ what: "end", id }); resolve(true); };
      });
    },
    effect(id) { events.push({ what: "effect", id }); },
    pick: (key, variants) => variants[0],
    get playing() { return release !== null; },
    finish() {
      const r = release;
      release = null;
      assert.ok(r, "no line is playing to finish");
      r();
    },
  };
}

function stubHall() {
  const marks = [];
  return {
    marks,
    tables: level.tables.map((t, i) => ({ ...t, index: i, x: i * 8 - 4, z: -1.4 })),
    mark(index, mood) { marks.push({ index, mood }); },
    clearMarks() { marks.push({ what: "clear" }); },
  };
}

// A stand-in for main.js's overlay: it makes plain objects where that makes divs, and
// records what it was asked to show, where and when. The playout never touches the DOM
// itself, which is exactly why this file can run in node.
function stubOverlay() {
  const lines = [];
  const removed = [];
  return {
    lines,
    removed,
    add({ text, mood }) {
      const element = { text, className: `why why-${mood}`, style: {} };
      lines.push(element);
      return element;
    },
    move(element, { x, y }) { element.style.left = `${x}px`; element.style.top = `${y}px`; },
    hide(element) { element.style.display = "none"; },
    remove(element) { removed.push(element); },
    get text() { return lines.map((l) => l.textContent ?? l.text); },
  };
}

// Milliseconds, not the shipped seconds. The mechanism under test is the ordering, and
// sitting through a real 1.5 s per table would make this file slow and flaky for no extra
// coverage. `DEFAULT_TIMING` below pins the numbers that actually ship.
const FAST = { tableMin: 0.02, betweenTables: 0.005, whyHold: 0.02 };

// A camera-less build: with no camera, `place()` returns early, so the sequencing is
// exercised without needing a renderer or a DOM.
function build(timing = FAST) {
  const player = stubPlayer();
  const hall = stubHall();
  const overlay = stubOverlay();
  const guests = ["meena", "lata", "ravi", "priya"].map((id) =>
    createGuest({ id, name: id, color: "#ffffff" })
  );
  const playout = createPlayout({ level, player, hall, guests, overlay, camera: null, timing });
  return { player, hall, overlay, playout };
}

// Dinner runs on real timers. Start it, then release each line as it begins until the
// serve promise settles. The guard bound means a playout that never finishes fails the
// test by leaving it hanging rather than looping forever.
async function serveAndDrive(playout, player, results, tables) {
  let settled = false;
  const done = playout.serve(results, tables).then((r) => { settled = true; return r; });
  for (let guard = 0; !settled && guard < 400; guard += 1) {
    if (player.playing) player.finish();
    await new Promise((r) => setTimeout(r, 2));
  }
  assert.ok(settled, "dinner never finished");
  return done;
}

const plays = (player) => player.events.filter((e) => e.what === "play").map((e) => e.id);
const okTable = (table = 0) => ({ table, ok: true, broken: [] });
const badTable = (broken, table = 0) => ({ table, ok: false, broken });

test("tables take their turn one at a time, in order", async () => {
  const { player, hall, playout } = build();

  // Table 1 is unhappy (the grudge), table 2 is fine.
  const results = [badTable([level.rules[0]]), okTable(1)];
  const tables = [["meena", "lata"], ["ravi", "priya"]];
  await serveAndDrive(playout, player, results, tables);

  // Every clip of table 1 comes before any clip of table 2: the tables are not
  // interleaved, which is the "one at a time" the spec asks for.
  const ids = plays(player);
  const firstSecondTable = ids.findIndex((id) => id.includes("ravi") || id.includes("priya"));
  const lastFirstTable = ids.map((id, i) => (/meena|lata/.test(id) ? i : -1)).reduce((a, b) => Math.max(a, b), -1);
  assert.ok(
    firstSecondTable > lastFirstTable,
    `table 2 started before table 1 finished: ${ids.join(", ")}`
  );

  // And the hall was pointed at table 0 before table 1, with the right mood each time.
  const marks = hall.marks.filter((m) => m.mood);
  assert.deepEqual(marks.map((m) => m.index), [0, 1]);
  assert.equal(marks[0].mood, "angry", "a broken table is marked angry");
  assert.equal(marks[1].mood, "happy", "a clean table is marked happy");
});

test("the two guests in the grudge are the ones who fight", async () => {
  const { player, playout } = build();

  await serveAndDrive(playout, player, [badTable([level.rules[0]])], [["meena", "lata"]]);

  assert.deepEqual(plays(player), ["react_meena_fight1", "react_lata_fight1"]);
  // A plate crash under the fight, so the table reads as a fight with the sound down too.
  assert.ok(player.events.some((e) => e.what === "effect" && e.id === "sfx_crash"));
});

test("a happy table chimes rather than crashes", async () => {
  const { player, playout } = build();

  await serveAndDrive(playout, player, [okTable()], [["ravi", "priya"]]);

  assert.ok(player.events.some((e) => e.what === "effect" && e.id === "sfx_chime"));
  assert.ok(!player.events.some((e) => e.what === "effect" && e.id === "sfx_crash"));
});

test("one voice at a time: every line ends before the next begins", async () => {
  const { player, playout } = build();

  await serveAndDrive(playout, player, [badTable([level.rules[0]])], [["meena", "lata"]]);

  // play, end, play, end — never two plays in a row. One line at a time is docs/03's rule,
  // and it is why `play` resolves on the audio ending rather than on a timer.
  const shape = player.events.filter((e) => e.what === "play" || e.what === "end").map((e) => e.what);
  assert.deepEqual(shape, ["play", "end", "play", "end"]);
});

test("a why-line appears over an unhappy table, after its voices have stopped", async () => {
  const { player, overlay, playout } = build();

  await serveAndDrive(playout, player, [badTable([level.rules[0]])], [["meena", "lata"]]);

  assert.deepEqual(overlay.text, ["the property case"]);
  assert.equal(overlay.lines[0].className, "why why-angry");
  // It came after the speaking, not during: two voices played, and the line was appended
  // only once the voice loop had finished.
  assert.equal(plays(player).length, 2);
  assert.equal(player.playing, false, "the line went up with nothing still speaking");
});

test("a clean table gets no why-line", async () => {
  const { player, overlay, playout } = build();

  await serveAndDrive(playout, player, [okTable()], [["ravi", "priya"]]);

  // No line is the signal that a table was fine; a line saying so would be noise.
  assert.deepEqual(overlay.text, []);
});

test("clear() takes the lines down and tells the hall to forget its marks", async () => {
  const { player, overlay, hall, playout } = build();

  await serveAndDrive(playout, player, [badTable([level.rules[0]])], [["meena", "lata"]]);
  assert.equal(overlay.text.length, 1);

  playout.clear();
  assert.equal(overlay.removed.length, 1, "the line was handed back to be removed");
  assert.equal(overlay.removed[0], overlay.lines[0], "the same element it was given");
  assert.ok(hall.marks.some((m) => m.what === "clear"), "the hall was told to clear its marks");
});

// lowerWhyLines is what the results screen calls before the panel comes up. It differs
// from clear() in exactly one way that matters: it leaves the hall's own verdict alone.
// The rings and the cross faces are the room still saying which tables went wrong, and
// the results panel repeats that in words — so blanking them here would take the evidence
// away at the moment the player is reading it.
test("lowerWhyLines takes the cards down but leaves the hall's marks standing", async () => {
  const { player, overlay, hall, playout } = build();

  await serveAndDrive(playout, player, [badTable([level.rules[0]])], [["meena", "lata"]]);
  assert.equal(overlay.text.length, 1, "the unhappy table left a line up");
  const marksBefore = hall.marks.length;

  playout.lowerWhyLines();
  assert.equal(overlay.removed.length, 1, "the line was handed back to be removed");
  assert.equal(overlay.removed[0], overlay.lines[0], "the same element it was given");
  assert.equal(hall.marks.length, marksBefore, "the hall was NOT told to clear its marks");
});

test("serving twice at once is refused, rather than run over itself", async () => {
  const { player, playout } = build();

  const first = playout.serve([okTable()], [["ravi", "priya"]]);
  const second = playout.serve([okTable()], [["ravi", "priya"]]);
  assert.equal(await second, null, "the second dinner is refused while the first runs");

  // Let the first finish, so the test leaves no timer running behind it.
  for (let guard = 0; guard < 400 && playout.running; guard += 1) {
    if (player.playing) player.finish();
    await new Promise((r) => setTimeout(r, 2));
  }
  await first;
  assert.equal(playout.running, false);
});

test("the timings that ship match the spec docs/02 asks for", () => {
  // "tables react one at a time (about 1.5 s each)" — a floor a table's turn cannot come
  // in under, and a bounded gap between tables. Asserted rather than commented, so a later
  // edit cannot quietly turn dinner into a slideshow or a blur.
  assert.equal(TIMING.tableMin, 1.5, "each table holds the floor for about 1.5 s");
  assert.ok(TIMING.betweenTables > 0 && TIMING.betweenTables <= 0.5, "a short beat between tables");
  assert.ok(TIMING.whyHold >= 1, "long enough to read a why-line before the next table starts");
});

test("a dinner the player interrupts stops, and reports that it did not finish", async () => {
  // Guests stay draggable during dinner, and moving one calls clear(). This is the bug
  // that guard exists for: without it, the in-flight dinner went on to hang a why-line
  // over a table for a grudge that had already been resolved by the move — the room
  // accusing someone who had since sat somewhere else.
  const { player, overlay, hall, playout } = build();

  let settled = false;
  const done = playout.serve([badTable([level.rules[0]])], [["meena", "lata"]]).then((r) => {
    settled = true;
    return r;
  });

  // Let it speak the first line, then move a guest: clear() bumps the generation.
  for (let guard = 0; guard < 50 && !player.playing; guard += 1) await new Promise((r) => setTimeout(r, 2));
  player.finish();
  playout.clear();

  // Release anything the doomed dinner still asks for, so it can reach its exit.
  for (let guard = 0; guard < 200 && !settled; guard += 1) {
    if (player.playing) player.finish();
    await new Promise((r) => setTimeout(r, 2));
  }

  assert.equal(await done, null, "an interrupted dinner reports that it did not finish");
  assert.deepEqual(overlay.text, [], "and hangs no why-line for the seating it lost");
  assert.equal(overlay.lines.length, 0, "no line was created after the interruption");
});

test("clearing voids a dinner that is already running", async () => {
  const { player, playout } = build();

  let settled = false;
  const done = playout.serve([badTable([level.rules[0]])], [["meena", "lata"]]).then((r) => { settled = true; return r; });

  for (let guard = 0; guard < 50 && !player.playing; guard += 1) await new Promise((r) => setTimeout(r, 2));
  playout.clear();
  for (let guard = 0; guard < 200 && !settled; guard += 1) {
    if (player.playing) player.finish();
    await new Promise((r) => setTimeout(r, 2));
  }

  assert.equal(await done, null);
  assert.equal(playout.running, false, "and it does not leave the playout stuck as running");
});
