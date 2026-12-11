import { og } from "@opengamehq/sdk";

// Playing the clips in public/audio/. No generation, no keys, no network beyond the files
// the build already ships — see docs/03 and CLAUDE.md rule 3.
//
// Web Audio rather than <audio> tags, because the two playback rules docs/03 sets are
// both operations on a signal: a new line cuts the old one *at this instant* (stop a
// source), and the hall must dip while someone whispers (ramp a gain). An <audio> element
// can pause, but it cannot duck, and it cannot follow the platform's mute button without
// keeping volume in two places.
//
// Nothing makes a sound until unlock() runs from a real gesture: a browser refuses to
// start an AudioContext, or to play a line, until the player has clicked or tapped. So
// the graph is built on demand, and a line asked for before that moment is held and
// played the moment the gesture arrives.

// Where the clips live. The audio folder sits beside index.html, so the document's own
// address is the right thing to resolve against: it gives the same answer in dev (where
// Vite serves public/ at the root), in the built game, and on a preview served from a
// path of its own. Resolving against import.meta.url would work too, but only because
// the bundle happens to live one folder down, which is a coincidence to lean on.
const AUDIO_DIR = () => new URL("./audio/", document.baseURI);

// How far the ambience drops while a whisper plays. A real duck, not silence: the room
// should still be there under the line, or the cut reads as a technical fault.
const DUCK_LEVEL = 0.25;
const DUCK_IN = 0.15;
const DUCK_OUT = 0.4;

// The no-repeat picker docs/03 asks for: never the same variant twice running, whatever
// is left otherwise at random. `key` is who and what ("meena:happy"), so one character
// repeating itself is avoided without pulling the whole cast into one sequence.
export function pickVariant(key, variants, lastUsed = new Map()) {
  if (variants.length <= 1) return variants[0] ?? null;
  const choices = variants.filter((variant) => variant !== lastUsed.get(key));
  const choice = choices[Math.floor(Math.random() * choices.length)] ?? variants[0];
  lastUsed.set(key, choice);
  return choice;
}

export function createPlayer() {
  // Built on the first unlock rather than at start-up: constructing an AudioContext that
  // can never start is a console warning on some browsers, and the graph is four nodes.
  let context = null;
  let master = null; // one gain the platform's mute can reach
  let voice = null; // every spoken line
  let ambience = null; // the hall, ducked while a whisper plays

  let muted = og.audio.muted;
  let unlocked = false;
  // The line asked for before the first gesture. Held rather than dropped, because the
  // host's opening line is requested as the level loads — before the player has touched
  // anything — and it is the line that explains what to do.
  let held = null;
  // Effects asked for before the first gesture. A list rather than one slot: they are
  // fire-and-forget, several could be asked for in the same tick, and dropping all but the
  // last would silently lose a plate crash.
  const heldEffects = [];
  // The hall loop. A separate source from the lines, on its own gain, because it runs
  // for the whole level while lines come and go over the top of it — and it is what the
  // duck moves. Stopping it on every line would leave a hole in the room.
  let ambienceSource = null;
  let ambienceId = null;
  // The source now playing, and the play that has not answered yet: its resolver and the
  // token it belongs to. One line at a time — both are cleared together, so a cut-off
  // line can never leave its caller waiting for an end event that will never fire.
  let current = null;
  let pending = null;

  // Answer the play in flight. Every way a play can end goes through here, so its promise
  // settles exactly once: by the line ending, by a newer line cutting it short, or by a
  // hover moving off everyone.
  function settlePending(ok) {
    const answer = pending;
    pending = null;
    answer?.resolve(ok);
  }

  const clips = new Map(); // id -> Promise<AudioBuffer>
  const lastUsed = new Map(); // picker key -> last variant chosen

  // Bumped once per play. A decode that finishes after a newer line has started is
  // discarded by comparing its token, so a slow fetch can never cut in on its successor.
  let token = 0;

  function graph() {
    if (context) return context;
    context = new AudioContext();
    master = context.createGain();
    voice = context.createGain();
    ambience = context.createGain();
    voice.connect(master);
    ambience.connect(master);
    master.connect(context.destination);
    master.gain.value = muted ? 0 : 1;
    return context;
  }

  function ramp(param, to, seconds) {
    // Cancel first: without it every hover queues another ramp on top of the last and
    // the gain drifts further from where the new call wants it.
    param.cancelScheduledValues(context.currentTime);
    param.setValueAtTime(param.value, context.currentTime);
    param.linearRampToValueAtTime(to, context.currentTime + seconds);
  }

  function duck(on) {
    if (!ambience) return;
    ramp(ambience.gain, on ? DUCK_LEVEL : 1, on ? DUCK_IN : DUCK_OUT);
  }

  function stop() {
    // Stopping invalidates whatever is in flight, not just what is audible: without
    // this, a clip still downloading would start after the pointer had already left
    // everyone. play() takes its own token from here, so it always claims the current one.
    token += 1;
    const playing = current;
    current = null;
    if (playing) {
      try {
        playing.source.stop();
      } catch {
        // Already stopped, or stopped in the same tick — either way it is not playing.
      }
    }
    duck(false);
    settlePending(false);
  }

  async function load(id) {
    if (clips.has(id)) return clips.get(id);
    const request = (async () => {
      const response = await fetch(new URL(`${id}.mp3`, AUDIO_DIR()));
      if (!response.ok) throw new Error(`audio ${id}: HTTP ${response.status}`);
      return context.decodeAudioData(await response.arrayBuffer());
    })().catch((error) => {
      // Drop it rather than caching the failure: a file that 404s once is usually a
      // missing clip, but one that failed on a flaky request should still be tryable.
      clips.delete(id);
      console.warn(error.message ?? error);
      return null;
    });
    clips.set(id, request);
    return request;
  }

  // Play one line, cutting whatever is playing now.
  //
  // Returns a promise for when the line finishes — resolved true by the audio ending, or
  // false by a newer line cutting it short. It never rejects: a missing file is a
  // warning, not a crash in the middle of a hover.
  //
  // Before the first gesture it holds the line instead of starting it, and keeps the
  // promise open. Answering it then would tell the caller "finished" for a line nobody
  // has heard, and a subtitle would vanish before the sentence was ever played.
  function play(id, { duck: shouldDuck = false } = {}) {
    stop();
    const mine = token;
    if (!id) return Promise.resolve(false);

    const finished = new Promise((resolve) => { pending = { resolve, mine }; });

    if (!unlocked) {
      held = { id, shouldDuck, mine };
      return finished;
    }

    startLine(id, shouldDuck, mine);
    return finished;
  }

  // Fetch, decode and start one line. This does not stop anything — play() has already
  // done that — which is what lets unlock() start the line it was holding without
  // settling that same line's promise on the way through.
  async function startLine(id, shouldDuck, mine) {
    const buffer = await load(id);
    // Superseded while loading. Whoever superseded us called stop(), which has already
    // answered this promise; settling again here would answer theirs instead.
    if (mine !== token) return;
    if (!buffer) {
      if (pending?.mine === mine) settlePending(false);
      return;
    }

    const source = context.createBufferSource();
    source.buffer = buffer;
    source.connect(voice);
    source.onended = () => {
      if (current?.source !== source) return;
      current = null;
      duck(false);
      if (pending?.mine === mine) settlePending(true);
    };

    current = { id, source };
    if (shouldDuck) duck(true);
    source.start();
  }

  // A one-shot effect, played *over* whatever is speaking rather than instead of it.
  //
  // Deliberately not a second voice: it goes to `master` directly, so it neither stops the
  // line in progress nor settles that line's promise (which `play` would, and which would
  // make a fight line resolve before it had been heard). The crash has to land *under* the
  // shouting — that is what makes a table fight a fight rather than a conversation.
  //
  // Fire and forget: an effect has nobody waiting on it, so a missing file is a warning
  // from load() and nothing else. Held until unlock for the same reason every other sound
  // is: before the first gesture there is no context to play it on.
  async function effect(id) {
    if (!id) return;
    if (!unlocked) { heldEffects.push(id); return; }
    await startEffect(id);
  }

  async function startEffect(id) {
    const buffer = await load(id);
    if (!buffer) return;
    const source = context.createBufferSource();
    source.buffer = buffer;
    // Under the voices, so a plate smashing never buries the line that is the point.
    source.connect(master);
    source.start();
  }

  function unlock() {
    if (unlocked) return;
    graph();
    // Resuming is what the first gesture buys: the context was created suspended (or
    // never created), and only a gesture is allowed to start it.
    if (context.state === "suspended") context.resume();
    unlocked = true;
    if (ambienceId) startAmbience(ambienceId);
    for (const id of heldEffects.splice(0)) startEffect(id);
    if (held) {
      const line = held;
      held = null;
      startLine(line.id, line.shouldDuck, line.mine);
    }
  }

  // The hall, looping quietly underneath everything. Asked for before the first gesture
  // the same way a voice line can be, and started by unlock() rather than lost.
  async function startAmbience(id) {
    // Already the loop that is playing: leave it alone. Every level asks for the hall as
    // it loads, and restarting it would cut the room for a beat at exactly the moment the
    // player is arriving — the one seam the ambience must not have.
    if (ambienceSource && ambienceId === id) return;
    const buffer = await load(id);
    if (!buffer || ambienceId !== id) return;
    stopAmbience();
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.connect(ambience);
    source.start();
    ambienceSource = source;
  }

  function stopAmbience() {
    if (!ambienceSource) return;
    try {
      ambienceSource.stop();
    } catch {
      // Already stopped.
    }
    ambienceSource = null;
  }

  function ambienceOn(id) {
    ambienceId = id;
    if (unlocked) startAmbience(id);
  }

  function setMuted(next) {
    muted = next;
    if (master) master.gain.value = muted ? 0 : 1;
  }

  // Built after og.init, so the platform's own mute button is read rather than guessed.
  setMuted(og.audio.muted);
  og.audio.onHostMute(setMuted);

  return {
    unlock,
    play,
    stop,
    effect,
    setMuted,
    ambience: ambienceOn,
    // Never the same variant twice running, per key.
    pick: (key, variants) => pickVariant(key, variants, lastUsed),
    // Read by tests and the debug loop: is there a sound graph, and is a line on it.
    get muted() { return muted; },
    get unlocked() { return unlocked; },
    get playing() { return current?.id ?? null; },
  };
}