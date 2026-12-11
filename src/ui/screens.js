// The screens around the game: the title card, choosing a level, and what happened after
// dinner. Plain DOM over the canvas, per docs/04 — the hall keeps rendering underneath.
//
// Only the *decisions* live here: which level to play, whether to retry, where to go
// next. Actually loading a level is main.js's job, so this file never touches the scene
// and can be read on its own.

// A ring string for a score: filled for earned, hollow for not. Three is the maximum
// (docs/02), so the width never varies and a card's rings line up down the column.
function rings(s, total = 3) {
  return "●".repeat(s) + "○".repeat(Math.max(0, total - s));
}

export function createScreens({ onStart, onPlay, onRetry, onNext, onLevels }) {
  const titleScreen = document.querySelector("#title");
  const levelsScreen = document.querySelector("#levels");
  const levelGrid = document.querySelector("#level-grid");
  const resultsScreen = document.querySelector("#results");
  const resultsTitle = document.querySelector("#results-title");
  const resultsRings = document.querySelector("#results-rings");
  const resultsWhy = document.querySelector("#results-why");
  const nextButton = document.querySelector("#next");
  const hud = document.querySelector("#hud");
  const backButton = document.querySelector("#back-to-levels");

  // Which level is on screen, and which is next — set by showResults and read by the
  // Next button's handler, so the button never has to re-derive them from the DOM.
  let current = null;
  let upcoming = null;

  // The title card, and the only screen with no decision on it beyond "begin". It is
  // shown at boot and never returned to, so it has no state of its own.
  function showTitle() {
    hideAll();
    titleScreen.hidden = false;
  }

  // Rebuild the grid every time it is shown rather than patching it: the rings change as
  // levels are played, and twelve cards is small enough that a rebuild is simpler than
  // a diff and cannot leave a stale ring on a card.
  function showLevels(progress, levels, unlockedFn, ringsFn) {
    levelGrid.replaceChildren();
    for (const level of levels) {
      const unlocked = unlockedFn(progress, level.id, levels);
      const earned = ringsFn(progress, level.id);

      const card = document.createElement("button");
      card.type = "button";
      card.className = "level-card";
      card.dataset.level = String(level.id);
      if (!unlocked) card.disabled = true;
      // The number is what a player remembers a level by ("the one with the uncle"), so
      // it leads and the title follows.
      card.setAttribute(
        "aria-label",
        unlocked
          ? `Level ${level.id}: ${level.title}${earned === null ? ", not played" : `, ${earned} of 3 rings`}`
          : `Level ${level.id}: locked`
      );

      const number = document.createElement("span");
      number.className = "level-number";
      number.textContent = String(level.id);

      const title = document.createElement("span");
      title.className = "level-title";
      title.textContent = level.title;

      // Locked levels show no rings: there is nothing earned to show, and hollow rings
      // would read as a row of zeroes rather than as "not yet".
      const score = document.createElement("span");
      score.className = "level-rings";
      score.textContent = unlocked ? rings(earned ?? 0) : "·";

      card.append(number, title, score);
      levelGrid.append(card);
    }
    hideAll();
    levelsScreen.hidden = false;
  }

  // During play: the HUD and the notebook are the only chrome, and both are always on
  // the level screen. The grid and the results panel go away.
  function showLevel(level) {
    current = level.id;
    hideAll();
    hud.hidden = false;
    // The notebook is the level's own record of what was overheard, so it belongs to the
    // level screen and comes back with it.
    notebook.hidden = false;
  }

  function showResults({ level, rings: earned, broken, next }) {
    current = level.id;
    upcoming = next;
    // The results panel is the whole screen now, so every piece of level chrome goes.
    // `hideAll` rather than just hiding the HUD: the panel's backdrop is deliberately
    // translucent, so anything left up behind it blends with it instead of being covered,
    // and reads as a smear of grey text across the score.
    hideAll();

    resultsTitle.textContent = `${level.id}. ${level.title}`;
    resultsRings.textContent = rings(earned);

    // The why-lines are the readability safety net (docs/02). They have just been read
    // over their tables during the playout, so this repeats them in one place where the
    // player can read them at their own pace — and it is the only place they survive, as
    // the cards over the tables are cleared when the level is left.
    resultsWhy.replaceChildren();
    if (broken.length === 0) {
      const line = document.createElement("p");
      line.className = "results-clean";
      line.textContent = "Every table sat through dinner without a word.";
      resultsWhy.append(line);
    } else {
      for (const rule of broken) {
        const line = document.createElement("p");
        line.className = "results-why-line";
        line.textContent = rule.why;
        resultsWhy.append(line);
      }
    }

    // No Next at the end of the game, and no Next to a level that is not open: the
    // button disappears rather than sitting there disabled, because the buttons beside
    // it are the way on.
    nextButton.hidden = !upcoming;
    resultsScreen.hidden = false;
  }

  // Everything that belongs to the game *under* a panel, as opposed to the panels
  // themselves. The notebook is level chrome: it records what was overheard in the level
  // on screen, so it is up during play and comes down with it.
  //
  // It is hidden here rather than by main.js because two owners of "what is on screen"
  // is how it came to be left up over the results panel: main.js hid it when a level was
  // torn down, this file hid the rest when a panel went up, and the results panel is
  // shown without tearing the level down — so its handler was the one that ran, and the
  // notebook stayed up behind a translucent panel and showed through as grey text.
  const notebook = document.querySelector("#notebook");

  function hideAll() {
    titleScreen.hidden = true;
    levelsScreen.hidden = true;
    resultsScreen.hidden = true;
    hud.hidden = true;
    notebook.hidden = true;
  }

  // Cards are delegated from the grid rather than bound one by one, so a rebuilt grid
  // needs no re-binding and there is one listener for twelve cards.
  levelGrid.addEventListener("click", (event) => {
    const card = event.target.closest(".level-card");
    if (!card || card.disabled) return;
    onPlay(Number(card.dataset.level));
  });

  document.querySelector("#start").addEventListener("click", () => onStart());
  document.querySelector("#retry").addEventListener("click", () => onRetry(current));
  nextButton.addEventListener("click", () => upcoming && onNext(upcoming));
  backButton.addEventListener("click", () => onLevels());

  return { showTitle, showLevels, showLevel, showResults, hideAll };
}
