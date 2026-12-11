import * as THREE from "three";

// The hall: the room every level is seated in. Simple shapes only, built around the
// origin and measured in metres. The walls, floor, lights and decor are fixed; the
// tables come from the level being played, so level 12's four tables need no change
// here. `buildHall` returns the centre and radius of a bounding sphere around the
// seating, which is what the fixed camera frames.

export const HALL = { width: 26, depth: 20, wallHeight: 12 };

const TABLE = {
  height: 0.74,
  radius: 1.25,
  // The depth every table sits at: the line the fairy-light swags hang above, so the
  // lamp over each table lands on the table rather than in front of it.
  rowZ: -1.4,
  // How far apart tables stand while there is room for it. Two tables get the roomy
  // spacing the hall was framed at; more tables tighten it (see `layout`).
  spacing: 8.6,
};

// A chair's centre sits `orbit` from its table's centre, and the chair itself is half a
// metre wide. `angles` sets the chairs at the diagonals for a four-top so none of them
// hides behind the table from the fixed camera; other seat counts spread evenly, with
// the same +0.5 offset that puts a four-top exactly on the diagonals.
const SEAT = { orbit: 1.72, chairHalf: 0.27, wallGap: 1.0 };

// How close the pointer's floor point must come to a chair for a drop to land on it.
// Halfway between the table's edge and a chair's centre, plus about a body's width, so
// a drop aimed at a chair counts without a neighbouring chair's reach stealing it.
export const TABLE_DROP_RADIUS = (TABLE.radius + SEAT.orbit) / 2 + 0.42;

const COLORS = {
  floor: 0xb08055,
  wall: 0xd8bd9c,
  cloth: 0xf7f1e6,
  wood: 0x8f6039,
  seat: 0xe2cba6,
  warmBulb: 0xffd9a0,
  marigold: 0xf5a623,
  // The floor ring under a table at dinner: green means this table is fine, red means a
  // rule broke here. Colour is never the only signal (see the angry face and the plate),
  // but it is the one that carries across the whole hall at a glance.
  ringHappy: 0x8fd694,
  ringAngry: 0xf25f5c,
};

// One row of tables, centred on the hall's centre line and all at the same depth. The
// spacing stays at TABLE.spacing while it fits and shrinks as tables are added: the hall
// is 26 m wide and the walls do not move for level 12's four tables, so the gap is what
// gives. `widest` is the spacing at which the outermost chairs just clear the walls.
function layout(levelTables) {
  const count = levelTables.length;
  const chairReach = SEAT.orbit + SEAT.chairHalf;
  const widest = (HALL.width - 2 * SEAT.wallGap - 2 * chairReach) / Math.max(1, count - 1);
  const spacing = Math.min(TABLE.spacing, widest);
  const first = -((count - 1) / 2) * spacing;
  return levelTables.map((table, index) => ({
    ...table,
    index,
    x: first + index * spacing,
    z: TABLE.rowZ,
  }));
}

export function buildHall(scene, levelTables) {
  const hall = new THREE.Group();
  scene.add(hall);

  const tables = layout(levelTables);

  // The docs ask for reused geometries and materials, so each one is made once here
  // and shared by every mesh that needs it.
  const materials = {
    floor: new THREE.MeshStandardMaterial({ color: COLORS.floor, roughness: 0.85 }),
    wall: new THREE.MeshStandardMaterial({ color: COLORS.wall, roughness: 0.95 }),
    // Double-sided so the open-ended tablecloth reads from inside as well as outside.
    cloth: new THREE.MeshStandardMaterial({ color: COLORS.cloth, roughness: 0.9, side: THREE.DoubleSide }),
    wood: new THREE.MeshStandardMaterial({ color: COLORS.wood, roughness: 0.7 }),
    seat: new THREE.MeshStandardMaterial({ color: COLORS.seat, roughness: 0.85 }),
    // The floor ring that says which table is speaking, and whether it is happy. One
    // material per mood rather than per table: the ring's colour is its whole message, so
    // four tables sharing two materials is right, and it means flipping a table's mood
    // swaps a reference instead of allocating.
    //
    // Unlit (MeshBasicMaterial) on purpose: a lamp-lit ring would come out dimmer at the
    // hall's ends than in the middle, and a signal that fades toward the walls reads as a
    // bug. Semi-transparent with depthWrite off, so it glows over the floorboards instead
    // of z-fighting with them. Showing and hiding is `visible`, not opacity, so the two
    // materials are made once and never written to during play.
    ringHappy: new THREE.MeshBasicMaterial({
      color: COLORS.ringHappy, transparent: true, opacity: 0.62, depthWrite: false,
    }),
    ringAngry: new THREE.MeshBasicMaterial({
      color: COLORS.ringAngry, transparent: true, opacity: 0.72, depthWrite: false,
    }),
  };

  const geometry = {
    floor: new THREE.PlaneGeometry(HALL.width, HALL.depth),
    backWall: new THREE.BoxGeometry(HALL.width + 1, HALL.wallHeight, 0.4),
    sideWall: new THREE.BoxGeometry(0.4, HALL.wallHeight, HALL.depth),
    tableTop: new THREE.CylinderGeometry(TABLE.radius, TABLE.radius, 0.08, 40),
    tableCloth: new THREE.CylinderGeometry(TABLE.radius, TABLE.radius * 0.9, TABLE.height, 40, 1, true),
    chairSeat: new THREE.CylinderGeometry(0.27, 0.27, 0.07, 20),
    chairBack: new THREE.BoxGeometry(0.56, 0.52, 0.08),
    chairLeg: new THREE.CylinderGeometry(0.055, 0.16, 0.44, 12),
    bulb: new THREE.SphereGeometry(0.055, 8, 6),
    // A flat ring for the floor under a table, wide enough to sit outside the chairs that
    // orbit it, so the table it marks is not half-hidden by its own diners.
    tableRing: new THREE.RingGeometry(TABLE.radius + 0.1, TABLE.radius + 0.9, 48),
  };

  const floor = new THREE.Mesh(geometry.floor, materials.floor);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  hall.add(floor);

  const backWall = new THREE.Mesh(geometry.backWall, materials.wall);
  backWall.position.set(0, HALL.wallHeight / 2, -HALL.depth / 2 - 0.2);
  backWall.receiveShadow = true;
  hall.add(backWall);

  // Only the back and two side walls: the camera looks in from the open fourth side.
  for (const side of [-1, 1]) {
    const wall = new THREE.Mesh(geometry.sideWall, materials.wall);
    wall.position.set(side * (HALL.width / 2 + 0.2), HALL.wallHeight / 2, 0);
    wall.receiveShadow = true;
    hall.add(wall);
  }

  const seats = [];

  // One floor ring per table, sitting just above the floor so it does not z-fight with it,
  // and flat (rotated to lie on the ground) rather than standing up like a hoop.
  const rings = tables.map((table) => {
    const ring = new THREE.Mesh(geometry.tableRing, materials.ringHappy);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(table.x, 0.012, table.z);
    ring.visible = false;
    hall.add(ring);
    return ring;
  });

  for (const table of tables) {
    const cloth = new THREE.Mesh(geometry.tableCloth, materials.cloth);
    cloth.position.set(table.x, TABLE.height / 2, table.z);
    cloth.castShadow = true;
    cloth.receiveShadow = true;
    hall.add(cloth);

    const top = new THREE.Mesh(geometry.tableTop, materials.cloth);
    top.position.set(table.x, TABLE.height, table.z);
    top.castShadow = true;
    top.receiveShadow = true;
    hall.add(top);

    for (let seatIndex = 0; seatIndex < table.seats; seatIndex++) {
      const angle = ((seatIndex + 0.5) * 2 * Math.PI) / table.seats;
      const chair = new THREE.Group();
      chair.position.set(table.x + Math.cos(angle) * SEAT.orbit, 0, table.z + Math.sin(angle) * SEAT.orbit);
      // Turn the chair to face its table. A y-rotation of `a` sends the chair's local
      // +z to (sin a, 0, cos a), so setting it to (90° - angle) points +z away from the
      // table — which puts the backrest on the far side and the seat opening inward.
      chair.rotation.y = Math.PI / 2 - angle;

      const seat = new THREE.Mesh(geometry.chairSeat, materials.seat);
      seat.position.y = 0.46;
      const back = new THREE.Mesh(geometry.chairBack, materials.wood);
      back.position.set(0, 0.72, 0.28);
      const leg = new THREE.Mesh(geometry.chairLeg, materials.wood);
      leg.position.y = 0.22;

      for (const part of [seat, back, leg]) {
        part.castShadow = true;
        part.receiveShadow = true;
        chair.add(part);
      }

      hall.add(chair);
      // A chair a guest can be dropped on. Seats are matched by distance from the
      // pointer's floor point rather than by raycast, which is what the seating code
      // uses: a thin backrest is a hard thing to hit exactly, and a drop should land on
      // the chair the player aimed at, not on the sliver of wood under the cursor.
      seats.push({
        id: `${table.id}s${seatIndex + 1}`,
        table: table.index,
        index: seatIndex,
        x: chair.position.x,
        z: chair.position.z,
        // The direction from the table to this chair: the way a seated guest has its
        // back turned, so it faces the table.
        facing: new THREE.Vector3(Math.cos(angle), 0, Math.sin(angle)),
        occupant: null,
      });
    }
  }

  // Two swags of fairy lights and a marigold garland along the back wall. The swags run
  // the width of the hall rather than the width of the seating, so they stay where they
  // are as tables are added, and the light that hangs on them still lands on the tables.
  const tableRow = TABLE.rowZ;
  const swags = [
    strand(new THREE.Vector3(-12, 4.1, tableRow), new THREE.Vector3(12, 4.1, tableRow), 26, 0.55),
    strand(new THREE.Vector3(-12, 4.1, -6.4), new THREE.Vector3(12, 4.1, -6.4), 26, 0.55),
    strand(new THREE.Vector3(-11, 3.5, -9.2), new THREE.Vector3(11, 3.5, -9.2), 24, 0.3),
  ];
  addBulbs(hall, geometry.bulb, swags[0], COLORS.warmBulb, 1.9);
  addBulbs(hall, geometry.bulb, swags[1], COLORS.warmBulb, 1.9);
  addBulbs(hall, geometry.bulb, swags[2], COLORS.marigold, 1.7);

  // Lighting rig, counted once so the number of real lights never changes at runtime:
  //   1 hemisphere   — soft warm fill from above, casts nothing
  //   1 directional  — the key, and the only shadow caster in the game
  //   1 directional  — a weak fill from the other side, no shadow
  //   n point lights — one hung over each table, a fixed set, never added or switched off
  //
  // The fill is what stops a wall failing to read. The key comes from the right, so on
  // its own it lights the left wall and leaves the right one at a grazing angle, crushed
  // toward black; the fill crosses from the left and lifts it back to visible.
  hall.add(new THREE.HemisphereLight(0xffe0b8, 0x59392a, 0.5));

  const key = new THREE.DirectionalLight(0xfff0d8, 1.45);
  key.position.set(7, 13, 9);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  // The shadow box only covers the seating rather than the whole hall, which keeps the
  // shadow texels dense. It never moves and the camera is fixed, so shadow edges cannot
  // crawl while the player plays — there is nothing here that needs following. It is
  // sized from the seating, so four tables widen it rather than losing the shadows of
  // the chairs at the ends.
  const reach = Math.max(...tables.map((table) => Math.abs(table.x))) + SEAT.orbit + 0.7;
  const shadowBox = reach * 1.26;
  key.shadow.camera.left = -shadowBox;
  key.shadow.camera.right = shadowBox;
  key.shadow.camera.top = shadowBox;
  key.shadow.camera.bottom = -shadowBox;
  key.shadow.camera.near = 1;
  key.shadow.camera.far = 42;
  key.shadow.bias = -0.0006;
  key.shadow.normalBias = 0.03;
  hall.add(key);
  hall.add(key.target);

  const fill = new THREE.DirectionalLight(0xffe6c8, 1.15);
  fill.position.set(-9, 9, 13);
  hall.add(fill);
  hall.add(fill.target);

  // One real light per table, hung from the swag above it. An emissive bulb alone lights
  // nothing, so without these the strings would glow and the tables would stay flat.
  // The range is sized from the hang height: a light whose range ends around 2.3 times
  // its height still has useful power at the table top, and it stops well short of the
  // back wall, so no lamp paints a hotspot on it.
  for (const table of tables) {
    const lamp = new THREE.PointLight(0xffc98a, 15, 8, 2);
    lamp.position.set(table.x, 4.2, table.z);
    hall.add(lamp);
  }

  // The camera frames this sphere, derived from the layout so it tracks any change here.
  return {
    center: new THREE.Vector3(0, 1.1, tableRow - 0.9),
    radius: reach * 1.22,
    seats,
    // Where each table stands, so dinner can mark the one that is speaking and hang a
    // why-line over it without re-deriving the layout. `tables` is the laid-out list
    // (with x, z and index), not the raw level list.
    tables,
    // Light one table's floor ring. `mood` is "happy" or "angry", or null to put it out.
    //
    // Marks accumulate: a table judged unhappy stays red for the rest of the dinner, so
    // when the peace score appears the hall itself is still showing which tables went
    // wrong. Clearing every other ring would make the score a fact about the past that
    // the room no longer corroborates.
    mark(tableIndex, mood) {
      const ring = rings[tableIndex];
      if (!ring) return;
      ring.visible = Boolean(mood);
      if (mood) ring.material = mood === "happy" ? materials.ringHappy : materials.ringAngry;
    },
    clearMarks() {
      for (const ring of rings) ring.visible = false;
    },
    // Give the hall's GPU memory back. A level is built afresh each time one is chosen,
    // so without this every level played leaves a hall's worth of buffers and textures
    // behind — and a player working through twelve levels would carry all twelve at once.
    //
    // Three.js does not free these on its own: removing a mesh from the graph stops it
    // being drawn but leaves its geometry and material allocated, because the same
    // geometry is usually still in use elsewhere. Here nothing is shared across halls, so
    // everything under the group can go, collected through a Set because the same
    // geometry and material objects are used by many meshes — a chair's seat geometry is
    // one buffer shared by every chair, and disposing it once is enough.
    //
    // The bulb strands are InstancedMeshes whose material is made per strand inside
    // addBulbs, so they are picked up by the same traversal rather than tracked by hand.
    dispose() {
      const geometries = new Set();
      const materialsSeen = new Set();
      hall.traverse((object) => {
        if (object.geometry) geometries.add(object.geometry);
        const material = object.material;
        if (Array.isArray(material)) material.forEach((m) => materialsSeen.add(m));
        else if (material) materialsSeen.add(material);
        // The key light's shadow map is the single largest allocation in the hall — a
        // 2048x2048 depth texture — and it is not a geometry or a material, so the two
        // sets above would miss it and leave one per level played.
        object.shadow?.map?.dispose();
      });
      for (const g of geometries) g.dispose();
      for (const m of materialsSeen) m.dispose();
      scene.remove(hall);
    },
  };
}

// Points along a hung strand: a straight run from a to b that sags in the middle the
// way a real string does, deepest at the midpoint.
function strand(from, to, count, sag) {
  const points = [];
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    const point = new THREE.Vector3().lerpVectors(from, to, t);
    point.y -= Math.sin(Math.PI * t) * sag;
    points.push(point);
  }
  return points;
}

function addBulbs(parent, geometry, points, color, glow) {
  const material = new THREE.MeshStandardMaterial({
    color,
    emissive: color,
    emissiveIntensity: glow,
    roughness: 0.4,
  });
  const bulbs = new THREE.InstancedMesh(geometry, material, points.length);
  const matrix = new THREE.Matrix4();
  points.forEach((point, index) => {
    bulbs.setMatrixAt(index, matrix.makeTranslation(point.x, point.y, point.z));
  });
  bulbs.instanceMatrix.needsUpdate = true;
  bulbs.castShadow = false;
  parent.add(bulbs);
  return bulbs;
}