/* The circuits Practice deals out: series-parallel, the loaded divider with a bleeder, the Wheatstone bridge.
   Every value is given; the student finds each resistor's voltage and current.

   The bleeder is laid out like Floyd Fig. 6-28: the divider chain down the middle, a tap (A, B, …) between each
   pair, the bottom resistor the bleeder, and a load from each tap to ground, the higher taps' loads farther right
   so no wires cross. bleederCircuit() takes any number of taps, so a tap can be added or removed. */

import { createCircuit, addComponent, addWire } from './netlist.js';
import { registry as defaultRegistry } from '../components/registry.js';

export const E12 = [1, 1.2, 1.5, 1.8, 2.2, 2.7, 3.3, 3.9, 4.7, 5.6, 6.8, 8.2];
export const E24 = [1, 1.1, 1.2, 1.3, 1.5, 1.6, 1.8, 2, 2.2, 2.4, 2.7, 3, 3.3, 3.6, 3.9, 4.3, 4.7, 5.1, 5.6, 6.2, 6.8, 7.5, 8.2, 9.1];
const TAPS = 'ABCDEFGH';

/** Floyd Fig. 6-28: 24 V, R1 12 kΩ, R2 6.2 kΩ, R3 6.2 kΩ (bleeder), RL1 = RL2 = 100 kΩ. */
export const BOOK_BLEEDER = { V: 24, chain: [12e3, 6.2e3, 6.2e3], loads: [100e3, 100e3] };

const pick = (rnd, xs) => xs[Math.floor(rnd() * xs.length) % xs.length];
const value = (rnd, series, decades) => Math.round(pick(rnd, series) * pick(rnd, decades) * 100) / 100;
const IDEAL = { r: 0, ilimit: null };

function board(registry) {
  const c = createCircuit();
  const add = (type, x, y, rot, params = {}, extra = {}) => addComponent(c, registry, type, params, { layout: { x, y, rot }, ...extra });
  const w = (a, b, bend = 'hv') => addWire(c, a, b, { layout: { bend } });
  return { c, add, w };
}

/**
 * The loaded divider: spec { V, chain: [R1 … Rn+1] (top to bottom; the last is the bleeder), loads: [RL1 … RLn] }
 * with n taps; a load of null leaves that tap unloaded. Returns { circuit, roles }.
 */
export function bleederCircuit(spec, opts = {}) {
  const registry = opts.registry || defaultRegistry;
  const { c, add, w } = board(registry);
  const n = spec.chain.length - 1;
  const X = 280, rail = 260 + 160 * n;
  const roles = {};
  add('vsource', 100, Math.round((100 + rail) / 2 / 20) * 20, 0, { V: spec.V, ...IDEAL });
  add('ground', 100, rail + 20, 0);
  w('V1.n', 'GND1.g', 'vh');
  const rails = [];          // [x, junction id] along the bottom
  let above = null;          // the terminal above the next chain resistor
  spec.chain.forEach((R, i) => {
    const id = `R${i + 1}`;
    add('resistor', X, 140 + 160 * i, 1, { R, Pmax: 0.25 }, { id });
    if (i === 0) w('V1.p', `${id}.a`, 'vh');
    else w(above, `${id}.a`);
    if (i < n) {
      const j = add('junction', X, 220 + 160 * i, 0, { name: TAPS[i] });
      w(`${id}.b`, `${j}.j`);
      above = `${j}.j`;
      const RL = spec.off && spec.off[i] ? null : spec.loads[i];
      if (RL) {
        const lid = `RL${i + 1}`, x = X + 160 * (n - i);
        add('resistor', x, 220 + 160 * i + 120, 1, { R: RL, Pmax: 0.25 }, { id: lid });
        w(`${j}.j`, `${lid}.a`, 'hv');
        const g = add('junction', x, rail, 0);
        w(`${lid}.b`, `${g}.j`);
        rails.push([x, g]);
        roles[lid] = 'load';
      }
    } else {
      const g = add('junction', X, rail, 0);
      w(`${id}.b`, `${g}.j`);
      rails.push([X, g]);
      roles[id] = 'bleeder';
    }
  });
  rails.sort((a, b) => a[0] - b[0]);
  w(`${rails[0][1]}.j`, 'GND1.g');
  for (let i = 1; i < rails.length; i++) w(`${rails[i][1]}.j`, `${rails[i - 1][1]}.j`);
  return { circuit: c, roles };
}

/* Editing a divider's shape: each returns a new spec. A new tap goes at the bottom, just above the bleeder,
   with values in the same range as the bleeder; removing takes the bottom tap away. */
export const tapNames = (spec) => [...TAPS.slice(0, spec.chain.length - 1)];
export function addTap(spec, rnd = Math.random) {
  const n = spec.chain.length - 1;
  if (n >= TAPS.length - 1) return spec;
  const d = 10 ** Math.floor(Math.log10(spec.chain[n]));
  const chain = [...spec.chain.slice(0, n), value(rnd, E24, [d]), spec.chain[n]];
  return { ...spec, book: false, chain, loads: [...spec.loads, value(rnd, E12, [d * 10, d * 100])], off: [...(spec.off || []), false] };
}
export function removeTap(spec) {
  const n = spec.chain.length - 1;
  if (n <= 1) return spec;
  return { ...spec, book: false, chain: [...spec.chain.slice(0, n - 1), spec.chain[n]], loads: spec.loads.slice(0, n - 1), off: (spec.off || []).slice(0, n - 1) };
}
export function toggleLoad(spec, i) {
  const off = Array.from({ length: spec.loads.length }, (_, k) => !!(spec.off && spec.off[k]));
  off[i] = !off[i];
  return { ...spec, book: spec.book && !off.some(Boolean), off };
}

export function randomBleeder(rnd = Math.random, taps = 2) {
  const V = pick(rnd, [12, 15, 18, 20, 24, 30, 36, 48]);
  const chain = Array.from({ length: taps + 1 }, () => value(rnd, E24, [1e3, 10e3]));
  const loads = Array.from({ length: taps }, () => value(rnd, E12, [10e3, 100e3]));
  return { V, chain, loads };
}

/** The bridge: spec { V, arms: [R1, R2, R3, R4] } (R1 over R2 on the left, midpoint A; R3 over R4 on the right, B). */
export function bridgeCircuit(spec, opts = {}) {
  const registry = opts.registry || defaultRegistry;
  const { c, add, w } = board(registry);
  const [R1, R2, R3, R4] = spec.arms;
  add('vsource', 80, 200, 0, { V: spec.V, ...IDEAL });
  add('resistor', 240, 140, 1, { R: R1, Pmax: 0.25 });
  add('resistor', 240, 260, 1, { R: R2, Pmax: 0.25 });
  add('resistor', 400, 140, 1, { R: R3, Pmax: 0.25 });
  add('resistor', 400, 260, 1, { R: R4, Pmax: 0.25 });
  add('junction', 240, 200, 0, { name: 'A' });
  add('junction', 400, 200, 0, { name: 'B' });
  add('ground', 80, 360, 0);
  w('V1.p', 'R1.a', 'vh'); w('R1.a', 'R3.a');
  w('R1.b', 'J1.j'); w('J1.j', 'R2.a'); w('R3.b', 'J2.j'); w('J2.j', 'R4.a');
  w('R2.b', 'V1.n', 'hv'); w('R4.b', 'R2.b'); w('GND1.g', 'V1.n');
  if (spec.load) {
    add('resistor', 320, 200, 0, { R: spec.load, Pmax: 0.25 }, { id: 'RL' });
    w('J1.j', 'RL.a'); w('RL.b', 'J2.j');
  }
  return { circuit: c, roles: spec.load ? { RL: 'load' } : {} };
}

export function randomBridge(rnd = Math.random, withLoad = false) {
  const V = pick(rnd, [5, 10, 12, 15, 20, 24]);
  let arms;
  do arms = Array.from({ length: 4 }, () => value(rnd, E12, [1e3])); while (Math.abs(arms[0] / arms[1] - arms[2] / arms[3]) < 0.02);
  return withLoad ? { V, arms, load: value(rnd, E12, [1e3, 10e3]) } : { V, arms };
}

/* Series-parallel: a handful of shapes a final uses, each with fresh values. The supply sits at (100, 240), so its
   + is at y 200 and its − at y 280: the top rail is y 120 and the bottom rail y 280. */
const SP_SHAPES = {
  // R1 + (R2 ∥ (R3 + R4)): the bench's own example
  ladder(add, w) {
    add('resistor', 180, 120, 0); add('resistor', 300, 240, 1); add('resistor', 380, 120, 0); add('resistor', 480, 240, 1);
    add('junction', 300, 120, 0);
    w('V1.p', 'R1.a', 'vh'); w('R1.b', 'J1.j'); w('J1.j', 'R3.a'); w('J1.j', 'R2.a');
    w('R3.b', 'R4.a', 'hv'); w('R4.b', 'R2.b'); w('R2.b', 'V1.n');
  },
  // R1 + (R2 ∥ R3) + R4: a parallel pair between two series resistors, R4 on the way back
  sandwich(add, w) {
    add('resistor', 200, 120, 0); add('resistor', 320, 200, 1); add('resistor', 440, 200, 1); add('resistor', 240, 280, 0);
    add('junction', 320, 120, 0); add('junction', 320, 280, 0);
    w('V1.p', 'R1.a', 'vh'); w('R1.b', 'J1.j'); w('J1.j', 'R2.a'); w('J1.j', 'R3.a', 'hv');
    w('R2.b', 'J2.j'); w('R3.b', 'J2.j', 'vh'); w('J2.j', 'R4.b'); w('R4.a', 'V1.n');
  },
  // R1 + (R2 ∥ R3 ∥ R4): three in parallel
  triple(add, w) {
    add('resistor', 200, 120, 0); add('resistor', 320, 240, 1); add('resistor', 440, 240, 1); add('resistor', 560, 240, 1);
    add('junction', 320, 120, 0); add('junction', 440, 120, 0);
    w('V1.p', 'R1.a', 'vh'); w('R1.b', 'J1.j'); w('J1.j', 'R2.a'); w('J1.j', 'J2.j'); w('J2.j', 'R3.a'); w('J2.j', 'R4.a', 'hv');
    w('R2.b', 'V1.n'); w('R3.b', 'R2.b'); w('R4.b', 'R3.b');
  },
  // (R1 ∥ R2) + (R3 ∥ R4): two parallel pairs in series
  pairs(add, w) {
    add('resistor', 280, 120, 0); add('resistor', 280, 60, 0); add('resistor', 440, 240, 1); add('resistor', 560, 240, 1);
    add('junction', 200, 120, 0); add('junction', 360, 120, 0); add('junction', 440, 120, 0);
    w('V1.p', 'J1.j', 'vh'); w('J1.j', 'R1.a'); w('J1.j', 'R2.a', 'vh'); w('R1.b', 'J2.j'); w('R2.b', 'J2.j', 'hv');
    w('J2.j', 'J3.j'); w('J3.j', 'R3.a'); w('J3.j', 'R4.a', 'hv'); w('R3.b', 'V1.n'); w('R4.b', 'R3.b');
  },
  // R1 + (R2 ∥ (R3 + (R4 ∥ R5))): a longer ladder
  ladder5(add, w) {
    add('resistor', 180, 120, 0); add('resistor', 300, 240, 1); add('resistor', 400, 120, 0); add('resistor', 520, 240, 1); add('resistor', 640, 240, 1);
    add('junction', 300, 120, 0); add('junction', 520, 120, 0);
    w('V1.p', 'R1.a', 'vh'); w('R1.b', 'J1.j'); w('J1.j', 'R2.a'); w('J1.j', 'R3.a'); w('R3.b', 'J2.j'); w('J2.j', 'R4.a'); w('J2.j', 'R5.a', 'hv');
    w('R2.b', 'V1.n'); w('R4.b', 'R2.b'); w('R5.b', 'R4.b');
  },
};
export const SP_SHAPE_NAMES = Object.keys(SP_SHAPES);

/** spec { shape, V, R: [values in part order] } → { circuit, roles } */
export function seriesParallelCircuit(spec, opts = {}) {
  const registry = opts.registry || defaultRegistry;
  const { c, add, w } = board(registry);
  add('vsource', 100, 240, 0, { V: spec.V, ...IDEAL });
  add('ground', 100, 360, 0);
  w('GND1.g', 'V1.n');
  SP_SHAPES[spec.shape]((type, x, y, rot, params = {}) => add(type, x, y, rot, params), w);
  c.components.filter((x) => x.type === 'resistor').forEach((r, i) => { r.params = { ...r.params, R: spec.R[i], Pmax: 0.25 }; });
  return { circuit: c, roles: {} };
}

export function randomSeriesParallel(rnd = Math.random) {
  const shape = pick(rnd, SP_SHAPE_NAMES);
  const n = shape === 'ladder5' ? 5 : 4;
  const decade = pick(rnd, [[100, 1e3], [1e3], [1e3, 10e3]]);
  return { shape, V: pick(rnd, [6, 9, 10, 12, 15, 18, 20, 24, 30]), R: Array.from({ length: n }, () => value(rnd, E12, decade)) };
}

/** A circuit for a practice kind, from a spec (or a fresh random one). */
export function practiceCircuit(kind, spec, opts = {}) {
  if (kind === 'bleeder') return bleederCircuit(spec, opts);
  if (kind === 'bridge') return bridgeCircuit(spec, opts);
  return seriesParallelCircuit(spec, opts);
}

export function randomSpec(kind, rnd = Math.random, opts = {}) {
  if (kind === 'bleeder') return randomBleeder(rnd, opts.taps || 2);
  if (kind === 'bridge') return randomBridge(rnd, !!opts.load);
  return randomSeriesParallel(rnd);
}
