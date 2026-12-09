/* The independent check. Every answer a generator works out step by step is measured again here on the drawn
   circuit with Circuit Bench's nodal solver (core/solver.js, modified nodal analysis), which knows nothing about
   the steps. The tests run this on hundreds of random problems per topic, and the problem generator runs it on
   every problem before showing it: a problem whose key disagrees with the solver is thrown away. Pure; no DOM. */

import { solve } from '../../../circuit/js/core/solver.js';
import { addComponent, addWire } from '../../../circuit/js/core/netlist.js';
import { registry } from '../../../circuit/js/components/registry.js';
import { pinPos } from '../../../circuit/js/views/symbols.js';
import { without, clone, comp, arrowOf } from './draw.js';
import { rng, same } from './num.js';

function run(circuit) {
  const r = solve(circuit);
  if (!r.ok) throw new Error(`solver: ${(r.issues || []).map((i) => i.message).join(' ')}`);
  return r;
}

/** Which end of a two-pin part is pin a, on screen. */
function sideOfA(c) {
  const a = pinPos(c, 'a'), b = pinPos(c, 'b');
  return Math.abs(b[0] - a[0]) >= Math.abs(b[1] - a[1]) ? (a[0] < b[0] ? 'Left' : 'Right') : (a[1] < b[1] ? 'Top' : 'Bottom');
}
const OTHER = { Left: 'Right', Right: 'Left', Top: 'Bottom', Bottom: 'Top' };

/** Resistance seen between terminals a and b with every source zeroed: push a test current in, read the voltage. */
function resistanceBetween(circuit, a, b) {
  const c = clone(circuit);
  for (const x of c.components) if (x.type === 'vsource') x.params = { ...x.params, V: 0 };
  const id = addComponent(c, registry, 'isource', { I: 1e-3 }, { id: 'ITEST', layout: { x: 0, y: 0, rot: 0 } });
  addWire(c, `${id}.p`, a); addWire(c, `${id}.n`, b);
  const r = run(c);
  return Math.abs(r.voltage(a, b)) / 1e-3;
}

/** The two nodes a part (or a series path of parts) spans, from a solve. */
function spanOf(r, ids) {
  const count = new Map();
  for (const id of ids) for (const pin of Object.values(r.components[id].pins)) count.set(pin.node, (count.get(pin.node) || 0) + 1);
  return [...count].filter(([, n]) => n % 2 === 1).map(([node]) => node).sort().join('|');     // inner joins appear twice
}

/**
 * Does a statement about a circuit hold? Judged from the solver's nodes and currents only, never from the shape:
 * - parallel { a, b }: both span the same two nodes;
 * - parallel-path { a, path }: a spans the two ends of the series path;
 * - series { a, b }: the same current through both, for two random sets of resistor values (so no coincidence);
 * - series-groups { a: [..], b: [..] }: the current into group a equals the current into group b, likewise.
 */
function statementHolds(circuit, s) {
  if (s.kind === 'parallel' || s.kind === 'parallel-path') {
    const r = run(circuit);
    return spanOf(r, [s.a]) === spanOf(r, s.kind === 'parallel' ? [s.b] : s.path);
  }
  const rnd = rng(12345);
  for (let k = 0; k < 2; k++) {
    const c = clone(circuit);
    for (const x of c.components) if (x.type === 'resistor') x.params = { ...x.params, R: 100 + 9900 * rnd() };
    const r = run(c);
    const I = (ids) => ids.reduce((t, id) => t + Math.abs(r.components[id].i), 0);
    const [A, B] = s.kind === 'series' ? [[s.a], [s.b]] : [s.a, s.b];
    if (!same(I(A), I(B), 1e-9)) return false;
  }
  return true;
}

/** A copy with an extra resistor between two terminals (a voltmeter's internal resistance). */
function withResistor(circuit, [a, b, R]) {
  const c = clone(circuit);
  const id = addComponent(c, registry, 'resistor', { R, Pmax: 1 }, { id: 'RMETER', layout: { x: 0, y: 0, rot: 0 } });
  addWire(c, `${id}.a`, a); addWire(c, `${id}.b`, b);
  return c;
}

/** Measure one probe on the circuit. Numbers come back as magnitudes; choices as the option text. */
export function measure(circuit, p) {
  let c = p.remove ? without(circuit, p.remove) : circuit;
  if (p.addR) c = withResistor(c, p.addR);
  switch (p.q) {
    case 'I': return Math.abs(run(c).components[p.id].i);
    case 'V': return Math.abs(run(c).components[p.id].v);
    case 'dir': return arrowOf(comp(c, p.id), run(c).components[p.id].i);
    case 'pol': {
      const v = run(c).components[p.id].v;
      const a = sideOfA(comp(c, p.id));
      return `${v > 0 ? a : OTHER[a]} end +`;
    }
    case 'Vnode': return Math.abs(run(c).voltage(p.term));
    case 'Vab': { const r = run(c); return Math.abs(r.voltage(p.a, p.b)); }
    case 'higher': { const r = run(c); return r.voltage(p.a, p.b) > 0 ? p.names[0] : p.names[1]; }
    case 'balanced': {
      const r = run(c);
      const vs = Math.max(...c.components.filter((x) => x.type === 'vsource').map((x) => Math.abs(x.params.V)));
      return Math.abs(r.voltage(p.a, p.b)) < 1e-9 * vs;
    }
    case 'IT': return Math.abs(run(c).components[p.src].i);
    case 'RT': { const r = run(c); return Math.abs(comp(c, p.src).params.V / r.components[p.src].i); }
    case 'Rab': return resistanceBetween(c, p.a, p.b);
    case 'param': return comp(c, p.id).params[p.key];
    case 'ticks': return p.statements.filter((s) => statementHolds(c, s)).map((s) => s.id);
    default: throw new Error(`unknown probe ${p.q}`);
  }
}

/**
 * Check a problem against the solver. Every ask part with a probe must match its key (numbers to 1 part in 10⁹,
 * choices exactly), and every given in problem.checks must come out of the circuit as stated.
 * Returns a list of disagreements (empty when the problem is right).
 */
export function verify(problem) {
  const bad = [];
  const cmp = (what, key, got) => {
    const ok = typeof key === 'number' ? same(key, got, 1e-9)
      : Array.isArray(key) ? [...key].sort().join() === [...got].sort().join() : key === got;
    if (!ok) bad.push(`${what}: key ${JSON.stringify(key)}, solver ${JSON.stringify(got)}`);
  };
  for (const ask of problem.asks) {
    ask.parts.forEach((part, i) => {
      if (!part.probe) { bad.push(`${ask.id}[${i}] has no probe`); return; }
      cmp(`${ask.id}[${i}]`, part.key, measure(problem.circuit, part.probe));
    });
  }
  for (const ch of problem.checks || []) cmp(`given ${ch.label}`, ch.value, measure(problem.circuit, ch.probe));
  return bad;
}
