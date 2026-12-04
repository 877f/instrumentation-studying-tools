/* Load resistors and the loaded voltage divider with a bleeder.

   Any resistor can be marked as the load (params.load = true; one per circuit). The divider tools
   look for this shape around it:

       supply + ── R1 (top) ── OUT ──┬── R_B (bleeder) ──┬── supply −
                                     └── R_L (the load) ──┘

   kind 'divider'  top resistor, bleeder and load as drawn above
   kind 'series'   top resistor and load, no bleeder
   kind 'load'     the load is somewhere else: just its V, I and P (Thevenin handles the rest)

   Unloaded values come from a second solve with the load taken out, so a supply's internal resistance
   and anything else on the board are always accounted for. */

import { buildNetlist, flattenBlocks } from './netlist.js';
import { solve } from './solver.js';
import { registry as defaultRegistry } from '../components/registry.js';

const ids = (cs) => cs.map((c) => c.id);

/** The circuit (flattened) with one part replaced: params changed, or removed when params is null. */
function withPart(circuit, id, params) {
  const flat = flattenBlocks(circuit);
  const components = params === null ? flat.components.filter((c) => c.id !== id)
    : flat.components.map((c) => (c.id === id ? { ...c, params: { ...c.params, ...params } } : c));
  return { ...flat, components };
}

export function findLoad(circuit, opts = {}) {
  const net = buildNetlist(circuit, opts.registry || defaultRegistry);
  return net.comps.find((c) => c.type === 'resistor' && c.params.load && !c.hidden) || null;
}

/**
 * result: a solve of the same circuit without the meter.
 * Returns null when no resistor is marked as the load.
 */
export function analyzeDivider(circuit, result, opts = {}) {
  const registry = opts.registry || defaultRegistry;
  if (!result || !result.ok) return null;
  const net = buildNetlist(circuit, registry);
  const load = net.comps.find((c) => c.type === 'resistor' && c.params.load && !c.hidden);
  if (!load) return null;
  const lr = result.components[load.id];
  const base = { load: load.id, RL: load.params.R, VL: Math.abs(lr.v), IL: Math.abs(lr.i), PL: lr.p };
  const [la, lb] = [load.pins.a, load.pins.b];

  // The supply whose − terminal is one end of the load: that end is the bottom, the other is OUT.
  const supply = net.comps.find((c) => c.type === 'vsource' && !c.hidden && c.params.V > 0 && (c.pins.n === la || c.pins.n === lb));
  if (!supply || la === lb) return { kind: 'load', ...base };
  const BOT = supply.pins.n, TOP = supply.pins.p;
  const OUT = la === BOT ? lb : la;
  if (OUT === TOP) return { kind: 'load', ...base };

  const between = (x, y) => net.comps.filter((c) => !c.hidden && c.def.pins.length === 2 && !c.def.isGround
    && ((c.pins[c.def.pins[0]] === x && c.pins[c.def.pins[1]] === y) || (c.pins[c.def.pins[0]] === y && c.pins[c.def.pins[1]] === x)));
  const tops = between(TOP, OUT);
  const bleeders = between(OUT, BOT).filter((c) => c.id !== load.id);
  const atOut = net.comps.filter((c) => !c.hidden && !c.def.isJunction && c.def.pins.some((p) => c.pins[p] === OUT));
  const known = new Set([...ids(tops), ...ids(bleeders), load.id]);
  const simple = tops.length === 1 && tops[0].type === 'resistor' && bleeders.length <= 1
    && bleeders.every((c) => c.type === 'resistor') && atOut.every((c) => known.has(c.id));
  if (!simple) return { kind: 'load', ...base };

  const top = tops[0], bleeder = bleeders[0] || null;
  const v = (r, n) => r.nodes[n].vc.re;
  const Vs = v(result, TOP) - v(result, BOT);
  const Vout = v(result, OUT) - v(result, BOT);
  const R1 = top.params.R, RB = bleeder ? bleeder.params.R : null, RL = load.params.R;
  const outTerm = `${top.id}.${top.pins.a === OUT ? 'a' : 'b'}`;
  const botTerm = `${supply.id}.n`, topTerm = `${supply.id}.p`;

  // No load: solve again without it. The node numbering changes, so read voltages by terminal.
  const nl = solve(withPart(circuit, load.id, null), { registry });
  const VoutNL = nl.ok ? nl.voltage(outTerm, botTerm) : null;
  const VsNL = nl.ok ? nl.voltage(topTerm, botTerm) : null;

  // What if the load were different? Same circuit, other load values (re-solved, so always exact).
  const ref = RB || R1;
  const whatIf = [null, 10 * ref, ref, ref / 10].map((R) => {
    if (R === null) return { RL: null, Vout: VoutNL };
    const r = solve(withPart(circuit, load.id, { R }), { registry });
    return { RL: R, Vout: r.ok ? r.voltage(outTerm, botTerm) : null };
  });

  const out = {
    kind: bleeder ? 'divider' : 'series', ...base,
    supply: supply.id, top: top.id, bleeder: bleeder ? bleeder.id : null,
    R1, RB, RL, Vs, Vout, VsNL, VoutNL,
    IT: (Vs - Vout) / R1, IL: Vout / RL, IB: bleeder ? Vout / RB : 0,
    Rp: bleeder ? (RB * RL) / (RB + RL) : RL,
    whatIf, current: RL,
  };
  out.drop = VoutNL === null ? null : VoutNL - Vout;
  return out;
}
