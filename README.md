# GateCraft — Digital Logic Simulator

GateCraft is a fixed-grid digital logic workbench built with **Vanilla HTML, CSS, JavaScript and SVG**. It has no framework, graph library, build step or runtime dependency.

## Run it

Open `index.html` in a modern browser. For the most reliable file-import/export behaviour, serve the folder locally:

```bash
cd gatecraft
python -m http.server 8000
```

Then visit `http://localhost:8000`.

## Controls

- Choose **Toggle, AND, OR, NOT, XOR or LED**, then click the board to place it.
- Drag a component to move it. Click a Toggle component to switch its input between LOW and HIGH.
- Click an output pin, then an input pin, to connect them. Each input accepts one driver; connecting a new wire replaces its previous wire.
- Click a wire to remove it. Select a component and use **Delete selected**, the Delete/Backspace key, or right-click it to remove it and all connected wires.
- Use **Play/Pause**, **Step**, and **Speed** to control simulation.
- Use **Load half adder**, **Load SR latch**, or **Load oscillator** to load a demonstration circuit.
- Export the board to JSON or import a previously exported JSON file. The current circuit is also autosaved in `localStorage`.

HIGH signals are shown in amber; LOW signals are shown in muted blue-grey.

## Simulation model

`stepSimulation()` is a discrete, double-buffered tick:

1. It builds `inputMap` from the current `wires[].value` values. These are the values committed at the end of the previous tick.
2. It evaluates every gate into `nextGateOutputs`. No gate can see another gate's newly calculated output during this pass.
3. It prepares `nextWireValues` from those new gate outputs.
4. Only after all gates have been evaluated does it commit the gate outputs and wire values.

This makes feedback a normal graph dependency across ticks, rather than a recursive function call. There is no recursive `getOutput()` evaluation, so a feedback circuit cannot cause a JavaScript call-stack overflow.

### Walking through the SR latch preset

The preset uses cross-coupled NOR-style gates made from OR + NOT pairs. The top Toggle is Set (`S=1` initially), the lower Toggle is Reset (`R=0`). The bottom NOT output is `Q`; the top NOT output is `Qbar`.

At the start, every wire has value 0.

- **Tick 1:** both OR gates read the old zero wire values, so both OR outputs are 0. Both NOT gates therefore calculate 1. The input wires are committed as `S=1` and `R=0`; the feedback wires are committed as `Q=1` and `Qbar=1`.
- **Tick 2:** the top OR reads `S=1` and the previous `Q=1`, so it calculates 1. The bottom OR reads `R=0` and the previous `Qbar=1`, so it also calculates 1. The NOT gates still read the OR wires from the previous tick (both 0), so both NOT outputs remain 1.
- **Tick 3:** both NOT gates now read OR values of 1 and calculate 0.
- **Following ticks:** the cross-coupled network settles to `Q=1`, `Qbar=0` while Set remains asserted. Turning Set off leaves the latch holding its state.

If the code wrote directly into `wires[].value` while iterating through the gates, later gates could see newly calculated values while earlier gates had read old values. The outcome would then depend on gate array order, rather than on a consistent simulation tick. The two buffers prevent that within-tick race.

## Graph cleanup and ID handling

`removeGate(id)` removes the gate and filters out every wire whose `from` or `to` matches that gate. It also clears selection and a pending wire source if either points to the deleted gate. `deleteGate(id)` saves the updated graph and calls `render()`, which rebuilds the SVG layer without the removed gate, pins, wire paths or wire hit targets.

Gate IDs use `g<number>` and wire IDs use `w<number>`, generated from the shared `seq` counter. On import, `validate()` checks the ID format and uniqueness across both collections. `load()` finds the highest imported numeric suffix and advances `seq` to at least that number plus one (or the file's valid `nextId`, if higher), preventing newly placed components from reusing imported IDs.

## JSON format

The exported document has this shape:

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

`gates` stores component identity, type, snapped board position and Toggle state. `wires` stores a directed connection from a source gate to a destination gate's numbered input pin. Runtime signal values are recalculated by the simulator and are not persisted. The `version` field identifies the format; `nextId` preserves the next shared ID counter.

Imports are validated before replacing the current circuit. Validation checks supported gate types, ID formats and uniqueness, finite positions, valid source/destination references, output/input pin compatibility, one driver per input, and a valid `nextId`. Invalid imports leave the current board unchanged.

## Challenge checklist

- [x] Fixed-grid SVG workspace, rendered without external libraries
- [x] Place, drag and delete all six required component types
- [x] Output-to-input wiring and click-to-delete wires
- [x] HIGH/LOW indication on pins, wires and LEDs
- [x] Play, Pause, Single-Step and adjustable tick speed
- [x] Double-buffered feedback-safe simulation
- [x] SR latch and self-feedback oscillator demonstration presets
- [x] Connected-wire cleanup when deleting a gate
- [x] JSON export/import and `localStorage` autosave
- [x] Import validation and collision-safe IDs

## Screenshots

See [`screenshots/gatecraft-workspace.png`](screenshots/gatecraft-workspace.png) for the half-adder workspace and [`screenshots/sr-latch-set-state.png`](screenshots/sr-latch-set-state.png) for the SR latch after settling with Set asserted.

## Implementation files

- `index.html` — application structure and SVG board
- `style.css` — dark workspace styling and signal-state colours
- `app.js` — graph editing, rendering, simulation, presets and persistence
