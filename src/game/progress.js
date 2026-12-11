// What the player has done so far: the best score on each level, and therefore which
// levels are open. Kept out of the level code and free of localStorage so it can be
// tested with a plain object standing in for storage — the reading and writing is the
// only part that needs a browser, and it is three lines at the bottom of this file.
//
// Progress is only ever *got better*: a level's rings are its best ever, never the last
// attempt. Replaying level 3 to try a different seating and doing worse must not take
// away the three rings already earned, or the level select would punish curiosity, which
// is the opposite of what a puzzle game wants.

const KEY = "hold-your-peace/progress";

// `{ "3": { rings: 2 } }` — level id as a string, because that is what JSON keys are.
// The presence of an entry means the level has been served at least once, which is what
// unlocks the next one. Rings are stored beside it so the select screen has both.
export function emptyProgress() {
  return { levels: {} };
}

export function readProgress(storage) {
  try {
    const raw = storage.getItem(KEY);
    if (!raw) return emptyProgress();
    const parsed = JSON.parse(raw);
    // A stored blob is untrusted input: it may be from an older build, hand-edited, or
    // half-written by a tab that closed mid-save. Anything that is not the shape expected
    // is treated as progress that was never made, rather than trusted into the game.
    if (!parsed || typeof parsed !== "object" || typeof parsed.levels !== "object") {
      return emptyProgress();
    }
    const levels = {};
    for (const [id, entry] of Object.entries(parsed.levels)) {
      const rings = entry?.rings;
      if (Number.isInteger(rings) && rings >= 0 && rings <= 3) levels[id] = { rings };
    }
    return { levels };
  } catch {
    // Storage can throw outright — Safari in private mode, or a browser with cookies
    // blocked. A player who cannot save progress can still play every level this session.
    return emptyProgress();
  }
}

export function writeProgress(storage, progress) {
  try {
    storage.setItem(KEY, JSON.stringify(progress));
  } catch {
    // Nothing to do. Failing to save is not worth interrupting a dinner over.
  }
}

// Fold one dinner's result in, keeping the better of the two. Returns a new object rather
// than mutating: the caller hands it straight to writeProgress, and a value that changes
// under the reader is the kind of thing that makes a bug hard to see.
export function recordResult(progress, levelId, rings) {
  const key = String(levelId);
  const previous = progress.levels[key]?.rings ?? -1;
  if (rings <= previous) return progress;
  return { levels: { ...progress.levels, [key]: { rings } } };
}

export function ringsFor(progress, levelId) {
  return progress.levels[String(levelId)]?.rings ?? null;
}

export function isCompleted(progress, levelId) {
  return Boolean(progress.levels[String(levelId)]);
}

// Level 1 is where everyone starts. After that a level opens when the one before it has
// been served — deliberately "served", not "solved well": a player who gets one ring on
// level 4 has still learned what level 4 teaches, and being made to re-solve it before
// seeing level 5 would stop the game dead. Rings are the score, not the toll.
//
// The whole chain is walked rather than just the previous level, so a gap in stored
// progress (a level added later, a save from an older build) cannot unlock a level whose
// prerequisites were never played.
export function isUnlocked(progress, levelId, levels) {
  const index = levels.findIndex((level) => level.id === levelId);
  if (index <= 0) return index === 0;
  for (let i = 0; i < index; i++) {
    if (!isCompleted(progress, levels[i].id)) return false;
  }
  return true;
}

// The furthest level the player has opened, which is what `Next` on the results screen
// follows. Null once the last level is done, so the results screen can say so instead of
// offering a Next that goes nowhere.
export function firstOpenLevel(progress, levels) {
  const next = levels.find((level) => !isCompleted(progress, level.id));
  return next ? next.id : null;
}

export { KEY as PROGRESS_KEY };
