/* Practice for the final: every resistor's voltage and current, the totals, and the tap voltages.

   practiceSheet() builds the table for whatever is on the board (so a student can add a branch and the
   table follows), with the answers from the solver. gradeCell() marks one typed answer. checkWork()
   tests the student's own numbers against each other (Ohm's law per part, KCL at each node, KVL around
   each loop) without using the answers. Hints are words only; nothing here shows a formula before Check. */

import { solve } from './solver.js';
import { buildNetlist } from './netlist.js';
import { resistanceOf } from './bridge.js';
import { reduceCircuit, findInTree } from './reduce.js';
import { thevenin } from './thevenin.js';
import { parseEng, formatEng } from './units.js';
import { registry as defaultRegistry } from '../components/registry.js';

const natural = (a, b) => a.localeCompare(b, undefined, { numeric: true });
const UNIT_NAME = { V: 'volts', A: 'amps', 'Ω': 'ohms' };
export const RIGHT = 0.015;        // within 1.5 %: right (rounding to 3 figures along the way stays inside this)
export const CLOSE = 0.05;         // within 5 %: close, probably rounding

export const ROLE_TEXT = { bleeder: 'bleeder', load: 'load' };

/**
 * practiceSheet(circuit, { kind, roles }) →
 *   { ok: true, supply: { id, V } | null, parts: [{ id, R, role }], totals: [row], nodes: [row], answers: Map key → row,
 *     reduce, topo }
 *   row: { key, label, unit, value, signed? }
 *   or { ok: false, message }
 */
export function practiceSheet(circuit, spec = {}, opts = {}) {
  const registry = opts.registry || defaultRegistry;
  const result = solve(circuit, { registry });
  if (!result.ok) {
    const e = (result.issues || []).find((i) => i.level === 'error');
    return { ok: false, message: e ? e.message : 'The circuit has a problem. See Circuit check.' };
  }
  const net = buildNetlist(circuit, registry);
  const comps = net.comps.filter((c) => !c.hidden);
  const sources = comps.filter((c) => c.type === 'vsource');
  const partsC = comps.filter((c) => c.type !== 'vsource' && c.def.pins.length === 2 && resistanceOf(c) !== null).sort((x, y) => natural(x.id, y.id));
  if (!partsC.length) return { ok: false, message: 'Put some resistors on the board first.' };
  if (!sources.length) return { ok: false, message: 'Add a DC supply.' };
  const answers = new Map();
  const add = (row) => { answers.set(row.key, row); return row; };

  // named points (junctions with a name, like the taps A and B)
  const names = new Map();
  const named = [];
  for (const c of comps.filter((x) => x.type === 'junction' && x.params.name).sort((x, y) => natural(x.params.name, y.params.name))) {
    const name = String(c.params.name);
    if ([...names.values()].includes(name)) continue;
    names.set(c.pins.j, name);
    named.push(c);
  }
  // roles come from the board, so an edit or an undo can't leave a stale label: RL… is a load; in a divider,
  // the other resistor from a lettered tap to ground is the bleeder
  const roles = { ...(spec.roles || {}) };
  for (const c of partsC) {
    const ends = c.def.pins.map((p) => c.pins[p]);
    if (/^RL/.test(c.id)) roles[c.id] = 'load';
    else if (spec.kind === 'bleeder' && ends.includes(net.ground) && ends.some((n) => names.has(n))) roles[c.id] = 'bleeder';
    else if (roles[c.id] === 'bleeder' || roles[c.id] === 'load') delete roles[c.id];
  }

  const parts = partsC.map((c) => {
    const r = result.components[c.id];
    const [pa, pb] = c.def.pins;
    const [va, vb] = [r.pins[pa].v ?? 0, r.pins[pb].v ?? 0];
    add({ key: `${c.id}:V`, label: `V of ${c.id}`, unit: 'V', value: Math.abs(r.v) });
    add({ key: `${c.id}:I`, label: `I of ${c.id}`, unit: 'A', value: Math.abs(r.i) });
    return { id: c.id, R: resistanceOf(c), role: roles[c.id] || null,
      hi: va >= vb ? c.pins[pa] : c.pins[pb], lo: va >= vb ? c.pins[pb] : c.pins[pa] };
  });

  const reduce = reduceCircuit(circuit, { registry });
  const totals = [];
  let supply = null, topoSource = null;
  if (sources.length === 1) {
    const s = sources[0], r = result.components[s.id];
    const IT = Math.abs(r.i);
    const Vt = Math.abs((r.pins.p.v ?? 0) - (r.pins.n.v ?? 0));
    supply = { id: s.id, V: Math.abs(s.params.V) };
    const [P, N] = s.params.V >= 0 ? [s.pins.p, s.pins.n] : [s.pins.n, s.pins.p];
    topoSource = { id: s.id, P, N, V: Vt };
    if (IT > 1e-12) {
      totals.push(add({ key: 'RT', label: 'R_T', unit: 'Ω', value: reduce.ok ? reduce.RT : Vt / IT }));
      totals.push(add({ key: 'IT', label: 'I_T', unit: 'A', value: IT }));
    }
  }

  // the named points' voltage to ground
  const nodes = named.map((c) => add({ key: `V:${c.params.name}`, label: `V_${c.params.name}`, unit: 'V',
    value: result.components[c.id].pins.j.v ?? 0, signed: true, node: c.pins.j }));
  const thev = [];
  let load = null;
  if (spec.kind === 'bridge') {
    const A = nodes.find((n) => n.label === 'V_A'), B = nodes.find((n) => n.label === 'V_B');
    const JA = named.find((c) => c.params.name === 'A'), JB = named.find((c) => c.params.name === 'B');
    if (A && B) {
      nodes.push(add({ key: 'Vout', label: 'V_out', note: 'V_A − V_B', unit: 'V', value: A.value - B.value, signed: true, from: A.node, to: B.node }));
      // a load across A–B: Thevenin with it taken out
      load = partsC.find((c) => { const e = c.def.pins.map((p) => c.pins[p]); return e.includes(A.node) && e.includes(B.node); }) || null;
      if (load) {
        const th = thevenin(circuit, `${JA.id}.j`, `${JB.id}.j`, { registry, load: load.id });
        if (!th.error && Number.isFinite(th.Rth)) {
          thev.push(add({ key: 'Vth', label: 'V_th', note: 'load out, V_A − V_B', unit: 'V', value: th.Vth, signed: true }));
          thev.push(add({ key: 'Rth', label: 'R_th', note: 'load out, supply shorted', unit: 'Ω', value: th.Rth }));
        }
      }
      // the four arms, found by where they connect: R1 from + to A, R2 from A to −, R3 and R4 the same through B
      const one = (x, y) => {
        const m = partsC.filter((c) => { const [a, b] = c.def.pins.map((p) => c.pins[p]); return (a === x && b === y) || (a === y && b === x); });
        return m.length === 1 ? m[0] : null;
      };
      const arms = topoSource && topoSource.N === net.ground
        ? [one(topoSource.P, A.node), one(A.node, topoSource.N), one(topoSource.P, B.node), one(B.node, topoSource.N)] : [];
      if (arms.length && arms.every(Boolean)) bridgeSlack(answers, arms, topoSource.V, load && answers.has('Vth') ? load.id : null);
    }
  }

  return { ok: true, supply, parts, totals, nodes, thev, load: load ? load.id : null, answers, reduce,
    topo: { parts, source: topoSource, ground: net.ground, names } };
}

/* A bridge worked by hand: V_A and V_B come out close together, rounded to 3 figures, and then get subtracted
   (V_out, V_th, and the top arms as the supply minus V_A). Rounding moves the difference far more than 1.5 %
   (2.65 V − 2.71 V = −60 mV against −63.8 mV), so each answer reached that way gets row.slack: the most that
   3-figure rounding of V_A and V_B can move it, carried through the steps the book (and Step by step) uses. */
const half = (x) => (x ? 0.5 * 10 ** (Math.floor(Math.log10(Math.abs(x))) - 2) : 0);   // half a unit in the 3rd figure

function bridgeSlack(answers, [a1, a2, a3, a4], V, loadId) {
  const [R1, R2, R3, R4] = [a1, a2, a3, a4].map(resistanceOf);
  const val = (k) => (answers.has(k) ? answers.get(k).value : null);
  const set = (k, s) => { if (answers.has(k) && s > 0 && Number.isFinite(s)) answers.get(k).slack = s; };
  const VA = val('V:A'), VB = val('V:B');
  let sA = 0, sB = 0;                 // V_A and V_B straight from the divider rule: just their own rounding
  if (!loadId) {
    set('Vout', half(VA) + half(VB));
  } else {
    // Thevenin: V_th from the open-circuit V_A and V_B; the load's current and voltage scale with it
    const VA0 = V * R2 / (R1 + R2), VB0 = V * R4 / (R3 + R4), Vth = VA0 - VB0;
    if (Math.abs(Vth) < 1e-12) return;
    const dth = half(VA0) + half(VB0), rel = dth / Math.abs(Vth);
    const IL = val(`${loadId}:I`);
    set('Vth', dth);
    set(`${loadId}:I`, rel * IL);
    set(`${loadId}:V`, rel * val(`${loadId}:V`));
    sA = half(VA0) + rel * IL * (R1 * R2 / (R1 + R2));      // V_A = open V_A − I_L × (R1 ∥ R2)
    sB = half(VB0) + rel * IL * (R3 * R4 / (R3 + R4));
    set('V:A', sA); set('V:B', sB);
    // V_out = V_L, or V_A − V_B with the load in: the same rounded V_th runs through both, so only V_th's share
    // and V_A's and V_B's own rounding add up (V_A − V_B = V_th × R_L ÷ (R_th + R_L))
    set('Vout', rel * Math.abs(val('Vout')) + half(VA) + half(VB));
  }
  const s1 = sA + half(VA), s3 = sB + half(VB);            // the top arms: the supply minus V_A (or V_B)
  for (const [c, R, s] of [[a1, R1, s1], [a2, R2, sA], [a3, R3, s3], [a4, R4, sB]]) { set(`${c.id}:V`, s); set(`${c.id}:I`, s / R); }
  const sIT = s1 / R1 + s3 / R3;                            // I_T = I_R1 + I_R3, and R_T = V_S ÷ I_T
  set('IT', sIT);
  if (val('RT') && val('IT')) set('RT', val('RT') * sIT / val('IT'));
}

/* ------------------------------------------------------------------ grading */

/** The unit a typed answer ends in ('V', 'A', 'Ω'), or null. */
export function unitOf(text) {
  const t = String(text).trim();
  if (/(Ω|ohms?)$/i.test(t)) return 'Ω';
  if (/(volts?|v)$/i.test(t)) return 'V';
  if (/(amps?|a)$/i.test(t)) return 'A';
  return null;
}

/** One typed answer against the right one. state: 'empty' | 'right' | 'close' | 'wrong' | 'unreadable' | 'unit'. */
export function gradeCell(text, row) {
  if (text === undefined || text === null || !String(text).trim()) return { state: 'empty' };
  const u = unitOf(text);
  if (u && u !== row.unit) return { state: 'unit', msg: `That's in ${UNIT_NAME[u]}; this one is in ${UNIT_NAME[row.unit]}.` };
  const x = parseEng(String(text));
  if (x === null) return { state: 'unreadable', msg: 'Type a number, like 4.7k, 1.2 mA or 0.0012.' };
  const v = row.value;
  if (Math.abs(v) < 1e-12) return Math.abs(x) < 1e-9 ? { state: 'right' } : { state: 'wrong', msg: 'Look again at whether any current can flow here.' };
  const band = (k) => k * Math.abs(v) + (row.slack || 0);      // slack: what rounding along the way can add (a bridge)
  const off = (y) => Math.abs(y - v);
  const offMag = (y) => Math.abs(Math.abs(y) - Math.abs(v));
  const cmp = row.signed ? off : offMag;
  const sameSign = !row.signed || Math.sign(x) === Math.sign(v);
  if (sameSign && cmp(x) <= band(RIGHT)) return { state: 'right' };
  if (row.signed && offMag(x) <= band(RIGHT)) return { state: 'wrong', msg: `Right size, wrong sign.${row.note ? ` It's ${row.note}.` : ''}` };
  if (cmp(x) <= band(CLOSE)) return { state: 'close', msg: 'Close. Keep 3 or 4 figures until the end, then round.' };
  for (const f of [1e3, 1e-3, 1e6, 1e-6]) {
    if (cmp(x * f) <= band(RIGHT)) return { state: 'wrong', msg: 'The digits are right; the prefix is off (m, k, µ?).' };
  }
  return { state: 'wrong' };
}

/* -------------------------------------------------------------------- hints */

/** A small piece of the reduction tree in words: "R3", "R3 ∥ RL2", or "the rest of that branch". */
function words(e, depth = 0) {
  if (e.kind === 'leaf') return e.id;
  const leaves = [];
  const walk = (x) => (x.kind === 'leaf' ? leaves.push(x.id) : x.kids.forEach(walk));
  walk(e);
  if (leaves.length > 3 || depth > 1) return 'the rest of that branch';
  const inner = e.kids.map((k) => words(k, depth + 1)).join(e.kind === 'series' ? ' + ' : ' ∥ ');
  return depth ? `(${inner})` : inner;
}

const list = (xs) => (xs.length < 3 ? xs.join(' and ') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`);

/** A words-only nudge for a wrong cell. */
export function hintFor(key, sheet) {
  const row = sheet.answers.get(key);
  if (!row) return '';
  if (key === 'RT') return 'Start at the end farthest from the supply. Combine parallel groups and series pairs until one resistance is left.';
  if (key === 'IT') return 'The supply voltage, divided by the total resistance.';
  if (key === 'Vout') return 'The voltage at A minus the voltage at B. Work out each one to ground first.';
  if (key === 'Vth') return 'Take the load out. Each side is then a plain divider: the voltage at A minus the voltage at B.';
  if (key === 'Rth') return 'Take the load out and short the supply. From A to B: the two left arms in parallel, in series with the two right arms in parallel.';
  if (sheet.load === key.split(':')[0]) {
    return key.endsWith(':I') ? 'The Thevenin voltage, divided by the Thevenin resistance plus the load.' : "The load's current times its resistance.";
  }
  if (key.startsWith('V:')) {
    const name = key.slice(2);
    return `The voltage from ${name} down to ground: the supply minus every drop above ${name}, or the drops below ${name} added up.`;
  }
  const [id, q] = key.split(':');
  const red = sheet.reduce;
  if (!red || !red.ok) {
    return q === 'V' ? `${id}'s current times its resistance.` : `${id}'s voltage divided by its resistance.`;
  }
  const leaf = red.leaves.get(id);
  if (leaf && leaf.idle) return `Can any current get through ${id}? Follow its ends.`;
  const f = findInTree(red.root, id);
  if (!f || !f.parent) return q === 'V' ? `${id} is the only part, so it gets the whole supply.` : 'The supply voltage, divided by its resistance.';
  if (f.parent === red.root && f.parent.kind === 'series' && q === 'I') return `Everything from the supply goes through ${id}: it carries the total current.`;
  const sibs = f.parent.kids.filter((k) => k !== f.node).map((k) => words(k));
  if (f.parent.kind === 'series') {
    return q === 'I' ? `${id} is in series with ${list(sibs)}: the same current goes through both. Find that current first.`
      : `${id}'s current times its resistance.`;
  }
  return q === 'V' ? `${id} is across the same two points as ${list(sibs)}, so they share one voltage. Find it first.`
    : `${id}'s voltage divided by its resistance.`;
}

/* ---------------------------------------------------------- check my work */

const TOL = 0.02;
const ROUNDING = 0.01;        // around a loop: twice the worst 3-figure rounding (0.5 %) of the values typed

/** Where a node is, in words: "A", or "where R1, R2 and RL1 meet". */
function placeName(topo, n) {
  if (topo.names.has(n)) return `point ${topo.names.get(n)}`;
  if (n === topo.ground) return 'ground';
  const at = topo.parts.filter((p) => p.hi === n || p.lo === n).map((p) => p.id);
  if (topo.source && (topo.source.P === n || topo.source.N === n)) at.unshift(topo.source.id);
  return `where ${list(at)} meet`;
}

/**
 * The student's own numbers against each other. entries: key → typed text.
 * Returns [{ level: 'ok'|'bad', text, ids }]. Uses the circuit's wiring and current directions, never the answers.
 */
export function checkWork(sheet, entries) {
  const num = (k) => {
    const t = entries[k];
    if (t === undefined || !String(t).trim()) return null;
    const u = unitOf(t);
    const row = sheet.answers.get(k);
    if (u && row && u !== row.unit) return null;
    const x = parseEng(String(t));
    return x === null ? null : Math.abs(x);
  };
  const out = [];
  const { topo } = sheet;
  const fmt = (x, u) => formatEng(x, u);

  // 1. Ohm's law on each part
  let ohmChecked = 0;
  for (const p of topo.parts) {
    const V = num(`${p.id}:V`), I = num(`${p.id}:I`);
    if (V === null || I === null) continue;
    ohmChecked++;
    if (I === 0 && V === 0) continue;
    const R = I === 0 ? Infinity : V / I;
    if (!(Math.abs(R - p.R) / p.R <= TOL)) {
      out.push({ level: 'bad', ids: [p.id], text: `${p.id}: your voltage and current give ${Number.isFinite(R) ? fmt(R, 'Ω') : 'no resistance'}, but ${p.id} is ${fmt(p.R, 'Ω')}.` });
    }
  }

  // 2. KCL: at each node, what flows in equals what flows out (directions from the wiring's solve)
  const nodes = new Set();
  for (const p of topo.parts) { nodes.add(p.hi); nodes.add(p.lo); }
  let kclChecked = 0;
  const IT = num('IT');
  for (const n of nodes) {
    const ins = [], outs = [];
    let missing = false;
    for (const p of topo.parts) {
      if (p.hi === p.lo) continue;
      const I = num(`${p.id}:I`);
      if (p.lo === n) (I === null ? (missing = true) : ins.push([p.id, I]));
      if (p.hi === n) (I === null ? (missing = true) : outs.push([p.id, I]));
    }
    const s = topo.source;
    if (s && (n === s.P || n === s.N)) {
      if (IT === null) missing = true;
      else (n === s.P ? ins : outs).push([`${s.id} (I_T)`, IT]);
    }
    if (missing || !ins.length || !outs.length) continue;
    kclChecked++;
    const a = ins.reduce((t, [, x]) => t + x, 0), b = outs.reduce((t, [, x]) => t + x, 0);
    if (Math.abs(a - b) > TOL * Math.max(a, b)) {
      out.push({ level: 'bad', ids: [...ins, ...outs].map(([id]) => id.split(' ')[0]),
        text: `At ${placeName(topo, n)}: ${fmt(a, 'A')} flows in (${ins.map(([id]) => id).join(' + ')}) but ${fmt(b, 'A')} flows out (${outs.map(([id]) => id).join(' + ')}).` });
    }
  }

  // 3. KVL: the drops you typed have to agree around every loop (weighted union-find over node voltages)
  const parent = new Map(), off = new Map();      // potential(n) = potential(parent) + off
  const find = (n) => {
    if (!parent.has(n)) { parent.set(n, n); off.set(n, 0); }
    if (parent.get(n) === n) return n;
    const p = parent.get(n), r = find(p);
    off.set(n, off.get(n) + off.get(p));
    parent.set(n, r);
    return r;
  };
  const adj = new Map();
  const link = (a, b, who, d) => {
    for (const [x, y] of [[a, b], [b, a]]) { if (!adj.has(x)) adj.set(x, []); adj.get(x).push([y, who, d]); }
  };
  const pathBetween = (a, b) => {          // the edges [who, d] on the path a → b through edges already accepted
    const prev = new Map([[a, null]]);
    const q = [a];
    while (q.length) {
      const x = q.shift();
      if (x === b) break;
      for (const [y, who, d] of adj.get(x) || []) if (!prev.has(y)) { prev.set(y, [x, who, d]); q.push(y); }
    }
    const out = [];
    for (let x = b; prev.get(x); x = prev.get(x)[0]) out.push([prev.get(x)[1], prev.get(x)[2]]);
    return out;
  };
  // edge: potential(hi) − potential(lo) = d
  let kvlChecked = 0;
  const edge = (hi, lo, d, who) => {
    const rh = find(hi), rl = find(lo);
    if (rh !== rl) {
      parent.set(rh, rl);
      off.set(rh, d + off.get(lo) - off.get(hi));
      link(hi, lo, who, d);
      return;
    }
    kvlChecked++;
    const have = off.get(hi) - off.get(lo);
    const path = pathBetween(hi, lo);
    // Rounding: a value typed to 3 figures is within 0.5 % of the truth, so the typed values around a loop can
    // disagree by up to 0.5 % of their sum (13.5 V + 1.47 V against a 15 V supply). The supply's own V is exact.
    const typed = [[who, d], ...path].filter(([w]) => !(topo.source && w === topo.source.id)).reduce((s, [, x]) => s + Math.abs(x), 0);
    const scale = Math.max(Math.abs(d), Math.abs(have), topo.source ? topo.source.V * 0.05 : 0, 1e-9);
    if (Math.abs(have - d) > Math.max(TOL * scale, ROUNDING * typed)) {
      const loop = [...new Set([who, ...path.map(([w]) => w)])];
      const parts = loop.filter((x) => !String(x).startsWith('point'));
      out.push({ level: 'bad', ids: parts,
        text: loop.length === 2 && !loop.some((x) => topo.source && x === topo.source.id)
          ? `${loop[0]} and ${loop[1]} are across the same two points, so their voltages should match (you have ${fmt(Math.abs(d), 'V')} and ${fmt(Math.abs(have), 'V')}).`
          : `Around the loop through ${list(loop)}, your voltages don't add up (off by ${fmt(Math.abs(have - d), 'V')}).` });
    }
  };
  if (topo.source) edge(topo.source.P, topo.source.N, topo.source.V, topo.source.id);
  for (const p of topo.parts) {
    const V = num(`${p.id}:V`);
    if (V !== null && p.hi !== p.lo) edge(p.hi, p.lo, V, p.id);
  }
  for (const row of sheet.nodes) {
    const t = entries[row.key];
    if (t === undefined || !String(t).trim()) continue;
    const x = parseEng(String(t));
    if (x === null) continue;
    if (row.key === 'Vout') edge(row.from, row.to, x, 'V_out');
    else edge(row.node, topo.ground, x, `V_${row.key.slice(2)}`);
  }

  if (!ohmChecked && !kclChecked && !kvlChecked) {
    return [{ level: 'none', ids: [], text: 'Fill in a few voltages and currents first. This checks them against each other, not against the answers.' }];
  }
  if (!out.length) {
    const what = [ohmChecked && `Ohm's law on ${ohmChecked} part${ohmChecked > 1 ? 's' : ''}`, kclChecked && `currents at ${kclChecked} point${kclChecked > 1 ? 's' : ''}`,
      kvlChecked && `${kvlChecked} loop${kvlChecked > 1 ? 's' : ''}`].filter(Boolean);
    out.push({ level: 'ok', ids: [], text: `Your numbers agree with each other: ${list(what)}. That's a good sign, not a guarantee. Press Check to mark them.` });
  }
  return out;
}

/** Every cell's mark. */
export function gradeAll(sheet, entries) {
  const marks = {};
  for (const [key, row] of sheet.answers) {
    const g = gradeCell(entries[key], row);
    if (g.state === 'empty') continue;
    marks[key] = g.state === 'right' ? { state: 'right' } : { ...g, hint: hintFor(key, sheet) };
  }
  return marks;
}

/* --------------------------------------------------------------- weak spots */

const KIND_WORD = { sp: 'Series-parallel', bleeder: 'Bleeder', bridge: 'Bridge', board: 'Your circuits' };

/** What kind of thing a table box tests, in words: "Bleeder: load currents". */
export function categoryOf(key, sheet, kind) {
  const k = KIND_WORD[kind] || 'Practice';
  if (key === 'RT') return `${k}: total resistance`;
  if (key === 'IT') return `${k}: total current`;
  if (key === 'Vout') return 'Bridge: the output voltage';
  if (key === 'Vth' || key === 'Rth') return 'Bridge: Thevenin (V_th and R_th)';
  if (key.startsWith('V:')) return kind === 'bleeder' ? 'Bleeder: tap voltages' : `${k}: point voltages`;
  const [id, q] = key.split(':');
  const part = sheet.parts.find((p) => p.id === id);
  const what = q === 'V' ? 'voltages' : 'currents';
  if (part && part.role === 'load') return kind === 'bridge' ? 'Bridge: the load (Thevenin)' : `${k}: load ${what}`;
  if (part && part.role === 'bleeder') return `${k}: the bleeder`;
  if (kind === 'bridge') return `Bridge: arm ${what}`;
  if (kind === 'bleeder') return `Bleeder: divider ${what}`;
  const red = sheet.reduce;
  const f = red && red.ok ? findInTree(red.root, id) : null;
  if (f && f.parent) return `${k}: ${f.parent.kind === 'parallel' ? 'parallel branch' : 'series part'} ${what}`;
  return `${k}: part ${what}`;
}

/** The same for a step-by-step step. */
export function stepCategory(step, sheet, kind) {
  const k = KIND_WORD[kind] || 'Practice';
  if (step.id.startsWith('eq:') || step.id === 'P12' || step.id === 'P34') return `${k}: combining series and parallel`;
  if (['A0', 'B0', 'Vth', 'Rth', 'IL', 'VL'].includes(step.id)) return 'Bridge: Thevenin (V_th and R_th)';
  const keys = Object.keys(step.fill);
  if (keys.length) return categoryOf(keys.find((x) => !x.startsWith('V:')) || keys[0], sheet, kind);
  return `${k}: group voltages and currents`;
}

/** Add results to the weak-spot tally: results [{ cat, ok }]. Returns a new tally. */
export function tallyWeak(weak, results, now = Date.now()) {
  const out = { ...(weak || {}) };
  for (const { cat, ok } of results) {
    const w = { miss: 0, right: 0, ...(out[cat] || {}) };
    if (ok) w.right += 1; else w.miss += 1;
    w.last = now;
    out[cat] = w;
  }
  return out;
}

/** The worst few: most missed (by misses beyond rights, then misses), only ones missed at least once. */
export function topWeak(weak, n = 5) {
  return Object.entries(weak || {}).filter(([, w]) => w.miss > 0)
    .sort((a, b) => (b[1].miss - b[1].right) - (a[1].miss - a[1].right) || b[1].miss - a[1].miss || b[1].last - a[1].last)
    .slice(0, n).map(([cat, w]) => ({ cat, ...w }));
}

/** The kind of circuit to practise a weak spot on. */
export const kindOfCategory = (cat) => (/^Bleeder/.test(cat) ? 'bleeder' : /^Bridge/.test(cat) ? 'bridge' : /^Series-parallel/.test(cat) ? 'sp' : null);
