/* Series-parallel reduction, done the way it's done on paper.

   Start at the far end of the circuit (the part farthest from the supply's + terminal), combine
   parallel groups and series pairs one step at a time until one resistance, R_T, is left across
   the supply. Then work back out: I_T from the supply, and each combination hands its current
   (series) or its voltage (parallel) to the parts inside it, down to every resistor.

   Floyd's two-tap loaded divider (Fig. 6-28) comes out in the book's order:
       Ra = R3 ∥ RL2,  Rb = R2 + Ra,  Rc = RL1 ∥ Rb,  R_T = R1 + Rc

   Works for one DC supply and resistive parts (resistors, RTDs, strain gauges). Wires, junctions,
   jumpers and closed switches are already merged into nodes by the netlist. A circuit that can't be
   reduced this way (a bridge with a load across the middle) comes back { ok: false, reason:
   'not-series-parallel' }: that's a Thevenin problem. */

import { buildNetlist } from './netlist.js';
import { resistanceOf } from './bridge.js';
import { registry as defaultRegistry } from '../components/registry.js';

const IGNORED = new Set(['ground', 'junction', 'jumper', 'switch']);
const natural = (a, b) => a.localeCompare(b, undefined, { numeric: true });
const ALIASES = 'abcdefghijklmnopqrstuvwxyz';

const fail = (reason, message, extra = {}) => ({ ok: false, reason, message, ...extra });

/**
 * reduceCircuit(circuit) →
 *   { ok: true, source: { id, V, r }, RT, IT, root, steps, leaves }
 *     root:   the tree. Leaf { kind: 'leaf', id, R }; combination { kind: 'series'|'parallel', alias, kids, R }.
 *             After the back-out every tree node also has V and I.
 *     steps:  the combinations in the order they're done, each { kind, alias, kids, R, a, b } (a, b: node indices)
 *     leaves: Map id → { R, V, I, idle } for every resistive part (idle: no current, shorted or dangling)
 *   or { ok: false, reason, message }
 */
export function reduceCircuit(circuit, opts = {}) {
  const registry = opts.registry || defaultRegistry;
  const net = buildNetlist(circuit, registry);
  if (net.issues.some((i) => i.level === 'error')) return fail('error', 'Fix the circuit check first.');
  const visible = net.comps.filter((c) => !c.hidden);
  const sources = visible.filter((c) => c.type === 'vsource');
  if (visible.some((c) => c.type === 'isource')) return fail('other-parts', 'This works with voltage sources only.');
  if (!sources.length) return fail('no-source', 'Add a DC supply.');
  if (sources.length > 1) return fail('many-sources', 'This works with one supply. With two, use superposition or the meter.');
  const src = sources[0];
  const resistive = visible.filter((c) => c.def.pins.length === 2 && resistanceOf(c) !== null && c !== src);
  const others = visible.filter((c) => c !== src && !resistive.includes(c) && !IGNORED.has(c.type) && !c.def.isGround && !c.def.isJunction);
  if (others.length) {
    return fail('other-parts', `Only resistors and one supply can be reduced; ${others.map((c) => c.id).join(', ')} ${others.length > 1 ? "aren't" : "isn't"} a resistor.`,
      { ids: others.map((c) => c.id) });
  }
  const [P, N] = src.params.V >= 0 ? [src.pins.p, src.pins.n] : [src.pins.n, src.pins.p];
  if (P === N) return fail('short', `${src.id} is shorted: its + and − are the same node.`);

  // edges: one per resistive part, then one per combination
  let edges = resistive.map((c) => ({ kind: 'leaf', id: c.id, R: resistanceOf(c), a: c.pins[c.def.pins[0]], b: c.pins[c.def.pins[1]] }))
    .sort((x, y) => natural(x.id, y.id));
  const leaves = new Map(edges.map((e) => [e.id, { R: e.R, V: 0, I: 0, idle: false }]));
  const idle = [];
  const steps = [];

  // how far each node is from + (in parts), for working from the far end
  const dist = new Map([[P, 0]]);
  for (let frontier = [P]; frontier.length;) {
    const next = [];
    for (const n of frontier) {
      for (const e of edges) {
        const o = e.a === n ? e.b : e.b === n ? e.a : null;
        if (o === null || dist.has(o) || o === N) continue;
        dist.set(o, dist.get(n) + 1);
        next.push(o);
      }
    }
    frontier = next;
  }
  const far = (nodes) => Math.max(0, ...nodes.filter((n) => n !== P && n !== N).map((n) => dist.get(n) ?? 0));
  const key = (e) => (e.a < e.b ? `${e.a}|${e.b}` : `${e.b}|${e.a}`);

  for (let guard = 0; guard < 500; guard++) {
    // parts with both ends on one node carry nothing; so does a part hanging off a node nothing else uses
    const shorted = edges.filter((e) => e.a === e.b);
    const degree = new Map();
    for (const e of edges) if (e.a !== e.b) for (const n of [e.a, e.b]) degree.set(n, (degree.get(n) || 0) + 1);
    const dangling = edges.filter((e) => e.a !== e.b && [e.a, e.b].some((n) => n !== P && n !== N && degree.get(n) === 1));
    if (shorted.length || dangling.length) {
      const drop = new Set([...shorted, ...dangling]);
      for (const e of drop) idle.push(e);
      edges = edges.filter((e) => !drop.has(e));
      continue;
    }
    // candidates: parallel groups (same two nodes) and series pairs (a node with exactly two parts, not a supply terminal)
    const cands = [];
    const groups = new Map();
    for (const e of edges) { if (!groups.has(key(e))) groups.set(key(e), []); groups.get(key(e)).push(e); }
    for (const g of groups.values()) if (g.length > 1) cands.push({ kind: 'parallel', kids: g, far: far([g[0].a, g[0].b]) });
    for (const [n, d] of degree) {
      if (d !== 2 || n === P || n === N) continue;
      const pair = edges.filter((e) => e.a === n || e.b === n);
      cands.push({ kind: 'series', kids: pair, node: n, far: far([n]) });
    }
    if (!cands.length) break;
    // farthest first; parallel before series at the same distance (the book's habit), then board order
    cands.sort((x, y) => y.far - x.far || (x.kind === y.kind ? 0 : x.kind === 'parallel' ? -1 : 1)
      || natural(x.kids[0].id || x.kids[0].alias, y.kids[0].id || y.kids[0].alias));
    const c = cands[0];
    const alias = `R${ALIASES[steps.length] || steps.length}`;
    let a, b, R;
    if (c.kind === 'parallel') {
      [a, b] = [c.kids[0].a, c.kids[0].b];
      R = 1 / c.kids.reduce((s, e) => s + 1 / e.R, 0);
    } else {
      const [e1, e2] = c.kids;
      a = e1.a === c.node ? e1.b : e1.a;
      b = e2.a === c.node ? e2.b : e2.a;
      // keep the end nearer + first, so the series kids read top to bottom
      if ((dist.get(a) ?? 99) > (dist.get(b) ?? 99)) { [a, b] = [b, a]; c.kids.reverse(); }
      R = e1.R + e2.R;
    }
    const combo = { kind: c.kind, alias, kids: c.kids, R, a, b };
    steps.push(combo);
    edges = [...edges.filter((e) => !c.kids.includes(e)), combo];
  }

  const across = edges.filter((e) => (e.a === P && e.b === N) || (e.a === N && e.b === P));
  if (edges.length !== 1 || across.length !== 1) {
    if (!edges.some((e) => e.a === P || e.b === P) || !edges.some((e) => e.a === N || e.b === N)) {
      return fail('open', `No path for current from ${src.id}'s + back to its −.`);
    }
    return fail('not-series-parallel', "This circuit isn't series-parallel: some parts are neither in series nor in parallel "
      + '(like a bridge with a load across the middle). Use Thevenin, or the meter.', { left: edges.map((e) => e.id || e.alias) });
  }
  const root = across[0];
  if (steps.at(-1) === root && root.alias) root.alias = 'R_T';
  const V = Math.abs(src.params.V);
  const r = src.params.r || 0;
  const IT = V / (root.R + r);

  // back out: series kids share the current, parallel kids share the voltage
  const walk = (e, Vn, In) => {
    e.V = Vn; e.I = In;
    if (e.kind === 'leaf') { Object.assign(leaves.get(e.id), { V: Vn, I: In }); return; }
    for (const k of e.kids) {
      if (e.kind === 'series') walk(k, In * k.R, In);
      else walk(k, Vn, Vn / k.R);
    }
  };
  walk(root, IT * root.R, IT);
  const markIdle = (e) => {
    if (e.kind === 'leaf') { Object.assign(leaves.get(e.id), { V: 0, I: 0, idle: true }); return; }
    e.kids.forEach(markIdle);
  };
  idle.forEach(markIdle);
  return { ok: true, source: { id: src.id, V, r }, RT: root.R, IT, root, steps, leaves, nodes: { P, N } };
}

/** The tree node holding part id, and its parent: { node, parent } (or null). */
export function findInTree(root, id) {
  const go = (e, parent) => {
    if (e.kind === 'leaf') return e.id === id ? { node: e, parent } : null;
    for (const k of e.kids) { const f = go(k, e); if (f) return f; }
    return null;
  };
  return go(root, null);
}

/** Every part id under a tree node (a leaf is just itself), for lighting a step on the board. */
export function leafIds(e) {
  return e.kind === 'leaf' ? [e.id] : e.kids.flatMap(leafIds);
}

/** "R3 ∥ RL2", "R2 + Ra": a combination written with its kids' names. */
export function comboText(e) {
  return e.kids.map((k) => (k.kind === 'leaf' ? k.id : k.alias)).join(e.kind === 'series' ? ' + ' : ' ∥ ');
}
