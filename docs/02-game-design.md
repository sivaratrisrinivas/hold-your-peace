# 02 — Game design

## Core loop (one level)

1. **Arrive:** guests wait at the hall door. A host voice sets the scene (level 1: *"Please, just get them seated before the speeches."*).
2. **Listen:** hover a guest → they say one gossip line (audio + subtitle). Each heard line adds entries to the **notebook**.
3. **Seat:** drag guests onto seats. They can be moved freely until dinner.
4. **Serve dinner:** button enabled once every guest is seated.
5. **Playout:** tables react one at a time (about 1.5 s each).
6. **Score + photo:** peace score, then a wedding group photo with a **Save photo** button. **Retry** or **Next**.

## Controls

- Mouse: hover to listen, drag to seat, click buttons.
- Keyboard: `R` retry, `N` next level, `Esc` menu, `Space` replay the last heard line.

## Rules (what makes a table good or bad)

| Rule | Meaning | If broken at dinner |
|---|---|---|
| `hates(a, b)` | a and b must not share a table. Can be one-way (only a knows). | Voiced fight, puffed faces, flying plate |
| `loves(a, b)` | a and b must share a table (couples). | Sulking reaction |
| `needsParent(kid, parent)` | kid must sit at parent's table | Kid cries |

Every rule must be **discoverable from gossip** in that level. Each level ships with a solution check (see Data).

## Scoring

- Each table is **happy** (no broken rules) or **not**.
- **Peace score** = 3 rings if all tables happy, 2 rings if one rule broken, 1 ring if two, 0 if more.
- Show *why* each bad table failed in one short line over the table after its playout (e.g. *"Meena and Lata haven't spoken since the property case."*). This is the readability safety net.

## Gossip types (introduced over levels)

| Type | Example | Notebook entry |
|---|---|---|
| **Self** | Meena: "If Lata sits with me, I'm leaving." | Meena ✗ Lata |
| **Love** | Arjun: "Don't you dare split me from Priya." | Arjun ♥ Priya |
| **Rumour** (level 3+) | Kavya: "Ravi and Kiran broke up in Goa. Don't put them together." | Ravi ✗ Kiran |
| **Unreliable** (level 7+) | Uncle Mohan: "Sunil hates everyone at table two!" — false | Sunil ✗ ? (marked "uncle says") |
| **Contradiction** (level 7+) | Sunil: "Mohan says that every wedding. I'm fine anywhere." | strikes through the uncle's entry |

## Notebook

- A side panel that lists only what has been **heard**. Icons + names: `✗` hates, `♥` loves, `👶→` needs parent.
- Unreliable claims show in grey with "uncle says".
- Hovering a notebook entry highlights both guests.

## Screens

1. **Title:** wedding invitation card, *Hold Your Peace — till dessert do us part*, **Start**. Loads in under 3 s.
2. **Level select:** 12 cards, rings earned shown.
3. **Level:** hall (fixed camera), tables, door queue, notebook, **Serve dinner** button.
4. **Results:** rings, why-lines, wedding photo, **Save photo**, **Retry**, **Next**.

## Levels (12, rising difficulty)

| # | Name | Guests / tables | New idea |
|---|---|---|---|
| 1 | First table | 4 / 2 | Hover to listen, drag to seat, one grudge |
| 2 | Lovebirds | 6 / 2 | `loves` rule |
| 3 | Rumour mill | 6 / 2 | Gossip about other guests |
| 4 | The kids | 8 / 2 | `needsParent` rule |
| 5 | One-way street | 8 / 3 | One-way grudges |
| 6 | Bigger hall | 10 / 3 | Two grudge chains at once |
| 7 | The uncle | 10 / 3 | Unreliable gossip + contradiction |
| 8 | Old flames | 10 / 3 | Exes + their new partners |
| 9 | Grapevine | 12 / 3 | Rumours that chain (A tells about B tells about C) |
| 10 | The quiet one | 12 / 4 | A guest who never talks — deduce from others |
| 11 | Full house | 14 / 4 | Everything, tighter seats |
| 12 | The big day | 16 / 4 | Everything; bride and groom's families both present |

**Cut order if short on time:** drop levels 10, 11, then 9, 8 (keep 1–7 + 12 → 8 levels).

## Data formats

Characters are a recurring family cast (about 16) reused across levels, so voices stay consistent.

`src/data/cast.json`
```json
[
  { "id": "meena", "name": "Meena Aunty", "voice": "meena", "color": "#E8A0BF", "size": 1.0 }
]
```

`src/data/levels/01.json`
```json
{
  "id": 1,
  "title": "First table",
  "intro": "host_l1_intro",
  "tables": [ { "id": "t1", "seats": 4 }, { "id": "t2", "seats": 4 } ],
  "guests": ["meena", "lata", "ravi", "priya"],
  "rules": [
    { "type": "hates", "a": "meena", "b": "lata", "oneWay": false, "why": "Meena and Lata haven't spoken since the property case." }
  ],
  "gossip": [
    { "speaker": "meena", "line": "l01_meena_1", "text": "If Lata sits with me, I'm leaving.", "reveals": [ { "type": "hates", "a": "meena", "b": "lata" } ], "reliable": true }
  ]
}
```

**Level check** (write as a small test, run on every level file): every rule is revealed by at least one reliable gossip line, and at least one seating makes every table happy.

## Feel

- Guests are rounded "blob" shapes with simple faces (3 expressions: calm, happy, angry). Squash-and-stretch on pick-up, drop and reactions. **No physics engine.**
- Warm, soft lighting. Decor: marigold strings, fairy lights, white tablecloths (Indian setting).
- Fights: face turns angry, body puffs up, a plate flies off in an arc, short particle burst.
