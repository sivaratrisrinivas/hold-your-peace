import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { evaluate, peaceScore } from "../src/game/rules.js";

// The check docs/02 asks for, run over every level file: a level must be solvable, and
// it must not contain a rule the player has no way to learn. Both halves matter — a level
// that cannot be won is unbeatable, and a rule nobody hears is invisible, which breaks
// the one promise the game makes (you find the grudges by listening).

const dir = fileURLToPath(new URL("../src/data/levels/", import.meta.url));
const files = readdirSync(dir).filter((name) => name.endsWith(".json")).sort();

// Read and parse rather than `import`: a JSON module import needs an import attribute,
// and JSON.parse of a file we already know the path of is the simpler thing. The level
// file is data, not a module with behaviour of its own.
const load = (file) => JSON.parse(readFileSync(dir + file, "utf8"));

// Every way the level's guests can be spread over its tables, subject to each table's
// seat count. At 16 guests over 4 tables that is 4^16 = 4 billion, so this only stays
// cheap because it stops as soon as one happy seating is found — see `hasSolution`.
function seatings(level) {
  const capacity = level.tables.map((table) => table.seats);
  const out = [];
  const tables = level.tables.map(() => []);

  function place(guestIndex) {
    if (guestIndex === level.guests.length) {
      out.push(tables.map((table) => [...table]));
      return;
    }
    for (let t = 0; t < capacity.length; t++) {
      if (tables[t].length >= capacity[t]) continue;
      tables[t].push(level.guests[guestIndex]);
      place(guestIndex + 1);
      tables[t].pop();
    }
  }

  place(0);
  return out;
}

test(`level files found: ${files.join(", ") || "none"}`, () => {
  assert.ok(files.length > 0, "no level files in src/data/levels/");
});

for (const file of files) {
  test(`${file} names guests, rules and gossip it actually has`, async () => {
    const level = load(file);

    assert.equal(typeof level.id, "number", "level needs an id");
    assert.equal(typeof level.title, "string", "level needs a title");
    assert.ok(Array.isArray(level.tables) && level.tables.length, "level needs tables");
    assert.ok(Array.isArray(level.guests) && level.guests.length, "level needs guests");
    assert.equal(new Set(level.guests).size, level.guests.length, "a guest is listed twice");

    const totalSeats = level.tables.reduce((sum, table) => sum + table.seats, 0);
    assert.ok(
      totalSeats >= level.guests.length,
      `${totalSeats} seats for ${level.guests.length} guests: nobody can be seated`
    );
    for (const table of level.tables) {
      assert.ok(table.seats > 0, "a table has no seats");
      assert.match(table.id, /^t\d+$/, "table ids are t1, t2, ...");
    }

    const known = new Set(level.guests);
    // `why` belongs to the rule, not to the gossip that reveals it: the same why-line is
    // shown over the table at dinner whatever the speaker actually said to get there.
    level.rules.forEach((r) => {
      assert.ok(known.has(r.a), `rule ${r.type}: unknown guest ${r.a}`);
      assert.ok(known.has(r.b), `rule ${r.type}: unknown guest ${r.b}`);
      assert.ok(typeof r.why === "string" && r.why.length, `rule ${r.type} ${r.a},${r.b}: no why-line`);
    });
    level.gossip.forEach((g, i) => {
      assert.ok(known.has(g.speaker), `gossip ${i}: unknown speaker ${g.speaker}`);
      assert.ok(typeof g.text === "string" && g.text.length, `gossip ${i}: no text`);
      assert.ok(Array.isArray(g.reveals) && g.reveals.length, `gossip ${i}: reveals nothing`);
      for (const r of g.reveals) {
        assert.ok(known.has(r.a), `gossip ${i}: unknown guest ${r.a}`);
        assert.ok(known.has(r.b), `gossip ${i}: unknown guest ${r.b}`);
      }
    });
  });

  test(`${file}: every rule is heard from reliable gossip`, async () => {
    const level = load(file);

    // Only a reliable line counts. An uncle who lies (level 7+) is written as
    // `reliable: false` and must never be the *only* source of a rule, or the player
    // could be handed a rule that is not true.
    const heard = new Set();
    for (const line of level.gossip) {
      if (line.reliable !== false) {
        for (const r of line.reveals) heard.add(`${r.type}:${r.a}:${r.b}`);
      }
    }

    for (const r of level.rules) {
      assert.ok(
        heard.has(`${r.type}:${r.a}:${r.b}`),
        `${file}: rule ${r.type} ${r.a},${r.b} is never revealed by reliable gossip`
      );
    }
  });

  test(`${file}: at least one seating keeps every table happy`, async () => {
    const level = load(file);
    const every = seatings(level);

    assert.ok(every.length > 0, `${file}: no seating fits ${level.guests.length} guests`);
    const solution = every.find((seating) => peaceScore(evaluate(level.rules, seating)) === 3);
    assert.ok(
      solution,
      `${file}: none of its ${every.length} possible seatings keeps every table happy`
    );
  });
}