import test from "node:test";
import assert from "node:assert/strict";
import { planReactions, whyText } from "../src/game/playout.js";

// The two pure halves of dinner: who speaks about a table, and what the why-line over it
// says. The rest of playout.js is the show — faces, puffs, the floor ring, the audio and
// the beat between tables — and needs a renderer, so it is checked by playing the game.

const hates = (a, b, why = `${a} and ${b} fell out`) => ({ type: "hates", a, b, oneWay: false, why });
const loves = (a, b, why = `${a} and ${b} are a couple`) => ({ type: "loves", a, b, why });

const ok = (table = 0) => ({ table, ok: true, broken: [] });
const bad = (broken, table = 0) => ({ table, ok: false, broken });

test("a happy table gets exactly one voice, whoever it is", () => {
  const who = planReactions(ok(), ["meena", "lata", "ravi", "priya"], () => 0.5);
  assert.equal(who.length, 1, "four people complimenting one chair is a chorus");
  assert.equal(who[0].kind, "happy");
  assert.ok(["meena", "lata", "ravi", "priya"].includes(who[0].guest));
});

test("a happy table with nobody at it says nothing", () => {
  // An empty table is a legal seating (a level can leave chairs free), and picking a
  // random index out of an empty list would hand back undefined to the audio.
  assert.deepEqual(planReactions(ok(), [], () => 0.5), []);
});

test("the two guests a grudge names are the ones who fight", () => {
  const who = planReactions(
    bad([hates("meena", "lata")]),
    ["meena", "lata", "ravi", "priya"],
    () => 0.5
  );
  const mood = new Map(who.map((w) => [w.guest, w.kind]));

  assert.equal(mood.get("meena"), "fight", "the pair in the grudge shout");
  assert.equal(mood.get("lata"), "fight");
  // Everyone else at a broken table grumbles. This is the readability: the shouting comes
  // from the pair the rule names, so the audio points at who the problem is.
  assert.equal(mood.get("ravi"), "annoyed");
  assert.equal(mood.get("priya"), "annoyed");
  assert.equal(who.length, 4, "a broken table gets the whole table, not one voice");
});

test("a split couple grumbles rather than fights", () => {
  // Only `hates` is a shouting match; a loves or needsParent broken is a sulk (docs/02).
  const who = planReactions(bad([loves("ravi", "priya")]), ["ravi", "meena"], () => 0.5);
  assert.deepEqual(who.map((w) => w.kind), ["annoyed", "annoyed"]);
  assert.deepEqual(who.map((w) => w.guest).sort(), ["meena", "ravi"]);
});

test("the other half of a split couple is not made to speak about a table it is not at", () => {
  // The rule is reported on `a`'s table (rules.js), so `b` is sitting somewhere else. A
  // why-line explains this table; Priya, across the hall, has no business being one of the
  // voices on it. Before the `at` guard this test came back with three speakers.
  const who = planReactions(bad([loves("ravi", "priya")]), ["ravi", "meena"], () => 0.5);
  assert.ok(!who.some((w) => w.guest === "priya"), "priya is at the other table");
});

test("a guest the rule names is never also counted as a bystander", () => {
  // The pair is written into the map first, then the rest of the table is filled in around
  // it; a guest listed twice would speak twice about the same table.
  const who = planReactions(bad([hates("meena", "lata")]), ["meena", "lata"], () => 0.5);
  assert.equal(who.length, 2);
  assert.deepEqual(who.map((w) => w.guest).sort(), ["lata", "meena"]);
});

test("whyText: one unhappy table, one line, from the rule's own why", () => {
  const line = whyText(bad([hates("meena", "lata", "Meena and Lata haven't spoken since the property case.")]));
  assert.equal(line, "Meena and Lata haven't spoken since the property case.");
});

test("whyText: two rules broken at one table both get said", () => {
  const line = whyText(bad([hates("meena", "lata", "the property case"), loves("ravi", "priya", "the honeymooners")]));
  assert.equal(line, "the property case the honeymooners");
});

test("whyText: a happy table gets no line at all", () => {
  // The absence of a line is the signal that a table was fine; a line saying so would be
  // noise over a table with nothing wrong with it.
  assert.equal(whyText(ok()), null);
  assert.equal(whyText(null), null);
  assert.equal(whyText(undefined), null);
});
