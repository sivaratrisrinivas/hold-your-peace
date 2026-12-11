// Hovering a guest to overhear them: the one mechanic the game is about.
//
// docs/02: hover a guest → they say one gossip line (audio + subtitle), and each heard
// line adds an entry to the notebook. Hovering the same guest repeatedly walks through
// everything they have to say rather than replaying the first line forever — a speaker
// with three lines has to be hearable without leaving and coming back.
//
// Deliberately free of Three.js and of the DOM: the caller passes a guest id, a player
// that speaks, and two sinks for the words, so it can be unit-tested with no renderer —
// the same reason rules.js is pure.

// The mark each rule type is written in the notebook with. One place, because the same
// three symbols appear in the panel and in anything counted from it later.
const MARKS = { hates: "✗", loves: "♥", needsParent: "👶→" };

export { MARKS };

export function createGossip({ level, player, subtitle, notebook }) {
  // How many lines each speaker has said. The next line to play is this count modulo
  // how many they have, so a guest cycles through their lines and wraps back to the top.
  const told = new Map(); // speaker -> number of lines played
  // Notebook entries by the fact they stand for, so two people telling you the same
  // grudge produces one entry rather than two copies of it.
  const entries = new Map(); // "type:a:b" -> entry

  // Bumped once per hover. Subtitles are cleared only by the hover that put them there:
  // a line cut short by the next hover resolves early, and without this guard it would
  // wipe the line that is on screen now.
  let token = 0;

  function linesFrom(speaker) {
    return level.gossip.filter((line) => line.speaker === speaker);
  }

  function record(line) {
    for (const reveal of line.reveals) {
      const key = `${reveal.type}:${reveal.a}:${reveal.b}`;
      if (entries.has(key)) continue; // already heard, from anyone
      const entry = { ...reveal, reliable: line.reliable !== false, speaker: line.speaker };
      entries.set(key, entry);
      notebook?.add({ mark: MARKS[reveal.type], ...entry });
    }
  }

  // Called with the guest the pointer has just entered, or null when it left everyone.
  // Returns the line it played, or null when this guest has nothing to say.
  // The last line actually played, so it can be heard again without finding the speaker
  // in the hall. docs/02 gives the game a "replay the last heard line" key, and this is
  // what it replays — the line, not the speaker, because a guest with several lines has
  // moved on to the next one by the time the player reaches for the key.
  let lastHeard = null;

  async function hear(speaker) {
    token += 1;
    const mine = token;

    const lines = speaker ? linesFrom(speaker) : [];
    if (!lines.length) {
      // A guest with nothing written for them — level 1's other three, who can be seated
      // but have no gossip. No subtitle and no sound, so hovering them is not an error,
      // just silence. This is also the "pointer left everyone" case: `speaker` is null.
      subtitle?.clear();
      player.stop();
      return null;
    }

    const index = (told.get(speaker) ?? 0) % lines.length;
    told.set(speaker, index + 1);
    const entry = lines[index];
    lastHeard = { speaker, entry };

    subtitle?.show({ speaker, text: entry.text });
    record(entry);

    // `entry.line` is the clip id — the field is named in docs/02's gossip format. A
    // level that names a clip which does not exist is a data bug the level test catches;
    // here the subtitle still stands, so a missing file costs the sound, not the line.
    await player.play(entry.line, { duck: true });
    if (mine === token) subtitle?.hide();
    return entry;
  }

  // Say the last line again, subtitle and all. Deliberately does not advance the speaker's
  // place in their own lines and does not record anything: this is a repeat of something
  // already heard, so it must not teach the notebook a second time or walk the player past
  // a line they have not had yet.
  //
  // Silently does nothing when nothing has been heard, which is the honest behaviour at
  // the start of a level — a key that showed an empty subtitle would be worse than a key
  // that did nothing.
  async function replayLast() {
    if (!lastHeard) return null;
    token += 1;
    const mine = token;
    const { speaker, entry } = lastHeard;
    subtitle?.show({ speaker, text: entry.text });
    await player.play(entry.line, { duck: true });
    if (mine === token) subtitle?.hide();
    return entry;
  }

  return { hear, replayLast, entries };
}