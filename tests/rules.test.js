import test from "node:test";
import assert from "node:assert/strict";
import { evaluate, peaceScore } from "../src/game/rules.js";

// The three rule types against a seating, plus the score they add up to. Every case is
// a seating written out in full, so a failure reads as the arrangement that broke.

const hates = (a, b, extra = {}) => ({ type: "hates", a, b, oneWay: false, why: `${a} and ${b}`, ...extra });
const loves = (a, b) => ({ type: "loves", a, b, why: `${a} and ${b}` });
const needsParent = (kid, parent) => ({ type: "needsParent", a: kid, b: parent, why: `${kid} and ${parent}` });

test("hates: sharing a table breaks the rule, separate tables keep it", () => {
  const rule = hates("meena", "lata");

  const together = evaluate([rule], [["meena", "lata"], ["ravi", "priya"]]);
  assert.equal(together[0].ok, false);
  assert.deepEqual(together[0].broken, [rule]);
  assert.equal(together[1].ok, true);

  const apart = evaluate([rule], [["meena", "ravi"], ["lata", "priya"]]);
  assert.deepEqual(apart.map((r) => r.ok), [true, true]);
});

test("hates: a one-way grudge is checked like a mutual one", () => {
  // `oneWay` changes what the player is told, not what the seating is allowed to do:
  // it says only who knows about the grudge.
  const rule = hates("meena", "lata", { oneWay: true });
  const results = evaluate([rule], [["meena", "lata"], ["ravi", "priya"]]);
  assert.equal(results[0].ok, false);
});

test("loves: a couple split across tables breaks the rule", () => {
  const rule = loves("ravi", "priya");

  const together = evaluate([rule], [["meena", "lata"], ["ravi", "priya"]]);
  assert.deepEqual(together.map((r) => r.ok), [true, true]);

  // Reported on ravi's table — the rule's `a`, which is the one place it is counted.
  const split = evaluate([rule], [["meena", "ravi"], ["lata", "priya"]]);
  assert.equal(split[0].ok, false);
  assert.equal(split[0].broken.length, 1);
  assert.equal(split[1].ok, true);
});

test("needsParent: the child must be at the parent's table", () => {
  const rule = needsParent("kavya", "meena");

  const together = evaluate([rule], [["meena", "kavya"], ["lata", "priya"]]);
  assert.deepEqual(together.map((r) => r.ok), [true, true]);

  // Reported on the child's table, the rule's `a`.
  const split = evaluate([rule], [["meena", "lata"], ["kavya", "priya"]]);
  assert.equal(split[1].ok, false);
  assert.equal(split[0].ok, true);
});

test("two rules broken by one table are counted once each", () => {
  const rules = [hates("meena", "lata"), hates("ravi", "priya")];
  const results = evaluate(rules, [["meena", "lata", "ravi", "priya"], []]);

  assert.equal(results[0].broken.length, 2);
  assert.equal(results[1].broken.length, 0);
  assert.equal(peaceScore(results), 1);
});

test("peaceScore: one ring fewer per broken rule, floor at zero", () => {
  const grudge = hates("meena", "lata");

  assert.equal(peaceScore(evaluate([], [["meena"], ["lata"]])), 3);
  assert.equal(peaceScore(evaluate([grudge], [["meena", "lata"], []])), 2);

  const twoBroken = evaluate([grudge, hates("a", "b")], [["meena", "lata", "a", "b"], []]);
  assert.equal(peaceScore(twoBroken), 1);

  const threeBroken = evaluate(
    [grudge, hates("a", "b"), loves("c", "d")],
    [["meena", "lata", "a", "b", "c"], ["d"]]
  );
  assert.equal(peaceScore(threeBroken), 0);

  // Four broken rules still reads 0, never a negative ring count.
  const fourBroken = evaluate(
    [grudge, hates("a", "b"), loves("c", "d"), needsParent("k", "p")],
    [["meena", "lata", "a", "b", "c", "k"], ["d", "p"]]
  );
  assert.equal(peaceScore(fourBroken), 0);
});

test("a guest still in the queue leaves its rules unjudged", () => {
  // Serve dinner is gated on a full seating, so this is the mid-drag case: a rule
  // cannot be broken by someone who has not chosen a table yet.
  const results = evaluate([hates("meena", "lata"), loves("ravi", "priya")], [["meena"], ["ravi"]]);
  assert.deepEqual(results.map((r) => r.ok), [true, true]);
  assert.equal(peaceScore(results), 3);
});

test("an unknown rule type throws instead of never firing", () => {
  assert.throws(
    () => evaluate([{ type: "nodsAt", a: "meena", b: "lata" }], [["meena"], ["lata"]]),
    /unknown rule type: nodsAt/
  );
});

test("level 1's only grudge, seated the way it is meant to be", () => {
  const rule = hates("meena", "lata", {
    why: "Meena and Lata haven't spoken since the property case.",
  });

  const good = evaluate([rule], [["meena", "ravi"], ["lata", "priya"]]);
  assert.equal(peaceScore(good), 3);

  const bad = evaluate([rule], [["meena", "lata"], ["ravi", "priya"]]);
  assert.equal(peaceScore(bad), 2);
  assert.equal(bad[0].broken[0].why, "Meena and Lata haven't spoken since the property case.");
});