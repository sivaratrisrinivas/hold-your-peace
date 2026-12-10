// Who is at this wedding, and where each one waits. The level files name their guests by
// id; this is the only place an id becomes a name, a colour and a place in the queue, so
// a character cannot be defined twice in two different ways.
//
// One recurring family cast, reused across all twelve levels, which is what lets a voice
// stay with a face: Meena sounds like Meena in level 1 and in the big day, because she is
// the same voice id in audio/voices.json throughout. Level 12 needs sixteen distinct
// guests at once (docs/02), so the cast is sixteen and the later levels draw from the
// whole of it.
//
// Colours are warm pastels against the marigold hall, and picked to stay apart from each
// other at blob size: in level 12 four of these sit round one table, so two that read the
// same would undo the point of colouring them at all.
//
// Levels bring a subset. Who carries which grudge is a property of the *level file*, not
// of the character: Meena's property case with Lata is written in the levels where it
// applies, so she can also sit through a level where the two of them are merely civil.
export const CAST = [
  // Level 1's four, unchanged: the cast every later level builds on.
  { id: "meena", name: "Meena Aunty", color: "#e8a0bf" },
  { id: "lata", name: "Lata", color: "#8ecae6" },
  { id: "ravi", name: "Ravi", color: "#b5e48c" },
  { id: "priya", name: "Priya", color: "#ffd6a5" },
  // Priya's partner, and the first guest whose gossip is about their own happiness
  // rather than someone else's fault — level 2's `loves` rule arrives with him.
  { id: "arjun", name: "Arjun", color: "#a0c4ff" },
  // The one who knows everyone's business. Introduced in level 3, where the rumour is
  // about two other people: she is how the game teaches gossip that is not about the
  // speaker at all.
  { id: "kavya", name: "Kavya", color: "#ff9f9f" },
  // The old flames of level 8, and the new partners who came after.
  { id: "kiran", name: "Kiran", color: "#c7b9ff" },
  { id: "dev", name: "Dev", color: "#7fdbca" },
  { id: "nisha", name: "Nisha", color: "#b98cc9" },
  // The uncle whose stories are not always true, and the nephew who calls him out.
  { id: "mohan", name: "Uncle Mohan", color: "#f0a830" },
  { id: "sunil", name: "Sunil", color: "#6fb3d9" },
  // Mohan's wife, who has heard his stories before and does not let them stand.
  { id: "farida", name: "Farida Aunty", color: "#e05c5c" },
  // The child who will not settle away from his mother, and his mother.
  { id: "ayaan", name: "Ayaan", color: "#a8d5a2" },
  { id: "diya", name: "Diya", color: "#e8c07d" },
  // The eldest, who says nothing all evening and is talked about the whole time —
  // level 10's guest who never speaks.
  { id: "anita", name: "Anita", color: "#b0a08c" },
  // The groom's side, arriving in numbers for the big day.
  { id: "vikram", name: "Vikram", color: "#6a9c89" },
];

export const characterById = new Map(CAST.map((character) => [character.id, character]));

// Where the queue stands: a line down the front-left of the hall, facing the tables it is
// waiting to join, wrapping to a second line behind when the first is full. Every slot is
// inside the camera's framing sphere, so queued guests are on screen without the fixed
// camera having to move — which is why the second row sits closer to the tables rather
// than further from them: the sphere shrinks as you go back, so a line marching away from
// the tables would walk off the screen.
const QUEUE = { startX: -4.6, startZ: 4.2, gap: 1.3, rowDepth: 1.4, perRow: 8 };

export function queueSlot(index) {
  const row = Math.floor(index / QUEUE.perRow);
  const column = index % QUEUE.perRow;
  return {
    x: QUEUE.startX + column * QUEUE.gap,
    z: QUEUE.startZ - row * QUEUE.rowDepth,
    // Queued guests look out toward the door, which is the open side the camera shoots
    // from — so their faces are to the viewer. Expressions are the day's "looks alive"
    // check, and a queue showing the backs of four heads would hide all of it. Each one
    // is turned a little differently so the line is not a row of statues facing
    // identically.
    facing: [index % 2 ? 0.22 : -0.18, 0, 1],
  };
}
