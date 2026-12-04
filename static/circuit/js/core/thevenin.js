/* Thevenin's theorem, step by step, for whatever is on the board.

   Between two terminals A and B:
     1. Remove the load (the part marked as the load, if it sits across A–B).
     2. V_th: solve what's left; the open-circuit voltage from A to B.
     3. Zero the sources: each voltage source becomes a short (its internal resistance stays, as on a
        real supply), each current source becomes an open.
     4. R_th: push a 1 A test current into A and out of B; the voltage it makes is R_th in ohms.
        (Req blocks find their resistance the same way.)
     5. The equivalent: V_th in series with R_th. Put the load back and I_L = V_th ÷ (R_th + R_L).
   Every number comes from the solver, so it works for any linear circuit, not just series-parallel ones. */

import { buildNetlist, flattenBlocks } from './netlist.js';
import { solve } from './solver.js';
import { registry as defaultRegistry } from '../components/registry.js';

const fail = (error) => ({ error });

/**
 * a, b: terminal names on the board ("R3.a", "W2.b", …), global ids.
 * opts.load: id of the part marked as the load; removed first if it sits across A–B.
 * Returns { error } or the steps' numbers.
 */
export function thevenin(circuit, a, b, opts = {}) {
  const registry = opts.registry || defaultRegistry;
  const net = buildNetlist(circuit, registry);
  if (net.issues.some((i) => i.level === 'error')) return fail('Fix the problems under Circuit check first.');
  const na = net.nodeOf(a), nb = net.nodeOf(b);
  if (na < 0 || nb < 0) return fail('Pick two points on the circuit.');
  if (na === nb) return fail('A and B are the same point electrically, so there’s nothing between them to replace.');
  const nonlinear = net.comps.filter((c) => !c.hidden && c.def.nonlinear);
  if (nonlinear.length) {
    return fail(`Thevenin’s theorem needs a linear circuit, and ${nonlinear.map((c) => c.id).join(', ')} ${nonlinear.length > 1 ? 'aren’t' : 'isn’t'} `
      + '(an LED’s current isn’t proportional to its voltage). Take it out, or use the load’s terminals elsewhere.');
  }
  const sources = net.comps.filter((c) => !c.hidden && (c.type === 'vsource' || c.type === 'isource'));
  if (!sources.length) return fail('There’s no supply, so V_th is 0 and there’s nothing to work out. Add a supply.');

  const L = opts.load ? net.comps.find((c) => c.id === opts.load) : null;
  const spans = L && ((L.pins.a === na && L.pins.b === nb) || (L.pins.a === nb && L.pins.b === na));
  const load = spans ? { id: L.id, R: Number.isFinite(L.params.R) ? L.params.R : null } : null;   // a capacitor has no R

  // The full circuit, to compare the equivalent against and to spot a supply in current limit.
  const full = solve(circuit, { registry });
  const limited = full.ok ? sources.filter((c) => c.type === 'vsource' && full.components[c.id].extra.mode === 'CC').map((c) => c.id) : [];

  // 1–2. Remove the load, solve: V_th is the open-circuit voltage.
  const flat = flattenBlocks(circuit);
  const open = { ...flat, components: flat.components.filter((c) => !load || c.id !== load.id) };
  const r1 = solve(open, { registry });
  if (!r1.ok) return fail(r1.issues.find((i) => i.level === 'error')?.message || 'The circuit without the load can’t be solved.');
  const Vth = r1.voltage(a, b);
  if (Vth === null) return fail('A and B are in separate pieces of the circuit, so there’s no voltage between them.');
  const VA = r1.voltage(a), VB = r1.voltage(b);

  // 3–4. Zero the sources, push 1 A into A and out of B.
  const zeroed = open.components.map((c) => {
    if (c.type === 'vsource') return { ...c, params: { ...c.params, V: 0, ilimit: null } };
    if (c.type === 'isource') return { ...c, params: { ...c.params, I: 0 } };
    return c;
  });
  const test = {
    ...open,
    components: [...zeroed, { id: '~th', type: 'isource', params: { I: 1 }, hidden: true }],
    wires: [...open.wires, { id: '~tha', a: '~th.p', b: a, hidden: true }, { id: '~thb', a: '~th.n', b, hidden: true }],
  };
  const r2 = solve(test, { registry });
  let Rth;
  if (!r2.ok) {
    if (!r2.issues.some((i) => i.code === 'no-return-path')) return fail(r2.issues.find((i) => i.level === 'error')?.message || 'R_th can’t be found.');
    Rth = Infinity;
  } else {
    const v = r2.voltage(a, b);
    Rth = v === null ? Infinity : Math.max(0, v);
  }

  const out = {
    a, b, Vth, VA, VB, Rth, load, limited,
    zeroed: sources.map((c) => ({ id: c.id, how: c.type === 'vsource' ? 'short' : 'open', r: c.type === 'vsource' ? c.params.r : null })),
    IN: Number.isFinite(Rth) && Rth > 0 ? Vth / Rth : null,
  };
  if (load && load.R > 0 && Number.isFinite(Rth)) {
    const IL = Vth / (Rth + load.R);
    out.withLoad = { IL, VL: IL * load.R };
    if (full.ok) out.withLoad.actual = { IL: full.components[load.id].i, VL: full.components[load.id].v };
  }
  return out;
}
