// Who is at this wedding, and where each one waits. The level files name their guests by
// id; this is the only place an id becomes a name, a colour and a place in the queue, so
// a character cannot be defined twice in two different ways.
//
// Only the characters some level has actually loaded are listed. Levels 2 and 3 bring
// their own six guests when their files land; nothing here needs to change for them
// beyond a new row.
export const CAST = [
  { id: "meena", name: "Meena Aunty", color: "#e8a0bf" },
  { id: "lata", name: "Lata", color: "#8ecae6" },
  { id: "ravi", name: "Ravi", color: "#b5e48c" },
  { id: "priya", name: "Priya", color: "#ffd6a5" },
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