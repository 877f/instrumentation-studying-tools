/* Parts that burn out or blow: LEDs (overdriven or reversed), and fuses next.

   A component can define trip(result, params) → null or { ratio, set, reason, verb }. After a solve,
   findTrips lists every part past its limit, worst first (largest ratio). settleTrips latches the worst
   one (Object.assign(params, set): params.burned, params.blown…), solves again, and repeats, because
   once one part opens the currents everywhere else change. It edits the circuit it's given, the way the
   bench edits its own circuit; pass a copy to keep the original. */

import { buildNetlist } from './netlist.js';
import { findGlobal } from './blocks.js';
import { registry as defaultRegistry } from '../components/registry.js';

export function findTrips(circuit, result, registry = defaultRegistry) {
  if (!result || !result.ok) return [];
  const net = buildNetlist(circuit, registry);
  const out = [];
  for (const c of net.comps) {
    if (c.hidden || !c.def.trip) continue;
    const r = result.components[c.id];
    const t = r && c.def.trip(r, c.params);
    if (t) out.push({ id: c.id, type: c.type, verb: 'burned out', ...t });
  }
  return out.sort((a, b) => b.ratio - a.ratio);
}

/**
 * solveFn(circuit) → result. Trips the worst part, re-solves, repeats (at most `max` times).
 * Returns { trips: [...in the order they happened], result: the final solve }.
 */
export function settleTrips(circuit, solveFn, registry = defaultRegistry, max = 10) {
  const trips = [];
  let result = solveFn(circuit);
  for (let k = 0; k < max; k++) {
    const t = findTrips(circuit, result, registry)[0];
    if (!t) break;
    const f = findGlobal(circuit, t.id);
    if (!f || f.kind !== 'comp') break;
    Object.assign(f.item.params, t.set);
    trips.push(t);
    result = solveFn(circuit);
  }
  return { trips, result };
}
