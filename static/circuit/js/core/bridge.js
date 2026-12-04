/* Wheatstone bridge: find one on the board and work it out.

   A bridge is a supply with two resistor legs across it, each leg two resistors in series:
       left leg  R1 (top) over R2 (bottom), midpoint A
       right leg R3 (top) over R4 (bottom), midpoint B
   It's found from the wiring, so a bridge the student draws works as well as the example.
   The roles R1…R4 are positions; the parts keep their own ids (R7 can be "R3").

   Balance:   R1 ÷ R2 = R3 ÷ R4, so A and B sit at the same voltage and the output is 0 V.
   Unknown:   any one resistor at balance, from the other three (R4 = R3 × R2 ÷ R1, …).
   Output:    V_out = V_A − V_B = V_s × (R2 ÷ (R1 + R2) − R4 ÷ (R3 + R4)), the open-circuit value.
   The solver's own V_A − V_B is reported too; it's lower when something loads the output. */

import { buildNetlist } from './netlist.js';
import { registry as defaultRegistry } from '../components/registry.js';

/** The resistance of a two-pin resistive part (resistors, and later sensors), or null. */
export function resistanceOf(c) {
  if (c.type === 'resistor') return c.params.R;
  if (c.def && typeof c.def.resistance === 'function') return c.def.resistance(c.params);
  return null;
}

const natural = (a, b) => a.localeCompare(b, undefined, { numeric: true });

/**
 * Find the first bridge. Returns null, or
 * { supply, top, bottom, nodes: { A, B } (node indices), roles: { R1, R2, R3, R4 } (part ids) }.
 */
export function findBridge(circuit, opts = {}) {
  const registry = opts.registry || defaultRegistry;
  const net = buildNetlist(circuit, registry);
  if (net.issues.some((i) => i.level === 'error')) return null;
  const resistive = net.comps.filter((c) => !c.hidden && c.def.pins.length === 2 && resistanceOf(c) !== null);
  const ends = (c) => c.def.pins.map((p) => c.pins[p]);
  for (const s of net.comps.filter((c) => c.type === 'vsource' && !c.hidden)) {
    const [top, bottom] = s.params.V >= 0 ? [s.pins.p, s.pins.n] : [s.pins.n, s.pins.p];
    if (top === bottom) continue;
    // legs: exactly one part from top to X and exactly one from X to bottom
    const mids = new Map();
    for (const c of resistive) {
      const [a, b] = ends(c);
      for (const [here, there, side] of [[a, b, 'up'], [b, a, 'up'], [a, b, 'down'], [b, a, 'down']]) {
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
    if (legs.length < 2) continue;
    const [L, R] = legs;
    return { supply: s.id, top, bottom, nodes: { A: L.node, B: R.node },
      roles: { R1: L.top, R2: L.bottom, R3: R.top, R4: R.bottom } };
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
  const R = Object.fromEntries(Object.entries(b.roles).map(([role, id]) => [role, resistanceOf(byId.get(id))]));
  const v = (n) => result.nodes[n].vc.re;
  const Vs = v(b.top) - v(b.bottom);
  const VA = v(b.nodes.A) - v(b.bottom), VB = v(b.nodes.B) - v(b.bottom);
  const left = R.R1 / R.R2, right = R.R3 / R.R4;
  const formula = bridgeOutput(Vs, R);
  const measured = VA - VB;
  return {
    ...b, R, Vs, VA, VB,
    ratios: { left, right },
    balanced: Math.abs(left - right) <= 1e-5 * Math.max(left, right),     // tight: a gauge's whole signal is a 0.1 % change
    output: formula,                      // open-circuit V_A − V_B, from the formula
    measured,                             // what the solver says is across A–B right now
    loaded: Math.abs(measured - formula) > 0.005 * Math.max(Math.abs(formula), 1e-3 * Vs),
    balance: Object.fromEntries(['R1', 'R2', 'R3', 'R4'].map((k) => [k, balanceValue(k, R)])),
    settable: Object.fromEntries(Object.entries(b.roles).map(([role, id]) => [role, byId.get(id).type === 'resistor'])),
  };
}
