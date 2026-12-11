import test from "node:test";
import assert from "node:assert/strict";
import {
  emptyProgress,
  readProgress,
  writeProgress,
  recordResult,
  ringsFor,
  isCompleted,
  isUnlocked,
  firstOpenLevel,
  PROGRESS_KEY,
} from "../src/game/progress.js";
import { LEVELS, levelById, nextLevelId } from "../src/data/levels/index.js";

// `localStorage` is the only browser thing progress needs, and it is behind a
// getItem/setItem pair. A Map with those two methods is a faithful enough stand-in: the
// code under test never touches another property, and this is what lets the unlock rules
// be checked without a browser.

function fakeStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => data.set(k, v),
    get raw() { return data; },
  };
}

// A storage that throws on every call, the way Safari in private mode does.
function hostileStorage() {
  return {
    getItem() { throw new Error("blocked"); },
    setItem() { throw new Error("blocked"); },
  };
}

test("a fresh player has no progress and level 1 open", () => {
  const progress = emptyProgress();
  assert.deepEqual(progress, { levels: {} });
  assert.equal(ringsFor(progress, 1), null);
  assert.equal(isUnlocked(progress, 1, LEVELS), true);
  // Nothing after level 1 is open until level 1 has been served.
  assert.equal(isUnlocked(progress, 2, LEVELS), false);
  assert.equal(isUnlocked(progress, 12, LEVELS), false);
  assert.equal(firstOpenLevel(progress, LEVELS), 1);
});

test("finishing a level opens exactly the next one", () => {
  let progress = emptyProgress();
  progress = recordResult(progress, 1, 2);

  assert.equal(isCompleted(progress, 1), true);
  assert.equal(isUnlocked(progress, 2, LEVELS), true, "level 2 opens");
  assert.equal(isUnlocked(progress, 3, LEVELS), false, "but not level 3");
  assert.equal(firstOpenLevel(progress, LEVELS), 2);
});

test("a level opens when the one before it is served, whatever the score", () => {
  // One ring is still a level played. docs/02's levels are teaching, not gates: being
  // made to re-solve level 4 before seeing level 5 would stop the game dead.
  let progress = emptyProgress();
  progress = recordResult(progress, 1, 1);
  assert.equal(isUnlocked(progress, 2, LEVELS), true);
});

test("rings are the best ever, not the last attempt", () => {
  // Replaying a level and doing worse must not take the rings away, or the level select
  // punishes curiosity.
  let progress = emptyProgress();
  progress = recordResult(progress, 3, 3);
  progress = recordResult(progress, 3, 1);
  assert.equal(ringsFor(progress, 3), 3, "the three rings stand");

  // And doing better does replace them.
  progress = recordResult(progress, 3, 2);
  assert.equal(ringsFor(progress, 3), 3);
  progress = recordResult(progress, 4, 1);
  progress = recordResult(progress, 4, 3);
  assert.equal(ringsFor(progress, 4), 3);
});

test("a zero-ring dinner still counts as played", () => {
  // Zero is a real score (docs/02: three broken rules), and a level that was played and
  // lost must still open the next one — otherwise a player who cannot solve level 5 is
  // stuck there forever with no way forward.
  let progress = emptyProgress();
  progress = recordResult(progress, 1, 0);
  assert.equal(isCompleted(progress, 1), true);
  assert.equal(isUnlocked(progress, 2, LEVELS), true);
  assert.equal(ringsFor(progress, 1), 0);
});

test("a gap in stored progress cannot unlock past it", () => {
  // A save edited by hand, or written by a build whose level ids differed. Level 5 must
  // not open on the strength of level 1 alone.
  const progress = recordResult(emptyProgress(), 1, 3);
  assert.equal(isUnlocked(progress, 2, LEVELS), true);
  assert.equal(isUnlocked(progress, 5, LEVELS), false);
});

test("progress survives a round trip through storage", () => {
  const storage = fakeStorage();
  let progress = emptyProgress();
  progress = recordResult(progress, 1, 3);
  progress = recordResult(progress, 2, 1);
  writeProgress(storage, progress);

  const reloaded = readProgress(storage);
  assert.equal(ringsFor(reloaded, 1), 3);
  assert.equal(ringsFor(reloaded, 2), 1);
  assert.equal(isUnlocked(reloaded, 3, LEVELS), true);
});

test("storage that throws is survived, not fatal", () => {
  // Private mode, or cookies blocked. A player who cannot save can still play.
  const storage = hostileStorage();
  const progress = readProgress(storage);
  assert.deepEqual(progress, emptyProgress());
  // Writing must not throw either — it is called on every dinner.
  writeProgress(storage, recordResult(progress, 1, 3));
});

test("a corrupted save is discarded rather than trusted into the game", () => {
  const cases = [
    "not json at all",
    "null",
    "[]",
    '"a string"',
    '{"levels": null}',
    '{"levels": {"1": {"rings": "three"}}}',
    '{"levels": {"1": {"rings": 9}}}',
    '{"levels": {"1": {"rings": -1}}}',
    '{"levels": {"1": {}}}',
  ];
  for (const raw of cases) {
    const storage = fakeStorage({ [PROGRESS_KEY]: raw });
    const progress = readProgress(storage);
    // Whatever survives must be well formed: entries are only ever 0..3, so nothing
    // invalid can reach the select screen and render as a broken ring row.
    for (const [id, entry] of Object.entries(progress.levels)) {
      assert.ok(Number.isInteger(entry.rings), `${raw}: ${id} has non-integer rings`);
      assert.ok(entry.rings >= 0 && entry.rings <= 3, `${raw}: ${id} rings out of range`);
    }
  }
});

test("partial progress in a saved file is kept, not thrown away with the bad part", () => {
  // One good entry beside one bad: the good one is real progress and must not be lost to
  // a neighbour's damage.
  const storage = fakeStorage({
    [PROGRESS_KEY]: '{"levels": {"1": {"rings": 2}, "2": {"rings": "junk"}}}',
  });
  const progress = readProgress(storage);
  assert.equal(ringsFor(progress, 1), 2);
  assert.equal(ringsFor(progress, 2), null);
});

test("recordResult does not mutate the progress handed to it", () => {
  const before = emptyProgress();
  const after = recordResult(before, 1, 3);
  assert.deepEqual(before.levels, {}, "the original is untouched");
  assert.equal(ringsFor(after, 1), 3);
});

test("the whole game can be walked from level 1 to the end", () => {
  // Every level is reachable in order, and beating the last one offers no next: this is
  // the path a player takes through the game, which no other test covers end to end.
  let progress = emptyProgress();
  let at = firstOpenLevel(progress, LEVELS);
  assert.equal(at, 1);
  const walked = [];
  while (at !== null) {
    walked.push(at);
    progress = recordResult(progress, at, 3);
    at = firstOpenLevel(progress, LEVELS);
  }
  assert.deepEqual(walked, LEVELS.map((l) => l.id), "every level, in order");
  assert.equal(firstOpenLevel(progress, LEVELS), null, "nothing left to open");
  assert.equal(nextLevelId(walked[walked.length - 1]), null, "the last level has no Next");
});

test("the level files are the set the game thinks it has", () => {
  assert.equal(LEVELS.length, 12, "twelve levels, per docs/02");
  assert.deepEqual(LEVELS.map((l) => l.id), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  for (const level of LEVELS) {
    assert.equal(levelById.get(level.id), level);
    assert.ok(level.title && level.intro, `level ${level.id} is missing a title or intro`);
  }
  // nextLevelId walks the list, so a middle level points at the one after it.
  for (let i = 0; i < LEVELS.length - 1; i++) {
    assert.equal(nextLevelId(LEVELS[i].id), LEVELS[i + 1].id);
  }
});
