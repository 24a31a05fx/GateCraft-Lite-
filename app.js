(() => {
  'use strict';

  const GRID = 20, BW = 1200, BH = 700, GW = 80, GH = 60;
  const KEY = 'gatecraft.board.v1';
  const SPEC = {
    INPUT: { ins: 0, out: true, name: 'Toggle' },
    AND:   { ins: 2, out: true, name: 'AND' },
    OR:    { ins: 2, out: true, name: 'OR' },
    XOR:   { ins: 2, out: true, name: 'XOR' },
    NOT:   { ins: 1, out: true, name: 'NOT' },
    LED:   { ins: 1, out: false, name: 'LED' }
  };

  const $ = (id) => document.getElementById(id);
  const board = $('board'), layer = $('layer');

  let gates = [], wires = [];
  let seq = 1;                       // one counter shared by gate and wire ids
  let armed = null, pending = null, selected = null;
  let running = true, speed = 4, tickCount = 0, timer = null;
  let drag = null, mouse = { x: 0, y: 0 };

  const say = (msg) => { $('status').textContent = msg; };
  const snap = (v, max) => Math.min(max, Math.max(0, Math.round(v / GRID) * GRID));
  const gateById = (id) => gates.find((g) => g.id === id);
  const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

  // ---------- geometry ----------
  function pinLocal(g, kind, i = 0) {
    if (kind === 'out') return { x: GW, y: GH / 2 };
    return { x: 0, y: SPEC[g.type].ins === 2 ? (i ? 42 : 18) : GH / 2 };
  }
  function pinPos(g, kind, i) {
    const p = pinLocal(g, kind, i);
    return { x: g.x + p.x, y: g.y + p.y };
  }
  function curve(a, b) {
    if (a.x > b.x && Math.abs(a.y - b.y) < GH) {
      const side = Math.min(a.y, b.y) >= GH + 12 ? -1 : 1;
      const archY = (side < 0 ? Math.min(a.y, b.y) : Math.max(a.y, b.y)) + side * (GH / 2 + 30);
      const outX = a.x + 48, inX = b.x - 48, midX = (a.x + b.x) / 2;
      return `M${a.x} ${a.y}C${outX} ${a.y} ${outX} ${archY} ${midX} ${archY}C${inX} ${archY} ${inX} ${b.y} ${b.x} ${b.y}`;
    }
    const dx = Math.max(40, Math.abs(b.x - a.x) / 2);
    return `M${a.x} ${a.y}C${a.x + dx} ${a.y} ${b.x - dx} ${b.y} ${b.x} ${b.y}`;
  }
  function toBoard(e) {
    const r = board.getBoundingClientRect();
    return { x: (e.clientX - r.left) * BW / r.width, y: (e.clientY - r.top) * BH / r.height };
  }

  // ---------- graph edits ----------
  function addGate(type, x, y) {
    const g = { id: 'g' + seq++, type, x, y, on: false, out: 0 };
    gates.push(g);
    return g;
  }
  function addWire(from, to, pin) {
    // an input pin takes a single driver, so a new wire replaces the old one
    wires = wires.filter((w) => !(w.to === to && w.pin === pin));
    wires.push({ id: 'w' + seq++, from, to, pin, value: 0 });
  }
  function removeGate(id) {
    const before = wires.length;
    wires = wires.filter((w) => w.from !== id && w.to !== id);
    gates = gates.filter((g) => g.id !== id);
    if (selected === id) selected = null;
    if (pending === id) pending = null;
    if (drag && drag.id === id) drag = null;
    return before - wires.length;
  }

  // ---------- simulation ----------
  function evaluateGate(g, ins) {
    switch (g.type) {
      case 'AND': return ins[0] & ins[1];
      case 'OR': return ins[0] | ins[1];
      case 'XOR': return ins[0] ^ ins[1];
      case 'NOT': return ins[0] ? 0 : 1;
      case 'INPUT': return g.on ? 1 : 0;
      case 'LED': return ins[0];
    }
    return 0;
  }

  // Double buffered: every gate reads wire.value (last tick), results go into
  // `next`, and only after all gates are done do we commit and refresh the wires.
  function stepSimulation() {
    // Read only the committed (previous-tick) wire values during this pass.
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

    // Prepare wire values from the new gate outputs, but do not expose them
    // until every gate has finished reading the previous tick.
    const nextWireValues = new Map();
    for (const w of wires) nextWireValues.set(w.id, nextGateOutputs.get(w.from) ?? 0);

    for (const g of gates) g.out = nextGateOutputs.get(g.id) ?? 0;
    for (const w of wires) w.value = nextWireValues.get(w.id) ?? 0;
    tickCount++;
  }

  function restartTimer() {
    clearInterval(timer);
    if (running) timer = setInterval(() => { stepSimulation(); render(); }, 1000 / speed);
  }

  // ---------- rendering ----------
  function render() {
    let s = '';
    for (const w of wires) {
      const a = gateById(w.from), b = gateById(w.to);
      const d = curve(pinPos(a, 'out'), pinPos(b, 'in', w.pin));
      s += `<g data-wire="${w.id}"><path class="wire ${w.value ? 'hi' : 'lo'}" d="${d}"/><path class="wire-hit" d="${d}"/></g>`;
    }
    if (pending && gateById(pending)) {
      s += `<path class="wire pending" d="${curve(pinPos(gateById(pending), 'out'), mouse)}"/>`;
    }
    for (const g of gates) s += gateMarkup(g);
    layer.innerHTML = s;
    $('stats').textContent = `tick ${tickCount}, ${plural(gates.length, 'gate')}, ${plural(wires.length, 'wire')}`;
  }

  function gateMarkup(g) {
    const spec = SPEC[g.type];
    let s = `<g class="gate${g.id === selected ? ' sel' : ''}" data-gate="${g.id}" transform="translate(${g.x} ${g.y})">`;
    s += `<rect class="body" width="${GW}" height="${GH}" rx="6"/>`;
    if (g.type === 'LED') {
      s += `<circle class="led ${g.out ? 'hi' : 'lo'}" cx="40" cy="30" r="14"/>`;
    } else if (g.type === 'INPUT') {
      s += `<rect class="track ${g.on ? 'hi' : 'lo'}" x="18" y="22" width="44" height="16" rx="8"/>`;
      s += `<circle class="knob" cx="${g.on ? 54 : 26}" cy="30" r="9"/>`;
    } else {
      s += `<text class="label" x="40" y="35">${spec.name}</text>`;
    }
    for (let i = 0; i < spec.ins; i++) {
      const w = wires.find((w) => w.to === g.id && w.pin === i);
      const p = pinLocal(g, 'in', i);
      s += `<g data-pin="in" data-gate="${g.id}" data-idx="${i}"><circle class="pin-hit" cx="${p.x}" cy="${p.y}" r="11"/><circle class="pin ${w && w.value ? 'hi' : 'lo'}" cx="${p.x}" cy="${p.y}" r="5"/></g>`;
    }
    if (spec.out) {
      const p = pinLocal(g, 'out');
      s += `<g data-pin="out" data-gate="${g.id}"><circle class="pin-hit" cx="${p.x}" cy="${p.y}" r="11"/><circle class="pin ${g.out ? 'hi' : 'lo'}" cx="${p.x}" cy="${p.y}" r="5"/></g>`;
    }
    return s + '</g>';
  }

  // ---------- pointer handling ----------
  board.addEventListener('pointerdown', (e) => {
    if (e.button === 2) return;
    const t = e.target, p = toBoard(e);
    mouse = p;

    if (armed) {
      const g = addGate(armed, snap(p.x - GW / 2, BW - GW), snap(p.y - GH / 2, BH - GH));
      selected = g.id;
      say(`Placed ${SPEC[g.type].name}. Click the board again to add another, Esc to stop.`);
      save(); render();
      return;
    }

    const pinEl = t.closest('[data-pin]');
    if (pinEl) {
      const gid = pinEl.dataset.gate;
      if (pinEl.dataset.pin === 'out') {
        pending = pending === gid ? null : gid;
        say(pending ? 'Click an input pin to finish the wire.' : 'Wire cancelled.');
      } else if (pending) {
        addWire(pending, gid, +pinEl.dataset.idx);
        pending = null;
        say('Wire connected.');
        save();
      }
      render();
      return;
    }

    const wireEl = t.closest('[data-wire]');
    if (wireEl) {
      wires = wires.filter((w) => w.id !== wireEl.dataset.wire);
      say('Wire deleted.');
      save(); render();
      return;
    }

    const gateEl = t.closest('[data-gate]');
    if (gateEl) {
      const g = gateById(gateEl.dataset.gate);
      selected = g.id;
      drag = { id: g.id, offX: p.x - g.x, offY: p.y - g.y, sx: p.x, sy: p.y, moved: false };
      board.setPointerCapture(e.pointerId);
    } else {
      selected = null;
      pending = null;
    }
    render();
  });

  board.addEventListener('pointermove', (e) => {
    mouse = toBoard(e);
    if (drag) {
      if (Math.hypot(mouse.x - drag.sx, mouse.y - drag.sy) > 4) drag.moved = true;
      if (drag.moved) {
        const g = gateById(drag.id);
        if (!g) { drag = null; return; }
        g.x = snap(mouse.x - drag.offX, BW - GW);
        g.y = snap(mouse.y - drag.offY, BH - GH);
        render();
      }
    } else if (pending) {
      render();
    }
  });

  board.addEventListener('pointerup', () => {
    if (!drag) return;
    const g = gateById(drag.id);
    if (g && !drag.moved && g.type === 'INPUT') g.on = !g.on;
    drag = null;
    save(); render();
  });

  board.addEventListener('pointercancel', () => {
    drag = null;
    render();
  });

  board.addEventListener('contextmenu', (e) => {
    const el = e.target.closest('[data-gate]');
    if (!el) return;
    e.preventDefault();
    deleteGate(el.dataset.gate);
  });

  function deleteGate(id) {
    const g = gateById(id);
    if (!g) return;
    const n = removeGate(id);
    say(`Removed ${SPEC[g.type].name} and ${plural(n, 'attached wire')}.`);
    save(); render();
  }

  document.addEventListener('keydown', (e) => {
    if (e.target.matches('input, select')) return;
    if (e.key === 'Escape') { setArmed(null); pending = null; render(); }
    if ((e.key === 'Delete' || e.key === 'Backspace') && selected) { e.preventDefault(); deleteGate(selected); }
  });

  // ---------- toolbar ----------
  function setArmed(type) {
    armed = type;
    if (type) pending = null;
    board.classList.toggle('armed', !!type);
    document.querySelectorAll('#palette button').forEach((b) => b.classList.toggle('on', b.dataset.type === type));
    if (type) {
      say(`Click the board to place ${SPEC[type].name}.`);
      render();
    }
  }
  $('palette').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (b) setArmed(armed === b.dataset.type ? null : b.dataset.type);
  });
  $('btn-delete').onclick = () => selected ? deleteGate(selected) : say('Select a gate first.');
  $('btn-clear').onclick = () => { gates = []; wires = []; selected = pending = drag = null; tickCount = 0; say('Board cleared.'); save(); render(); };
  $('btn-play').onclick = () => {
    running = !running;
    $('btn-play').textContent = running ? 'Pause' : 'Play';
    restartTimer();
  };
  $('btn-step').onclick = () => {
    if (running) $('btn-play').click();
    stepSimulation(); render();
  };
  $('speed').oninput = (e) => {
    speed = +e.target.value;
    $('speed-out').textContent = speed + '/s';
    restartTimer();
  };

  // ---------- presets ----------
  // gates: [type, x, y, on]   wires: [fromIndex, toIndex, inputPin]
  const PRESETS = {
    half: {
      gates: [['INPUT', 80, 160], ['INPUT', 80, 320], ['XOR', 340, 160], ['AND', 340, 320], ['LED', 600, 160], ['LED', 600, 320]],
      wires: [[0, 2, 0], [1, 2, 1], [0, 3, 0], [1, 3, 1], [2, 4, 0], [3, 5, 0]],
      note: 'Half adder loaded: top LED is the sum, bottom LED is the carry.'
    },
    latch: {
      // Q = NOT(OR(R, Qbar)), Qbar = NOT(OR(S, Q)); S starts on so it settles to Q=1
      gates: [['INPUT', 60, 100, 1], ['INPUT', 60, 380], ['OR', 260, 380], ['NOT', 420, 380], ['OR', 260, 100], ['NOT', 420, 100], ['LED', 600, 380], ['LED', 600, 100]],
      wires: [[1, 2, 0], [5, 2, 1], [2, 3, 0], [3, 6, 0], [0, 4, 0], [3, 4, 1], [4, 5, 0], [5, 7, 0]],
      note: 'SR latch loaded (top = Set, bottom = Reset). Turn Set off and the output holds.'
    },
    osc: {
      gates: [['NOT', 240, 220], ['LED', 460, 220]],
      wires: [[0, 0, 0], [0, 1, 0]],
      note: 'A NOT gate fed by its own output blinks every tick.'
    }
  };
  document.querySelectorAll('[data-preset]').forEach((b) => {
    b.onclick = () => { build(PRESETS[b.dataset.preset]); say(PRESETS[b.dataset.preset].note); save(); render(); };
  });
  function build(def) {
    gates = []; wires = []; seq = 1; tickCount = 0; selected = pending = drag = null;
    const ids = def.gates.map(([type, x, y, on]) => { const g = addGate(type, x, y); g.on = !!on; return g.id; });
    def.wires.forEach(([a, b, pin]) => addWire(ids[a], ids[b], pin));
  }

  // ---------- save / load ----------
  function serialize() {
    return {
      version: 1,
      nextId: seq,
      gates: gates.map(({ id, type, x, y, on }) => ({ id, type, x, y, on })),
      wires: wires.map(({ id, from, to, pin }) => ({ id, from, to, pin }))
    };
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(serialize())); } catch (_) { /* storage may be blocked */ }
  }
  function validate(d) {
    if (!d || !Array.isArray(d.gates) || !Array.isArray(d.wires)) {
      throw new Error('file needs "gates" and "wires" arrays');
    }
    if (d.version !== 1) throw new Error('unsupported or missing circuit version');
    if (d.gates.length > 1000 || d.wires.length > 5000) throw new Error('circuit is too large');
    const allIds = new Set();
    const gateMap = new Map();
    const drivenPins = new Set();

    for (const g of d.gates) {
      if (!g || typeof g !== 'object' || !SPEC[g.type]) throw new Error('unknown gate type');
      if (typeof g.id !== 'string' || !/^g[1-9]\d*$/.test(g.id) || allIds.has(g.id)) {
        throw new Error('missing, invalid, or duplicate gate id');
      }
      const num = Number(g.id.slice(1));
      if (!Number.isSafeInteger(num) || num >= Number.MAX_SAFE_INTEGER) {
        throw new Error('gate id is out of safe range');
      }
      if (!Number.isFinite(g.x) || !Number.isFinite(g.y)) throw new Error('gate ' + g.id + ' has no valid position');
      if (g.on !== undefined && typeof g.on !== 'boolean') throw new Error('gate ' + g.id + ' has an invalid input state');
      allIds.add(g.id);
      gateMap.set(g.id, g);
    }

    for (const w of d.wires) {
      if (!w || typeof w !== 'object' || typeof w.id !== 'string' ||
          !/^w[1-9]\d*$/.test(w.id) || allIds.has(w.id)) {
        throw new Error('missing, invalid, or duplicate wire id');
      }
      const num = Number(w.id.slice(1));
      if (!Number.isSafeInteger(num) || num >= Number.MAX_SAFE_INTEGER) {
        throw new Error('wire id is out of safe range');
      }
      const src = gateMap.get(w.from);
      const dst = gateMap.get(w.to);
      if (!src || !dst) throw new Error('wire ' + w.id + ' points at a missing gate');
      if (!SPEC[src.type].out || !Number.isInteger(w.pin) ||
          w.pin < 0 || w.pin >= SPEC[dst.type].ins) {
        throw new Error('wire ' + w.id + ' uses a pin that does not exist');
      }
      const pinKey = w.to + ':' + w.pin;
      if (drivenPins.has(pinKey)) throw new Error('input ' + pinKey + ' has more than one wire');
      drivenPins.add(pinKey);
      allIds.add(w.id);
    }

    if (d.nextId !== undefined && (!Number.isSafeInteger(d.nextId) || d.nextId < 1)) {
      throw new Error('nextId must be a positive safe integer');
    }
  }
  function load(d) {
    validate(d);
    gates = d.gates.map((g) => ({ id: g.id, type: g.type, x: snap(g.x, BW - GW), y: snap(g.y, BH - GH), on: !!g.on, out: 0 }));
    wires = [];
    for (const w of d.wires) addWireRaw(w);
    // continue numbering after the highest id in the file so new parts never collide
    const top = [...d.gates, ...d.wires].reduce((m, o) => Math.max(m, Number(o.id.slice(1)) || 0), 0);
    seq = Math.max(top + 1, d.nextId || 1, 1);
    selected = pending = drag = null; tickCount = 0;
  }
  function addWireRaw(w) {
    wires = wires.filter((x) => !(x.to === w.to && x.pin === w.pin));
    wires.push({ id: String(w.id), from: w.from, to: w.to, pin: w.pin, value: 0 });
  }

  $('btn-export').onclick = () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(serialize(), null, 2)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url; a.download = 'gatecraft-circuit.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 500);
    say('Exported gatecraft-circuit.json.');
  };
  $('file').onchange = (e) => {
    const f = e.target.files[0];
    if (!f) return;
    const r = new FileReader();
    r.onload = () => {
      try { load(JSON.parse(r.result)); say('Imported ' + f.name + '.'); save(); render(); }
      catch (err) { say('Import failed: ' + err.message); }
    };
    r.onerror = () => say('Import failed: the selected file could not be read.');
    r.readAsText(f);
    e.target.value = '';
  };

  // ---------- boot ----------
  try {
    const stored = localStorage.getItem(KEY);
    if (stored) { load(JSON.parse(stored)); say('Restored your last board.'); }
    else { build(PRESETS.half); say(PRESETS.half.note); }
  } catch (err) {
    build(PRESETS.half);
    say('Saved board was invalid; loaded the half-adder preset instead.');
    save();
  }
  window.addEventListener('beforeunload', save);
  render();
  restartTimer();
})();
