/* Circuits for Chapter 6 Final Prep, in Circuit Bench's own model, so the bench draws them (views/schematic.js)
   and the bench's nodal solver checks them (core/solver.js). Positions are board pixels on the bench's 20 px grid.
   Pure; no DOM. */

import { createCircuit, addComponent, addWire } from '../../../circuit/js/core/netlist.js';
import { registry } from '../../../circuit/js/components/registry.js';
import { pinPos } from '../../../circuit/js/views/symbols.js';

const IDEAL = { r: 0, ilimit: null };

export function board() {
  const c = createCircuit();
  const add = (type, x, y, rot, params = {}, extra = {}) => addComponent(c, registry, type, params, { layout: { x, y, rot }, ...extra });
  const w = (a, b, bend = 'hv') => addWire(c, a, b, { layout: { bend } });
  const R = (id, x, y, rot, value) => add('resistor', x, y, rot, { R: value, Pmax: 0.25 }, { id });
  const V = (id, x, y, rot, value) => add('vsource', x, y, rot, { V: value, ...IDEAL }, { id });
  return { c, add, w, R, V };
}

export const clone = (circuit) => JSON.parse(JSON.stringify(circuit));
export const comp = (circuit, id) => circuit.components.find((x) => x.id === id);

/** A copy without some parts (and the wires on their pins). Builders never route a wire through a part that
    can be taken out, so nothing else comes loose. */
export function without(circuit, ids) {
  const c = clone(circuit);
  const gone = (t) => ids.some((id) => t.startsWith(`${id}.`));
  c.components = c.components.filter((x) => !ids.includes(x.id));
  c.wires = c.wires.filter((w) => !gone(w.a) && !gone(w.b));
  return c;
}

/** A copy for a solution figure: some parts faded (removed), some sources drawn as a short. */
export function figure(circuit, { ghost = [], short = [] } = {}) {
  const c = clone(circuit);
  for (const x of c.components) {
    if (ghost.includes(x.id)) x.thGhost = true;
    if (short.includes(x.id)) x.thShort = true;
  }
  return c;
}

/** Which way current through a two-pin part points on screen: '→', '←', '↓' or '↑'. i > 0 means pin a to pin b. */
export function arrowOf(c, i) {
  const pins = c.type === 'vsource' ? ['p', 'n'] : ['a', 'b'];
  const a = pinPos(c, pins[0]), b = pinPos(c, pins[1]);
  let dx = b[0] - a[0], dy = b[1] - a[1];
  if (i < 0) { dx = -dx; dy = -dy; }
  return Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? '→' : '←') : (dy > 0 ? '↓' : '↑');
}
export const isVertical = (c) => ((c.layout.rot || 0) % 2) === 1;
export const DIRS = { h: ['→', '←'], v: ['↓', '↑'] };
export const ENDS = { h: ['Left end +', 'Right end +'], v: ['Top end +', 'Bottom end +'] };
/** The + end of a resistor is where conventional current enters it. */
export const plusEnd = (arrow) => ({ '→': 'Left end +', '←': 'Right end +', '↓': 'Top end +', '↑': 'Bottom end +' }[arrow]);

/**
 * Superposition, the user's topology: V1 on the left, V2 on the right, R1 across the top left, R2 across the top
 * right, R3 from the center node down to the bottom rail (ground). flip1 / flip2 put that source's + at the bottom.
 */
export function superpositionCircuit({ V1, V2, R1, R2, R3, flip1 = false, flip2 = false }) {
  const { c, add, w, R, V } = board();
  V('V1', 100, 240, flip1 ? 2 : 0, V1);
  V('V2', 540, 240, flip2 ? 2 : 0, V2);
  R('R1', 220, 120, 0, R1);
  R('R2', 420, 120, 0, R2);
  R('R3', 320, 240, 1, R3);
  add('junction', 320, 120, 0, {}, { id: 'JC' });
  add('ground', 100, 340, 0, {}, { id: 'GND1' });
  const top1 = flip1 ? 'V1.n' : 'V1.p', bot1 = flip1 ? 'V1.p' : 'V1.n';
  const top2 = flip2 ? 'V2.n' : 'V2.p', bot2 = flip2 ? 'V2.p' : 'V2.n';
  w(top1, 'R1.a', 'vh'); w('R1.b', 'JC.j'); w('JC.j', 'R2.a'); w('JC.j', 'R3.a');
  w('R2.b', top2, 'hv');
  w(bot1, 'R3.b'); w('R3.b', bot2);       // the bottom rail runs through R3's lower pin (R3 is never taken out)
  w('GND1.g', bot1);
  return c;
}

/**
 * Thevenin, divider shape: VS, R1 from + to node X, R2 from X to the bottom rail, R3 from X to terminal A,
 * and the load RL from A to B (B is on the bottom rail).
 */
export function theveninDividerCircuit({ VS, R1, R2, R3, RL }) {
  const { c, add, w, R, V } = board();
  // top rail y 120, bottom rail y 300
  V('VS', 100, 200, 0, VS);
  R('R1', 200, 120, 0, R1);
  add('junction', 300, 120, 0, {}, { id: 'JX' });
  R('R2', 300, 200, 1, R2);
  R('R3', 400, 120, 0, R3);
  add('junction', 500, 120, 0, { name: 'A' }, { id: 'JA' });
  if (RL) R('RL', 500, 200, 1, RL);
  add('junction', 500, 300, 0, { name: 'B' }, { id: 'JB' });
  add('junction', 300, 300, 0, {}, { id: 'J0' });
  add('junction', 100, 300, 0, {}, { id: 'JG' });
  add('ground', 100, 340, 0, {}, { id: 'GND1' });
  w('VS.p', 'R1.a', 'vh'); w('R1.b', 'JX.j'); w('JX.j', 'R2.a'); w('JX.j', 'R3.a'); w('R3.b', 'JA.j');
  w('R2.b', 'J0.j'); w('VS.n', 'JG.j'); w('JG.j', 'J0.j'); w('J0.j', 'JB.j'); w('GND1.g', 'JG.j');
  if (RL) { w('JA.j', 'RL.a'); w('RL.b', 'JB.j'); }
  return c;
}

/** The bridge: R1 over R2 on the left (midpoint A), R3 over R4 on the right (B); optional RL from A to B. */
export function bridgeCircuit({ V, arms: [R1, R2, R3, R4], RL = null }) {
  const { c, add, w, R, V: Vs } = board();
  // the same layout as Circuit Bench's Practice bridge (core/practice-circuits.js)
  Vs('VS', 80, 200, 0, V);
  R('R1', 240, 140, 1, R1);
  R('R2', 240, 260, 1, R2);
  R('R3', 400, 140, 1, R3);
  R('R4', 400, 260, 1, R4);
  add('junction', 240, 200, 0, { name: 'A' }, { id: 'JA' });
  add('junction', 400, 200, 0, { name: 'B' }, { id: 'JB' });
  add('ground', 80, 360, 0, {}, { id: 'GND1' });
  w('VS.p', 'R1.a', 'vh'); w('R1.a', 'R3.a');
  w('R1.b', 'JA.j'); w('JA.j', 'R2.a'); w('R3.b', 'JB.j'); w('JB.j', 'R4.a');
  w('R2.b', 'VS.n', 'hv'); w('R4.b', 'R2.b'); w('GND1.g', 'VS.n');
  if (RL) { R('RL', 320, 200, 0, RL); w('JA.j', 'RL.a'); w('RL.b', 'JB.j'); }
  return c;
}

/** Thevenin's equivalent drawn small: V_TH in series with R_TH, feeding R_L between A and B. */
export function equivalentCircuit({ VTH, RTH, RL }) {
  const { c, add, w, R, V } = board();
  V('VTH', 100, 200, 0, VTH);
  R('RTH', 220, 120, 0, RTH);
  add('junction', 320, 120, 0, { name: 'A' }, { id: 'JA' });
  R('RL', 320, 200, 1, RL);
  add('junction', 320, 280, 0, { name: 'B' }, { id: 'JB' });
  w('VTH.p', 'RTH.a', 'vh'); w('RTH.b', 'JA.j'); w('JA.j', 'RL.a'); w('RL.b', 'JB.j'); w('VTH.n', 'JB.j', 'vh');
  return c;
}

/* ---------------------------------------------------------------- 6-2 series-parallel shapes
   The supply VS sits on the left (+ at y 160, − at y 240); the top rail is y 120 and the bottom rail y 300, with
   ground under VS. Resistor values come in part order (R1, R2, …). */
function spBase() {
  const b = board();
  b.V('VS', 100, 200, 0, 0);
  b.add('junction', 100, 300, 0, {}, { id: 'JG' });
  b.add('ground', 100, 340, 0, {}, { id: 'GND1' });
  b.w('VS.n', 'JG.j'); b.w('GND1.g', 'JG.j');
  return b;
}
export const SP_SHAPES = {
  // R1 + (R2 ∥ R3)
  pair(b) {
    b.R('R1', 200, 120, 0); b.add('junction', 300, 120, 0, {}, { id: 'J1' });
    b.R('R2', 300, 200, 1); b.R('R3', 460, 200, 1); b.add('junction', 300, 300, 0, {}, { id: 'J2' });
    b.w('VS.p', 'R1.a', 'vh'); b.w('R1.b', 'J1.j'); b.w('J1.j', 'R2.a'); b.w('J1.j', 'R3.a', 'hv');
    b.w('R2.b', 'J2.j'); b.w('R3.b', 'J2.j', 'vh'); b.w('JG.j', 'J2.j');
  },
  // R1 + (R2 ∥ R3) + R4, with R4 on the way back
  sandwich(b) {
    b.R('R1', 200, 120, 0); b.add('junction', 300, 120, 0, {}, { id: 'J1' });
    b.R('R2', 300, 200, 1); b.R('R3', 460, 200, 1); b.add('junction', 300, 300, 0, {}, { id: 'J2' });
    b.R('R4', 200, 300, 0);
    b.w('VS.p', 'R1.a', 'vh'); b.w('R1.b', 'J1.j'); b.w('J1.j', 'R2.a'); b.w('J1.j', 'R3.a', 'hv');
    b.w('R2.b', 'J2.j'); b.w('R3.b', 'J2.j', 'vh'); b.w('JG.j', 'R4.a'); b.w('R4.b', 'J2.j');
  },
  // R1 + (R2 ∥ (R3 + R4))
  ladder(b) {
    b.R('R1', 200, 120, 0); b.add('junction', 300, 120, 0, {}, { id: 'J1' });
    b.R('R2', 300, 200, 1); b.R('R3', 400, 120, 0); b.R('R4', 500, 200, 1); b.add('junction', 300, 300, 0, {}, { id: 'J2' });
    b.w('VS.p', 'R1.a', 'vh'); b.w('R1.b', 'J1.j'); b.w('J1.j', 'R2.a'); b.w('J1.j', 'R3.a'); b.w('R3.b', 'R4.a', 'hv');
    b.w('R2.b', 'J2.j'); b.w('R4.b', 'J2.j', 'vh'); b.w('JG.j', 'J2.j');
  },
  // (R1 ∥ R2) + (R3 ∥ R4)
  pairs(b) {
    b.add('junction', 180, 120, 0, {}, { id: 'J1' });
    b.R('R1', 260, 120, 0); b.R('R2', 260, 40, 0); b.add('junction', 340, 120, 0, {}, { id: 'J2' });
    b.add('junction', 420, 120, 0, {}, { id: 'J3' });
    b.R('R3', 420, 200, 1); b.R('R4', 580, 200, 1); b.add('junction', 420, 300, 0, {}, { id: 'J4' });
    b.w('VS.p', 'J1.j', 'vh'); b.w('J1.j', 'R1.a'); b.w('J1.j', 'R2.a', 'vh'); b.w('R1.b', 'J2.j'); b.w('R2.b', 'J2.j', 'hv');
    b.w('J2.j', 'J3.j'); b.w('J3.j', 'R3.a'); b.w('J3.j', 'R4.a', 'hv');
    b.w('R3.b', 'J4.j'); b.w('R4.b', 'J4.j', 'vh'); b.w('JG.j', 'J4.j');
  },
};

/** spec { shape, VS, R: [R1 …], unknown?: 'R1' } → circuit. The unknown resistor carries its key (for the solver) but
    is drawn with "?". */
export function seriesParallelCircuit({ shape, VS, R, unknown = null }) {
  const b = spBase();
  b.c.components.find((x) => x.id === 'VS').params.V = VS;
  const RR = b.R;
  b.R = (id, x, y, rot) => RR(id, x, y, rot, R[Number(id.slice(1)) - 1]);
  SP_SHAPES[shape](b);
  if (unknown) comp(b.c, unknown).unknown = true;
  return b.c;
}

/* ---------------------------------------------------------------- 6-3 loaded dividers
   The divider chain runs down at x 280 from the supply's +; each tap (A, B) has its load to the right, and the last
   chain resistor is the bleeder. One tap: R1, A, R2 (bleeder), load RL. Two taps (Floyd Fig. 6-28): R1, A, R2, B,
   R3 (bleeder), loads RL1 at A and RL2 at B. */
export function dividerCircuit({ VS, chain, loads }) {
  const { c, add, w, R, V } = board();
  const n = chain.length - 1;                 // taps
  const rail = 260 + 160 * n;
  V('VS', 100, Math.round((100 + rail) / 2 / 20) * 20, 0, VS);
  add('junction', 100, rail, 0, {}, { id: 'JG' });
  add('ground', 100, rail + 40, 0, {}, { id: 'GND1' });
  w('VS.n', 'JG.j'); w('GND1.g', 'JG.j');
  let above = null, left = 'JG.j';
  chain.forEach((val, i) => {
    const id = `R${i + 1}`;
    R(id, 280, 140 + 160 * i, 1, val);
    if (i === 0) w('VS.p', `${id}.a`, 'vh'); else w(above, `${id}.a`);
    if (i < n) {
      const name = 'AB'[i];
      add('junction', 280, 220 + 160 * i, 0, { name }, { id: `J${name}` });
      w(`${id}.b`, `J${name}.j`);
      above = `J${name}.j`;
      const lid = n === 1 ? 'RL' : `RL${i + 1}`, x = 280 + 160 * (n - i);
      R(lid, x, 220 + 160 * i + 120, 1, loads[i]);
      w(`J${name}.j`, `${lid}.a`, 'hv');
      add('junction', x, rail, 0, {}, { id: `JR${i}` });
      w(`${lid}.b`, `JR${i}.j`);
    } else {
      add('junction', 280, rail, 0, {}, { id: 'JC' });
      w(`${id}.b`, 'JC.j');
    }
  });
  // the bottom rail, left to right: ground, the chain, then the loads (furthest tap first)
  w('JG.j', 'JC.j');
  let prev = 'JC.j';
  for (let i = n - 1; i >= 0; i--) { w(prev, `JR${i}.j`); prev = `JR${i}.j`; }
  return c;
}

/* ---------------------------------------------------------------- 6-4 voltmeter loading
   A two-resistor divider (R1 over R2, midpoint A) with the voltmeter drawn as its internal resistance R_M, across
   R2 (A to ground) or across R1 (the top to A). R_M sits to the right, wired to the same two points. */
export function meterDividerCircuit({ VS, R1, R2, across = 'R2', RM }) {
  const { c, add, w, R, V } = board();
  V('VS', 100, 240, 0, VS);
  R('R1', 280, 140, 1, R1);
  add('junction', 280, 220, 0, { name: 'A' }, { id: 'JA' });
  R('R2', 280, 300, 1, R2);
  add('junction', 280, 380, 0, {}, { id: 'JC' });
  add('junction', 100, 380, 0, {}, { id: 'JG' });
  add('ground', 100, 420, 0, {}, { id: 'GND1' });
  w('VS.p', 'R1.a', 'vh'); w('R1.b', 'JA.j'); w('JA.j', 'R2.a'); w('R2.b', 'JC.j');
  w('VS.n', 'JG.j'); w('JG.j', 'JC.j'); w('GND1.g', 'JG.j');
  if (across === 'R2') { R('RM', 440, 300, 1, RM); w('JA.j', 'RM.a', 'hv'); w('RM.b', 'JC.j', 'vh'); }
  else { add('junction', 280, 60, 0, {}, { id: 'JT' }); w('JT.j', 'R1.a'); R('RM', 440, 140, 1, RM); w('JT.j', 'RM.a', 'hv'); w('RM.b', 'JA.j', 'vh'); }
  return c;
}
