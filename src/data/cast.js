// The four guests of level 1, and where they stand until seated.
//
// Level 1 is deliberately four guests, because the hall is built for two tables of four
// and one guest per table half is the smallest round number that shows the whole loop.
// Levels 2+ have six and eight guests; they will queue beside the door instead, and the
// queue slot layout is the only thing here that will need to widen when the level
// loader lands.
export const CAST = [
  { id: "meena", name: "Meena Aunty", color: "#e8a0bf" },
  { id: "lata", name: "Lata", color: "#8ecae6" },
  { id: "ravi", name: "Ravi", color: "#b5e48c" },
  { id: "priya", name: "Priya", color: "#ffd6a5" },
];

// Where the queue stands: a line down the front-left of the hall, facing the tables
// they are waiting to join. These spots are inside the camera's framing sphere (centre
// (0, 1.1, -2.3), radius 8.2), so every queued guest is on screen without the fixed
// camera having to move.
const QUEUE = { startX: -4.6, startZ: 4.2, gap: 1.3 };

export function queueSlot(index) {
  return {
    x: QUEUE.startX + index * QUEUE.gap,
    z: QUEUE.startZ,
    // Queued guests look out toward the door, which is the open side the camera shoots
    // from — so their faces are to the viewer. Expressions are the day's "looks alive"
    // check, and a queue showing the backs of four heads would hide all of it. Each one
    // is turned a little differently so the line is not four statues facing identically.
    facing: [index % 2 ? 0.22 : -0.18, 0, 1],
  };
}