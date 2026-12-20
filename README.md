# GateCraft — Digital Logic Simulator

GateCraft is a fixed-grid digital logic workbench built with **Vanilla HTML, CSS, JavaScript, and SVG**. It has no frameworks, graph libraries, build steps, or runtime dependencies.

- **Live demo:** https://gatecraft-lite-nine.vercel.app/
- **Repository:** https://github.com/24a31a05fx/GateCraft-Lite-

## Run it locally

Open `index.html` in a modern browser. For the most reliable file-import/export behaviour, serve the folder locally:

```bash
cd GateCraft-Lite-
python -m http.server 8000
```

Then visit `http://localhost:8000`.

## Controls

- Choose **Toggle, AND, OR, NOT, XOR, or LED**, then click the board to place it. Press **Esc** (or click the active palette button again) to exit placement mode.
- Drag a component to move it on the `20px` grid. Click a **Toggle** component without dragging to switch its input between LOW (`0`) and HIGH (`1`).
- Click an **output pin**, then an **input pin**, to connect them. Each input accepts one driver; connecting a new wire replaces its previous wire.
- Same-row backward feedback wires (such as the self-fed **NOT** oscillator) arch cleanly over the gate body instead of running behind it.
- Click a wire to remove it. Select a component and use **Delete selected**, the `Delete`/`Backspace` key, or right-click it to remove it and all attached wires.
- Use **Play/Pause**, **Step**, and **Speed** (`1–20` ticks/s) to control simulation.
- Use **Load half adder**, **Load SR latch**, or **Load oscillator** to load a demonstration circuit.
- Export the board to JSON or import a previously exported JSON file. The current circuit autosaves to `localStorage`.

HIGH (`1`) signals are shown in amber (`#f2b53a`) with thicker wires and glowing LEDs; LOW (`0`) signals are shown in muted blue-grey (`#4a5c6e`).

## Screenshots

### Half Adder workspace (`tick 0`)
![GateCraft half adder workspace](screenshots/gatecraft-workspace.png)

### SR Latch settled with Set asserted (`tick 6`)
![GateCraft SR latch settled with Set asserted](screenshots/sr-latch-set-state.png)

## Simulation model

`stepSimulation()` in `app.js` runs a discrete, double-buffered tick:

```js
function stepSimulation() {
  const inputMap = new Map();
  for (const w of wires) inputMap.set(w.to + ':' + w.pin, w.value);

  const nextGateOutputs = new Map();
  for (const g of gates) {
    const inputs = [];
    for (let i = 0; i < SPEC[g.type].ins; i++) {
      inputs.push(inputMap.get(g.id + ':' + i) ?? 0);
    }
    nextGateOutputs.set(g.id, evaluateGate(g, inputs));
  }

  const nextWireValues = new Map();
  for (const w of wires) nextWireValues.set(w.id, nextGateOutputs.get(w.from) ?? 0);

  for (const g of gates) g.out = nextGateOutputs.get(g.id) ?? 0;
  for (const w of wires) w.value = nextWireValues.get(w.id) ?? 0;
  tickCount++;
}
```

1. It snapshots the committed `wires[].value` from the previous tick into `inputMap` (keyed by `"<gateId>:<pinIndex>"`).
2. It evaluates every gate into `nextGateOutputs` using only `inputMap` (and `g.on` for `INPUT` toggles).
3. It populates `nextWireValues` from `nextGateOutputs` without modifying `wires` yet.
4. Only after every gate has been evaluated does it commit `g.out`, `w.value`, and increment `tickCount`.

Because feedback flows across ticks instead of recursive `getOutput()` calls, stateful feedback circuits like the SR Latch and self-feeding NOT oscillator cannot cause a JavaScript call-stack overflow.

## README Questions

### Question 01 — Two-tick SR-Latch trace inside `stepSimulation()`

`PRESETS.latch` builds a cross-coupled NOR latch using `OR` + `NOT` pairs in this exact array order:

- Gates: `g1` = Set `INPUT` (`on: true`), `g2` = Reset `INPUT` (`on: false`), `g3` = bottom `OR`, `g4` = bottom `NOT` (`Q`), `g5` = top `OR`, `g6` = top `NOT` (`Qbar`), `g7` = bottom `LED` (`Q`), `g8` = top `LED` (`Qbar`).
- Wires: `w9` (`g2→g3:0`), `w10` (`g6→g3:1`), `w11` (`g3→g4:0`), `w12` (`g4→g7:0`), `w13` (`g1→g5:0`), `w14` (`g4→g5:1`), `w15` (`g5→g6:0`), `w16` (`g6→g8:0`).

At `tickCount === 0`, every `g.out` and `w.value` is `0`:

- **Tick 1 (`tickCount: 0 → 1`):**
  - `inputMap` captures all `0`s from the initial `wires[].value`.
  - Evaluating `gates` into `nextGateOutputs`: `g1 = 1` (since `g1.on` is `true`), `g2 = 0`, `g3 = OR(0, 0) = 0`, `g4 = NOT(0) = 1`, `g5 = OR(0, 0) = 0`, `g6 = NOT(0) = 1`, `g7 = 0`, `g8 = 0`.
  - `nextWireValues` maps source outputs: `w10 = 1`, `w12 = 1`, `w13 = 1`, `w14 = 1`, `w16 = 1`; `w9 = 0`, `w11 = 0`, `w15 = 0`.
  - Commit writes `g.out` and `w.value` from the two Maps; `tickCount` becomes `1`.
- **Tick 2 (`tickCount: 1 → 2`):**
  - `inputMap` reads the Tick 1 committed wire values: `g3:0 = 0`, `g3:1 = 1`, `g4:0 = 0`, `g5:0 = 1`, `g5:1 = 1`, `g6:0 = 0`, `g7:0 = 1`, `g8:0 = 1`.
  - `nextGateOutputs` computes: `g1 = 1`, `g2 = 0`, `g3 = OR(0, 1) = 1`, `g4 = NOT(0) = 1`, `g5 = OR(1, 1) = 1`, `g6 = NOT(0) = 1`, `g7 = 1`, `g8 = 1`.
  - `nextWireValues` sets all 8 wires except `w9` (`R→g3:0`) to `1`.
  - Commit updates `g.out` and `w.value`; `tickCount` becomes `2`.
- **Subsequent ticks (settling):** On Tick 3, both NOT gates (`g4`, `g6`) see `OR = 1` and drop to `0`. On Tick 4, `g3` sees `(R=0, Qbar=0)` and drops to `0`, while `g5` holds `1` because `S=1`. On Tick 5, `g4` (`Q`) returns to `1` while `g6` (`Qbar`) stays `0`. On Tick 6, `g7` (`LED Q`) lights up (`1`) and `g8` (`LED Qbar`) stays dark (`0`). Turning `S` (`g1`) off keeps `Q=1, Qbar=0` latched.

**What breaks without the second buffer (`nextGateOutputs` / `nextWireValues`)?**
If `stepSimulation()` updated `wires[].value` directly inside the `for (const g of gates)` loop, gates later in `gates` would read outputs computed during the *current* tick while earlier gates read values from the *previous* tick. In `PRESETS.latch`, `g3` and `g4` precede `g5` and `g6`, so on Tick 1 `g4` could immediately read `g3`'s newly written value, `g5` could read `g4`'s new value, and `g6` could read `g5`'s new value within a single tick. The simulation result would depend on gate array order instead of representing a consistent synchronous tick, causing race-like glitches and asymmetric settling.

### Question 02 — Deleting a gate with 3 attached wires & preventing ID collisions on JSON import

Suppose an `AND` gate `g3` has 3 attached wires (`w7` into `g3:0`, `w8` into `g3:1`, and `w11` from `g3` out), and the user deletes `g3` (via **Delete selected**, `Delete`/`Backspace`, or right-click). `deleteGate('g3')` calls `removeGate('g3')`, `say(...)`, `save()`, and `render()`:

1. **In state (`app.js`):**
   - `removeGate('g3')` records `before = wires.length`, then runs `wires = wires.filter((w) => w.from !== id && w.to !== id)` — removing all 3 wires (`w7`, `w8`, `w11`) so no dangling references remain — and returns `before - wires.length` (`3`).
   - `gates = gates.filter((g) => g.id !== id)` removes `g3`.
   - `selected`, `pending`, and `drag` are each reset to `null` if they pointed at `'g3'` (preventing stale selections, dangling pending-wire previews, or mid-drag `TypeError`s).
   - `save()` serializes the pruned `gates` and `wires` arrays and overwrites `localStorage` under `gatecraft.board.v1`.
2. **On screen (`index.html` / SVG):**
   - `say(...)` updates `#status` in the footer to `Removed AND and 3 attached wires.`.
   - `render()` rebuilds `<g id="layer">` from the updated arrays, removing `g3`'s `<g data-gate="g3">` (body rectangle, label, and all pin circles/hit targets), its `.sel` highlight ring, any dashed `.wire.pending` preview sourced from `g3`, and all 3 `<g data-wire="...">` groups (both visible `.wire` paths and invisible `.wire-hit` click targets).
   - `#stats` updates to the new `tickCount`, gate count, and wire count (with singular/plural wording such as `1 gate, 1 wire`).

**Preventing ID collisions after importing JSON:**
Gate IDs use `g<number>` and wire IDs use `w<number>`, generated from the shared counter `seq`.
1. Before modifying state, `validate(d)` checks every gate ID matches `/^g[1-9]\d*$/`, every wire ID matches `/^w[1-9]\d*$/`, every numeric suffix is a safe integer below `Number.MAX_SAFE_INTEGER`, no ID repeats across either collection (`allIds`), and `d.nextId` (if present) is a positive safe integer.
2. In `load(d)`:
   ```js
   const top = [...d.gates, ...d.wires].reduce(
     (m, o) => Math.max(m, Number(o.id.slice(1)) || 0),
     0
   );
   seq = Math.max(top + 1, d.nextId || 1, 1);
   ```
   For example, if an imported file has gates `g1`, `g2`, `g10` and wire `w12` (even if `nextId` is omitted or stale like `5`), `top` is `12`, so `seq` becomes `13`. The next placed gate receives `g13`, guaranteeing it cannot clash with any imported gate or wire ID.

## JSON format

Exported files (`gatecraft-circuit.json`) follow this schema:

```json
{
  "version": 1,
  "nextId": 12,
  "gates": [
    { "id": "g1", "type": "INPUT", "x": 80, "y": 160, "on": true }
  ],
  "wires": [
    { "id": "w2", "from": "g1", "to": "g2", "pin": 0 }
  ]
}
```

- `version`: format identifier (must be `1`).
- `nextId`: next shared numeric ID counter (optional on import; validated as a positive safe integer).
- `gates`: component ID, type (`INPUT`, `AND`, `OR`, `XOR`, `NOT`, `LED`), grid-snapped coordinates (`x`, `y`), and Toggle boolean (`on`).
- `wires`: directed connection from source gate `from` to destination gate `to`'s input index `pin`. Runtime signal values (`g.out`, `w.value`) and `tickCount` are recomputed by the simulator and not persisted.

`validate(d)` checks the schema, caps size (≤ 1000 gates, ≤ 5000 wires), uses a `gateMap` (`Map`) for O(1) endpoint lookups, enforces output→input pin compatibility and one driver per input, validates safe-integer ID ranges, and leaves the existing board untouched if anything fails.

## Challenge checklist

- [x] Fixed-grid SVG workspace, rendered without external libraries
- [x] Place, drag, and delete all six required component types
- [x] Output-to-input wiring and click-to-delete wires
- [x] HIGH/LOW indication on pins, wires, and LEDs
- [x] Play, Pause, Single-Step, and adjustable tick speed
- [x] Double-buffered feedback-safe simulation (no stack overflow)
- [x] Connected-wire cleanup when deleting a gate (including mid-drag safety)
- [x] One-click demo presets (Half Adder, SR Latch, Oscillator)
- [x] JSON export/import with validation, collision-safe IDs, and `localStorage` autosave
- [x] Zero console errors across wiring, deletion, presets, export/import, and reload
- [x] Simulation loop, JSON schema, Q1/Q2 answers, inline screenshots, and live site URL documented
- [ ] Optional: Clock Pulse component, Undo/Redo, or live Timing Diagram

## Implementation files

- `index.html` — toolbar, simulation controls, and fixed `1200×700` SVG board
- `style.css` — dark-mode IDE layout and HIGH/LOW signal colours
- `app.js` — graph state, routing, rendering, double-buffered tick engine, presets, and persistence
