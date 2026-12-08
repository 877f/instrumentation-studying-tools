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
