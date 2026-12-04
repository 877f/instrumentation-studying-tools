/* Drop a part onto a wire and it joins the wire, instead of just lying on top of it.

   Only pins with no wire of their own are joined, so moving a part that's already wired never adds
   connections it didn't have. For each such pin:
     on the inside of a wire     the wire is split there. Two pins on the same wire splice the part in
                                 series (the wire between them goes away); one pin tees into it.
     on another part's pin       a zero-length wire links them (a junction counts as a part).
   touches() reports what would happen without changing anything, for "looks connected but isn't". */

import { indexCircuit } from '../views/schematic.js';
import { pinPos, nearestOn, shapeOf } from '../views/symbols.js';
import { addWire } from './netlist.js';

const EPS = 0.5;
const same = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]) <= EPS;
const pinsOf = (c) => Object.keys(shapeOf(c.type).pins);

/** The free pins of part `id` that touch a wire or another pin: [{ pin, term, kind: 'wire'|'pin', wire, t, to }]. */
export function touches(circuit, id) {
  const c = circuit.components.find((x) => x.id === id);
  if (!c || c.type === 'junction') return [];
  const ix = indexCircuit(circuit);
  const wired = new Set(circuit.wires.flatMap((w) => [w.a, w.b]));
  const out = [];
  for (const pin of pinsOf(c)) {
    const term = `${id}.${pin}`;
    if (wired.has(term)) continue;
    const at = pinPos(c, pin);
    const other = circuit.components.find((o) => o.id !== id && pinsOf(o).some((q) => same(pinPos(o, q), at)));
    if (other) {
      out.push({ pin, term, kind: 'pin', to: `${other.id}.${pinsOf(other).find((q) => same(pinPos(other, q), at))}` });
      continue;
    }
    for (const w of circuit.wires) {
      if (w.cut || w.a.startsWith(`${id}.`) || w.b.startsWith(`${id}.`)) continue;
      const pts = ix.route(w);
      if (!pts) continue;
      const n = nearestOn(pts, at);
      if (n.dist > EPS || same(pts[0], at) || same(pts[pts.length - 1], at)) continue;
      out.push({ pin, term, kind: 'wire', wire: w.id, t: n.t });
    }
  }
  return out;
}

/** Join part `id` to whatever its free pins touch. Edits the circuit; returns what it did. */
export function joinPart(circuit, id) {
  const hits = touches(circuit, id);
  const byWire = new Map();
  for (const h of hits) {
    if (h.kind !== 'wire') continue;
    if (!byWire.has(h.wire)) byWire.set(h.wire, []);
    byWire.get(h.wire).push(h);
  }
  const done = [];
  for (const [wid, hs] of byWire) {
    const w = circuit.wires.find((x) => x.id === wid);
    hs.sort((x, y) => x.t - y.t);
    const first = hs[0], last = hs[hs.length - 1];
    const oldB = w.b;
    // Both halves keep the wire's bend, so they follow the same path it did.
    w.b = first.term;
    addWire(circuit, last.term, oldB, { layout: { ...(w.layout || {}) }, ...(w.color ? { color: w.color } : {}) });
    done.push(hs.length > 1 ? { kind: 'splice', wire: wid } : { kind: 'tee', wire: wid, pin: first.pin });
  }
  for (const h of hits) {
    if (h.kind === 'pin') {
      addWire(circuit, h.term, h.to);
      done.push({ kind: 'link', pin: h.pin, to: h.to });
    }
  }
  return done;
}
