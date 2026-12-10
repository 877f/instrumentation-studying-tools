/* Wheatstone bridge: find one on the board and work it out.

   A bridge is a supply with two resistor legs across it, each leg two resistors in series:
       left leg  R1 (top) over R2 (bottom), midpoint A
       right leg R3 (top) over R4 (bottom), midpoint B
   It's found from the wiring, so a bridge the student draws works as well as the example.
   The roles R1…R4 are positions; the parts keep their own ids (R7 can be "R3").

   Balance:   R1 ÷ R2 = R3 ÷ R4, so A and B sit at the same voltage and the output is 0 V.
   Unknown:   any one resistor at balance, from the other three (R4 = R3 × R2 ÷ R1, …).
   Output:    V_out = V_A − V_B = V_s × (R2 ÷ (R1 + R2) − R4 ÷ (R3 + R4)), the open-circuit value.
   The solver's own V_A − V_B is reported too; it's lower when something loads the output.

   An arm is a resistor (or sensor), or a pot wired as a two-terminal resistance: a rheostat (one end and
   the wiper) or both ends with the wiper left open. Those formulas only hold when each arm is the only
   thing between its two points, so anything else touching A or B (a part across an arm, a pot's wiper)
   means it isn't a plain bridge, except a detector or load from A straight to B. */

import { buildNetlist } from './netlist.js';
import { registry as defaultRegistry } from '../components/registry.js';
import { segments } from '../components/pot.js';

/** The resistance of a two-pin resistive part (resistors, and later sensors), or null. */
export function resistanceOf(c) {
  if (c.type === 'resistor') return c.params.R;
  if (c.def && typeof c.def.resistance === 'function') return c.def.resistance(c.params);
  return null;
}

const natural = (a, b) => a.localeCompare(b, undefined, { numeric: true });

/**
 * A part as one resistance between two nodes: { id, a, b, R }, or null.
 * used(node, id): another visible part shares the node (a ground symbol counts).
 */
function asArm(c, used) {
  if (c.def.pins.length === 2) {
    const R = resistanceOf(c);
    return R === null ? null : { id: c.id, a: c.pins[c.def.pins[0]], b: c.pins[c.def.pins[1]], R };
  }
  if (c.type !== 'pot') return null;
  const { a, w, b } = c.pins;
  const seg = segments(c.params);
  const on = (p) => used(c.pins[p], c.id);
  if (on('a') && on('b') && w !== a && w !== b && !on('w')) return { id: c.id, a, b, R: seg.aw + seg.wb, pot: 'ends' };
  if (on('a') && on('w') && a !== w && (b === w || !on('b'))) return { id: c.id, a, b: w, R: seg.aw, pot: 'a' };
  if (on('b') && on('w') && b !== w && (a === w || !on('a'))) return { id: c.id, a: w, b, R: seg.wb, pot: 'b' };
  return null;
}

/**
 * Find the first bridge. Returns null, or
 * { supply, top, bottom, nodes: { A, B } (node indices), roles: { R1, R2, R3, R4 } (part ids),
 *   R: { R1, R2, R3, R4 } (each arm's resistance, a pot's in-use piece of track) }.
 */
export function findBridge(circuit, opts = {}) {
  const registry = opts.registry || defaultRegistry;
  const net = buildNetlist(circuit, registry);
  if (net.issues.some((i) => i.level === 'error')) return null;
  const parts = net.comps.filter((c) => !c.hidden && !c.def.isJunction);
  const nodesOf = (c) => c.def.pins.map((p) => c.pins[p]);
  const used = (n, except) => parts.some((x) => x.id !== except && nodesOf(x).includes(n));
  const arms = parts.map((c) => asArm(c, used)).filter(Boolean);
  const byId = new Map(arms.map((x) => [x.id, x]));
  // Only the two arms (and anything from A straight to B) may touch a midpoint; a pin left open doesn't count.
  const clean = (L, R) => [L, R].every((leg) => parts.filter((c) => nodesOf(c).includes(leg.node)).every((c) =>
    [L.top, L.bottom, R.top, R.bottom].includes(c.id)
    || c.def.pins.every((p) => [L.node, R.node].includes(c.pins[p]) || !used(c.pins[p], c.id))));
  for (const s of net.comps.filter((c) => c.type === 'vsource' && !c.hidden)) {
    const [top, bottom] = s.params.V >= 0 ? [s.pins.p, s.pins.n] : [s.pins.n, s.pins.p];
    if (top === bottom) continue;
    // legs: exactly one part from top to X and exactly one from X to bottom
    const mids = new Map();
    for (const c of arms) {
      for (const [here, there, side] of [[c.a, c.b, 'up'], [c.b, c.a, 'up'], [c.a, c.b, 'down'], [c.b, c.a, 'down']]) {
        const rail = side === 'up' ? top : bottom;
        if (here !== rail || there === top || there === bottom) continue;
        const m = mids.get(there) || { up: [], down: [] };
        if (!m[side].includes(c.id)) m[side].push(c.id);
        mids.set(there, m);
      }
    }
    const legs = [...mids.entries()].filter(([, m]) => m.up.length === 1 && m.down.length === 1)
      .map(([node, m]) => ({ node, top: m.up[0], bottom: m.down[0] }))
      .sort((x, y) => natural(x.top, y.top));
    for (let i = 0; i < legs.length; i++) {
      for (let j = i + 1; j < legs.length; j++) {
        const [L, R] = [legs[i], legs[j]];
        if (!clean(L, R)) continue;
        const roles = { R1: L.top, R2: L.bottom, R3: R.top, R4: R.bottom };
        return { supply: s.id, top, bottom, nodes: { A: L.node, B: R.node }, roles,
          R: Object.fromEntries(Object.entries(roles).map(([role, id]) => [role, byId.get(id).R])) };
      }
    }
  }
  return null;
}

/** Each role's resistor at balance, worked out from the other three. */
export function balanceValue(role, R) {
  const { R1, R2, R3, R4 } = R;
  return { R1: (R2 * R3) / R4, R2: (R1 * R4) / R3, R3: (R1 * R4) / R2, R4: (R3 * R2) / R1 }[role];
}

/** The open-circuit output from the four resistors and the bridge supply. */
export function bridgeOutput(Vs, R) {
  return Vs * (R.R2 / (R.R1 + R.R2) - R.R4 / (R.R3 + R.R4));
}

/**
 * Everything the bridge panel shows. result: a solve of the same circuit (without the meter).
 * Returns null when there's no bridge or the solve failed.
 */
export function analyzeBridge(circuit, result, opts = {}) {
  const b = findBridge(circuit, opts);
  if (!b || !result || !result.ok) return null;
  const registry = opts.registry || defaultRegistry;
  const net = buildNetlist(circuit, registry);
  const byId = new Map(net.comps.map((c) => [c.id, c]));
  const { R } = b;
  const v = (n) => result.nodes[n].vc.re;
  const Vs = v(b.top) - v(b.bottom);
  const VA = v(b.nodes.A) - v(b.bottom), VB = v(b.nodes.B) - v(b.bottom);
  const left = R.R1 / R.R2, right = R.R3 / R.R4;
  const formula = bridgeOutput(Vs, R);
  const measured = VA - VB;
  return {
    ...b, R, Vs, VA, VB,
    ratios: { left, right },
    // tight: a gauge's whole signal is a 0.1 % change. The solver has to agree that A and B match, too.
    balanced: Math.abs(left - right) <= 1e-5 * Math.max(left, right) && Math.abs(measured) <= 1e-5 * Math.abs(Vs) + 1e-9,
    output: formula,                      // open-circuit V_A − V_B, from the formula
    measured,                             // what the solver says is across A–B right now
    loaded: Math.abs(measured - formula) > 0.005 * Math.max(Math.abs(formula), 1e-3 * Vs),
    balance: Object.fromEntries(['R1', 'R2', 'R3', 'R4'].map((k) => [k, balanceValue(k, R)])),
    settable: Object.fromEntries(Object.entries(b.roles).map(([role, id]) => [role, byId.get(id).type === 'resistor'])),
  };
}
