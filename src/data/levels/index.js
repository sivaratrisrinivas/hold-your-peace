// Every level, in the order they are played. The twelve JSON files are the data
// (docs/02); this is the one place that knows the set exists, so a new level is a file
// plus a line here and nothing else has to learn about it.
//
// Imported statically rather than fetched: the level is a module, so it is in the bundle,
// it needs no request, and the first frame draws with no network at all (docs/04). The
// whole set is a few kilobytes of text, and a player who picks level 12 from the select
// screen gets it with no wait. The cost is that adding a level means a rebuild, which a
// twelve-level game with a three-second load can pay.
import l01 from "./01.json" with { type: "json" };
import l02 from "./02.json" with { type: "json" };
import l03 from "./03.json" with { type: "json" };
import l04 from "./04.json" with { type: "json" };
import l05 from "./05.json" with { type: "json" };
import l06 from "./06.json" with { type: "json" };
import l07 from "./07.json" with { type: "json" };
import l08 from "./08.json" with { type: "json" };
import l09 from "./09.json" with { type: "json" };
import l10 from "./10.json" with { type: "json" };
import l11 from "./11.json" with { type: "json" };
import l12 from "./12.json" with { type: "json" };

// Sorted by id, not by import order: the select screen draws them in this order, and the
// order a player plays them in is the level's own number rather than however the imports
// were typed above.
export const LEVELS = [l01, l02, l03, l04, l05, l06, l07, l08, l09, l10, l11, l12]
  .sort((a, b) => a.id - b.id);

export const levelById = new Map(LEVELS.map((level) => [level.id, level]));

// The next level after this one, or null at the end of the game. `Next` on the results
// screen needs this, and it is the same question the unlock rule asks.
export function nextLevelId(id) {
  const index = LEVELS.findIndex((level) => level.id === id);
  return index === -1 || index === LEVELS.length - 1 ? null : LEVELS[index + 1].id;
}
