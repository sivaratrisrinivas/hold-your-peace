// The rules of a level, checked against a seating. Pure functions: a seating goes in,
// per-table verdicts and a peace score come out. Nothing here touches Three.js, so it
// can be unit-tested with no renderer and no browser.
//
// A seating is one array per table of the guest ids sitting there, for level 1:
//
//   [["meena", "lata"], ["ravi", "priya"]]
//
// That is the shape the level check brute-forces for a solution, and the shape a hall's
// seats collapse into once every guest has been dropped on a chair.

// Guest id -> the table they are on, built once per evaluation rather than per rule.
function tableByGuest(seating) {
  const at = new Map();
  seating.forEach((table, index) => {
    for (const guestId of table) at.set(guestId, index);
  });
  return at;
}

// Does this seating break this one rule?
//
// `hates` is "must not sit together"; `loves` and `needsParent` are both "must sit
// together", so they share one comparison. A one-way hate (`oneWay: true`) is checked
// exactly like a mutual one: the flag says only *who knows*, not what the seating is
// allowed to do — both still put the pair at the same table.
//
// An unknown type throws rather than quietly never firing, so a typo in a level file
// fails the level check instead of shipping a rule the player can never break.
function breaks(rule, at) {
  const a = at.get(rule.a);
  const b = at.get(rule.b);
  switch (rule.type) {
    case "hates":
      return a !== undefined && b !== undefined && a === b;
    case "loves":
    case "needsParent":
      return a !== undefined && b !== undefined && a !== b;
    default:
      throw new Error(`unknown rule type: ${rule.type}`);
  }
}

// Every table's verdict. `broken` holds the actual rules, not just a count, because the
// screen has to say *why* a table failed in one line over it — that why-line is the
// readability safety net in docs/02, and a bare "unhappy" would not carry it.
//
// A rule that breaks is reported once, on the table of its `a`. For a hates that is the
// only table involved; for a loves split across two it names one of them. Reporting it
// once is what keeps the peace score's rule count honest.
export function evaluate(rules, seating) {
  const at = tableByGuest(seating);
  const brokenByTable = seating.map(() => []);
  for (const rule of rules) {
    if (breaks(rule, at)) brokenByTable[at.get(rule.a)].push(rule);
  }
  return brokenByTable.map((broken, table) => ({ table, ok: broken.length === 0, broken }));
}

// Rings for the results screen: 3 for a quiet dinner, one fewer for each broken rule,
// and 0 once three rules have gone wrong.
export function peaceScore(results) {
  const broken = results.reduce((count, result) => count + result.broken.length, 0);
  return Math.max(0, 3 - broken);
}