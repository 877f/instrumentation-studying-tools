/* How a potentiometer is being used, worked out from the wiring.

   divider   all three pins on different nodes: both ends across something, output at the wiper.
             Unloaded, V_wb = V_ab × R_wb ÷ R; a load on the wiper pulls it lower. With nothing on the wiper
             (a meter reads it, or the pot is just wired in by its ends) the whole track carries the current,
             so moving the wiper changes the wiper's voltage and nothing else.
   rheostat  one end and the wiper carry the current; the other end is open or tied to the wiper.
             It's a variable resistor: R = the piece of track between the used end and the wiper. */

import { buildNetlist } from './netlist.js';
import { registry as defaultRegistry } from '../components/registry.js';
import { segments } from '../components/pot.js';

/** id: the pot to describe (defaults to the first one). result: a solve without the meter. */
export function potUse(circuit, result, id = null, opts = {}) {
  const net = buildNetlist(circuit, opts.registry || defaultRegistry);
  const pots = net.comps.filter((c) => c.type === 'pot' && !c.hidden);
  const c = pots.find((x) => x.id === id) || pots[0];
  if (!c || !result || !result.ok) return null;
  const r = result.components[c.id];
  if (!r) return null;
  const { R, pos } = c.params;
  const seg = segments(c.params);
  // a pin is in use when another part (a ground symbol counts) shares its node
  const others = net.comps.filter((x) => x.id !== c.id && !x.def.isJunction);
  const used = (pin) => others.some((x) => x.def.pins.some((p) => x.pins[p] === c.pins[pin]));
  const [na, nw, nb] = ['a', 'w', 'b'].map((p) => c.pins[p]);
  const e = r.extra;
  const base = { id: c.id, R, pos, Raw: seg.aw, Rwb: seg.wb, count: pots.length };
  if (na !== nw && nw !== nb && na !== nb && used('a') && used('b')) {
    const formula = e.Vab * seg.wb / (seg.aw + seg.wb);
    const iw = Math.abs(e.Iaw - e.Iwb);
    return { ...base, mode: 'divider', Vab: e.Vab, Vwb: e.Vwb, formula, wiperOpen: !used('w'),
      loaded: iw > 1e-9 * Math.max(Math.abs(e.Iaw), 1e-12) && Math.abs(e.Vwb - formula) > 1e-6 * Math.max(Math.abs(formula), 1e-9) };
  }
  // Rheostat: which end carries the current?
  const bIdle = nb === nw || !used('b');
  const aIdle = na === nw || !used('a');
  if (bIdle && !aIdle) return { ...base, mode: 'rheostat', end: 'a', tied: nb === nw, Reff: seg.aw, frac: pos, I: Math.abs(e.Iaw), V: Math.abs(e.Vaw) };
  if (aIdle && !bIdle) return { ...base, mode: 'rheostat', end: 'b', tied: na === nw, Reff: seg.wb, frac: 1 - pos, I: Math.abs(e.Iwb), V: Math.abs(e.Vwb) };
  return { ...base, mode: 'other' };
}
