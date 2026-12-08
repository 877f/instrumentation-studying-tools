/* Guided practice: the same circuit, one step at a time, in the book's order.

   Series-parallel (and a bridge with no load): combine from the far end until R_T, then I_T, then back out:
   a series group hands its current to each part in it (ask the part's voltage); a parallel group hands its
   voltage to each branch (ask the branch's current). A voltage from a lettered point to ground is named as that
   point's voltage. A bridge with a load across the middle goes by Thevenin: the load out, V_A and V_B, V_th,
   the supply shorted, R_th, the load current, then everything else.

   Each step: { id, ask, unit, value, ids (parts to light up), hint (words only), show (the formula with the
   numbers, for after Check), fill (table keys this step answers: key → value) }. */

import { formatEng } from './units.js';
import { findBridge } from './bridge.js';
import { registry as defaultRegistry } from '../components/registry.js';

const f = (v, u) => formatEng(v, u);
/* A number that's added or subtracted in the working, with enough figures that the 3-figure result checks out on a
   calculator: 4.950 V − 5.455 V = −505 mV, not 4.95 V − 5.46 V. (Two close voltages lose figures when subtracted.) */
const keep = (x, result, u) => {
  if (!x || !result) return f(x, u);
  const sig = 3 + Math.floor(Math.log10(Math.abs(x))) - Math.floor(Math.log10(Math.abs(result)));
  return formatEng(x, u, Math.min(6, Math.max(3, sig)));
};
const lab = (e) => (e.kind === 'leaf' ? e.id : e.alias === 'R_T' ? 'R_T' : `R_${e.alias.slice(1)}`);
const leavesOf = (e) => (e.kind === 'leaf' ? [e.id] : e.kids.flatMap(leavesOf));
const ctext = (e) => e.kids.map(lab).join(e.kind === 'series' ? ' + ' : ' ∥ ');

/**
 * guidedSteps(circuit, sheet, kind) → { ok: true, steps, how: 'reduce' | 'thevenin' } or { ok: false, message }
 * sheet: practiceSheet() for the same circuit.
 */
export function guidedSteps(circuit, sheet, kind, opts = {}) {
  if (!sheet.ok) return { ok: false, message: sheet.message };
  if (kind === 'bridge' && sheet.load) return theveninSteps(circuit, sheet, opts);
  const red = sheet.reduce;
  if (!red || !red.ok) {
    return { ok: false, message: red && red.reason === 'not-series-parallel'
      ? "Step by step works on series-parallel circuits (and a bridge with a load, by Thevenin). This one is neither, so use the table."
      : (red && red.message) || 'Step by step needs one supply and resistors.' };
  }
  const { topo } = sheet;
  const steps = [];
  const nameOf = (a, b) => {           // a lettered point to ground: that point's voltage
    if (b === topo.ground && topo.names.has(a)) return topo.names.get(a);
    if (a === topo.ground && topo.names.has(b)) return topo.names.get(b);
    return null;
  };
  const filledNodes = new Set();
  const tapFill = (fill, name, v) => { if (name && sheet.answers.has(`V:${name}`)) { fill[`V:${name}`] = Math.abs(v); filledNodes.add(name); } };

  // 1. combine, from the far end
  for (const s of red.steps) {
    const kids = s.kids.map(lab);
    const R = s.R;
    let show, hint;
    if (s.kind === 'series') {
      hint = 'In series, resistances add.';
      show = `${lab(s)} = ${kids.join(' + ')} = ${s.kids.map((k) => f(k.R, 'Ω')).join(' + ')} = ${f(R, 'Ω')}`;
    } else if (s.kids.length === 2) {
      hint = 'Two in parallel: multiply them, then divide by their sum. The answer is smaller than either one.';
      const [a, b] = s.kids;
      show = `${lab(s)} = ${kids[0]} × ${kids[1]} ÷ (${kids[0]} + ${kids[1]}) = ${f(a.R, 'Ω')} × ${f(b.R, 'Ω')} ÷ (${f(a.R, 'Ω')} + ${f(b.R, 'Ω')}) = ${f(R, 'Ω')}`;
    } else {
      hint = 'Several in parallel: add up one-over each resistance, then take one over the total.';
      show = `${lab(s)} = 1 ÷ (${kids.map((k) => `1 ÷ ${k}`).join(' + ')}) = 1 ÷ (${s.kids.map((k) => `1 ÷ ${f(k.R, 'Ω')}`).join(' + ')}) = ${f(R, 'Ω')}`;
    }
    const isRoot = s === red.root;
    steps.push({ id: `eq:${s.alias}`, unit: 'Ω', value: R, ids: leavesOf(s), hint, show,
      ask: `${list(kids)} are in ${s.kind}. Combine them${isRoot ? ' into the total resistance' : ''}: ${lab(s)} = ?`,
      fill: isRoot ? { RT: R } : {} });
  }
  if (red.root.kind === 'leaf') {
    steps.push({ id: 'eq:R_T', unit: 'Ω', value: red.root.R, ids: [red.root.id], hint: 'There is only one resistor.',
      show: `R_T = ${red.root.id} = ${f(red.root.R, 'Ω')}`, ask: `What is the total resistance, R_T?`, fill: { RT: red.root.R } });
  }

  // 2. the total current
  const { V, r } = red.source;
  steps.push({ id: 'IT', unit: 'A', value: red.IT, ids: [red.source.id], fill: { IT: red.IT },
    ask: `The supply is ${f(V, 'V')}. What current does it push out? I_T = ?`,
    hint: r > 0 ? "The supply voltage divided by the total resistance plus the supply's own internal resistance."
      : 'The supply voltage divided by the total resistance.',
    show: r > 0 ? `I_T = V_S ÷ (R_T + r) = ${f(V, 'V')} ÷ (${f(red.RT, 'Ω')} + ${f(r, 'Ω')}) = ${f(red.IT, 'A')}`
      : `I_T = V_S ÷ R_T = ${f(V, 'V')} ÷ ${f(red.RT, 'Ω')} = ${f(red.IT, 'A')}` });

  // 3. back out: series groups share a current, parallel groups share a voltage
  const leafNodes = new Map(topo.parts.map((p) => [p.id, [p.hi, p.lo]]));
  const ends = (e) => (e.kind === 'leaf' ? leafNodes.get(e.id) : [e.a, e.b]);
  const expand = (e) => {
    const via = e === red.root ? 'the supply' : lab(e);
    for (const k of e.kids) {
      const name = nameOf(...ends(k));
      const tapNote = name ? ` (that's also V_${name}, from ${name} to ground)` : '';
      const fill = {};
      tapFill(fill, name, k.V);
      if (e.kind === 'series') {
        if (k.kind === 'leaf') {
          fill[`${k.id}:V`] = k.V; fill[`${k.id}:I`] = k.I;
          steps.push({ id: `V:${k.id}`, unit: 'V', value: k.V, ids: [k.id], fill,
            ask: `${k.id} is in series, so it carries the same ${f(k.I, 'A')} as ${via}. What's the voltage across ${k.id}${tapNote}?`,
            hint: 'Current times resistance.', show: `V_${k.id} = I × ${k.id} = ${f(k.I, 'A')} × ${f(k.R, 'Ω')} = ${f(k.V, 'V')}` });
        } else {
          steps.push({ id: `V:${k.alias}`, unit: 'V', value: k.V, ids: leavesOf(k), fill,
            ask: `${lab(k)} (${ctext(k)}) is in series too, so it carries ${f(k.I, 'A')}. What's the voltage across ${lab(k)}${tapNote}?`,
            hint: 'Current times resistance: use the combined resistance of that group.',
            show: `${name ? `V_${name}` : `V across ${lab(k)}`} = I × ${lab(k)} = ${f(k.I, 'A')} × ${f(k.R, 'Ω')} = ${f(k.V, 'V')}` });
          expand(k);
        }
      } else if (k.kind === 'leaf') {
        fill[`${k.id}:V`] = k.V; fill[`${k.id}:I`] = k.I;
        steps.push({ id: `I:${k.id}`, unit: 'A', value: k.I, ids: [k.id], fill,
          ask: `${k.id} is across the same two points as ${e === red.root ? 'the supply' : `the rest of ${lab(e)}`}, so it has the same ${f(k.V, 'V')}${tapNote}. What current flows through ${k.id}?`,
          hint: 'Voltage divided by resistance.', show: `I_${k.id} = V ÷ ${k.id} = ${f(k.V, 'V')} ÷ ${f(k.R, 'Ω')} = ${f(k.I, 'A')}` });
      } else {
        steps.push({ id: `I:${k.alias}`, unit: 'A', value: k.I, ids: leavesOf(k), fill,
          ask: `The branch ${lab(k)} (${ctext(k)}) has the same ${f(k.V, 'V')} across it${tapNote}. What current flows into that branch?`,
          hint: 'Voltage divided by the branch’s combined resistance.',
          show: `I into ${lab(k)} = V ÷ ${lab(k)} = ${f(k.V, 'V')} ÷ ${f(k.R, 'Ω')} = ${f(k.I, 'A')}` });
        expand(k);
      }
    }
  };
  if (red.root.kind === 'leaf') {
    const k = red.root;
    steps.push({ id: `V:${k.id}`, unit: 'V', value: k.V, ids: [k.id], fill: { [`${k.id}:V`]: k.V, [`${k.id}:I`]: k.I },
      ask: `${k.id} is the only resistor. What's the voltage across it?`, hint: 'It gets the whole supply.', show: `V_${k.id} = V_S = ${f(k.V, 'V')}` });
  } else expand(red.root);

  // 4. any lettered point not covered yet, then the bridge's output
  for (const row of sheet.nodes) {
    if (!row.key.startsWith('V:')) continue;
    const name = row.key.slice(2);
    if (filledNodes.has(name)) continue;
    const path = pathToGround(topo, row.node);
    const terms = path.map(([id, sign]) => `${sign < 0 ? '− ' : ''}V_${id}`).join(' + ').replace(/\+ −/g, '−');
    const nums = path.map(([id, sign]) => `${sign < 0 ? '− ' : ''}${keep(sheet.answers.get(`${id}:V`).value, row.value, 'V')}`).join(' + ').replace(/\+ −/g, '−');
    steps.push({ id: `node:${name}`, unit: 'V', value: row.value, ids: path.map(([id]) => id), fill: { [row.key]: row.value },
      ask: `What's the voltage at ${name}, measured to ground? V_${name} = ?`,
      hint: `Add up the drops on the way from ${name} down to ground.`,
      show: path.length ? `V_${name} = ${terms} = ${nums} = ${f(row.value, 'V')}` : `V_${name} = ${f(row.value, 'V')}` });
  }
  const out = sheet.answers.get('Vout');
  if (out) {
    const A = sheet.answers.get('V:A').value, B = sheet.answers.get('V:B').value;
    steps.push({ id: 'Vout', unit: 'V', value: out.value, ids: [], fill: { Vout: out.value }, signed: true,
      ask: 'The bridge output: V_out = V_A − V_B = ?', hint: 'A minus B. It can come out negative.',
      show: `V_out = V_A − V_B = ${keep(A, out.value, 'V')} − ${keep(B, out.value, 'V')} = ${f(out.value, 'V')}` });
  }
  return { ok: true, steps: withSlack(steps, sheet), how: 'reduce' };
}

const list = (xs) => (xs.length < 3 ? xs.join(' and ') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`);

/** A step answers the same as a table box: it gets that box's rounding allowance (a bridge's V_out, V_th, …). */
function withSlack(steps, sheet) {
  for (const s of steps) {
    const row = Object.keys(s.fill).map((k) => sheet.answers.get(k))
      .find((r) => r && r.slack && Math.abs(Math.abs(r.value) - Math.abs(s.value)) <= 1e-9 * Math.abs(s.value));
    if (row) s.slack = row.slack;
  }
  return steps;
}

/** The parts from node n down to ground, each with +1 (drop going down) or −1. */
function pathToGround(topo, n) {
  const prev = new Map([[n, null]]);
  const q = [n];
  while (q.length) {
    const x = q.shift();
    if (x === topo.ground) break;
    for (const p of topo.parts) {
      if (p.hi === p.lo) continue;
      const y = p.hi === x ? p.lo : p.lo === x ? p.hi : null;
      if (y === null || prev.has(y)) continue;
      prev.set(y, [x, p.id, p.hi === x ? 1 : -1]);
      q.push(y);
    }
  }
  const out = [];
  for (let x = topo.ground; prev.get(x); x = prev.get(x)[0]) out.unshift([prev.get(x)[1], prev.get(x)[2]]);
  return out;
}

/** A bridge with a load across A–B, by Thevenin. */
function theveninSteps(circuit, sheet, opts) {
  const br = findBridge({ ...circuit, components: circuit.components.filter((c) => c.id !== sheet.load) }, { registry: opts.registry || defaultRegistry });
  if (!br) return { ok: false, message: "Step by step needs the four arms of a bridge. Use the table for this one." };
  const ro = br.roles;
  const R = (id) => sheet.parts.find((p) => p.id === id).R;
  const [R1, R2, R3, R4] = [R(ro.R1), R(ro.R2), R(ro.R3), R(ro.R4)];
  const L = sheet.load, RL = sheet.parts.find((p) => p.id === L).R;
  const V = sheet.supply.V;
  const VA0 = V * R2 / (R1 + R2), VB0 = V * R4 / (R3 + R4), Vth = VA0 - VB0;
  const P12 = R1 * R2 / (R1 + R2), P34 = R3 * R4 / (R3 + R4), Rth = P12 + P34;
  const IL = Vth / (Rth + RL);
  const VA = VA0 - IL * P12, VB = VB0 + IL * P34;
  const [a1, a2, a3, a4] = [ro.R1, ro.R2, ro.R3, ro.R4];
  const st = (id, unit, value, ids, ask, hint, show, fill = {}, signed = false) => ({ id, unit, value, ids, ask, hint, show, fill, signed });
  const steps = [
    st('A0', 'V', VA0, [a1, a2], `Take ${L} out. Then the left side is a plain divider. What's the voltage at A?`,
      'The supply times the bottom resistor over the two added.', `V_A = V_S × ${a2} ÷ (${a1} + ${a2}) = ${f(V, 'V')} × ${f(R2, 'Ω')} ÷ (${f(R1, 'Ω')} + ${f(R2, 'Ω')}) = ${f(VA0, 'V')}`),
    st('B0', 'V', VB0, [a3, a4], `Still with ${L} out, the right side: what's the voltage at B?`,
      'Same as the left side, with the right-hand resistors.', `V_B = V_S × ${a4} ÷ (${a3} + ${a4}) = ${f(V, 'V')} × ${f(R4, 'Ω')} ÷ (${f(R3, 'Ω')} + ${f(R4, 'Ω')}) = ${f(VB0, 'V')}`),
    st('Vth', 'V', Vth, [], 'The Thevenin voltage is what the load would see: V_th = V_A − V_B = ?',
      'A minus B, with the load out. It can be negative.', `V_th = ${keep(VA0, Vth, 'V')} − ${keep(VB0, Vth, 'V')} = ${f(Vth, 'V')}`, { Vth }, true),
    st('P12', 'Ω', P12, [a1, a2], `Now short the supply. Looking in from A, ${a1} and ${a2} are in parallel. ${a1} ∥ ${a2} = ?`,
      'Multiply them, then divide by their sum.', `${a1} ∥ ${a2} = ${f(R1, 'Ω')} × ${f(R2, 'Ω')} ÷ (${f(R1, 'Ω')} + ${f(R2, 'Ω')}) = ${f(P12, 'Ω')}`),
    st('P34', 'Ω', P34, [a3, a4], `From B, ${a3} and ${a4} are in parallel too. ${a3} ∥ ${a4} = ?`,
      'Multiply them, then divide by their sum.', `${a3} ∥ ${a4} = ${f(R3, 'Ω')} × ${f(R4, 'Ω')} ÷ (${f(R3, 'Ω')} + ${f(R4, 'Ω')}) = ${f(P34, 'Ω')}`),
    st('Rth', 'Ω', Rth, [a1, a2, a3, a4], 'From A to B those two groups are in series. R_th = ?', 'In series, they add.',
      `R_th = ${f(P12, 'Ω')} + ${f(P34, 'Ω')} = ${f(Rth, 'Ω')}`, { Rth }),
    st('IL', 'A', Math.abs(IL), [L], `Put ${L} back. What current flows through it?`,
      'The Thevenin voltage divided by the Thevenin resistance plus the load.',
      `I_L = V_th ÷ (R_th + ${L}) = ${f(Math.abs(Vth), 'V')} ÷ (${f(Rth, 'Ω')} + ${f(RL, 'Ω')}) = ${f(Math.abs(IL), 'A')}`,
      { [`${L}:I`]: Math.abs(IL) }),
    st('VL', 'V', Math.abs(IL * RL), [L], `And the voltage across ${L}?`, 'Its current times its resistance.',
      `V_L = I_L × ${L} = ${f(Math.abs(IL), 'A')} × ${f(RL, 'Ω')} = ${f(Math.abs(IL * RL), 'V')}`, { [`${L}:V`]: Math.abs(IL * RL), Vout: IL * RL }),
    st('A', 'V', VA, [a1, a2, L], `The load current ${IL >= 0 ? 'leaves' : 'enters'} A through the left side's Thevenin resistance. What is V_A now?`,
      `The open voltage at A, ${IL >= 0 ? 'less' : 'plus'} the load current times ${a1} ∥ ${a2}.`,
      `V_A = ${f(VA0, 'V')} ${IL >= 0 ? '−' : '+'} ${f(Math.abs(IL), 'A')} × ${f(P12, 'Ω')} = ${f(VA, 'V')}`, { 'V:A': VA }, true),
    st('B', 'V', VB, [a3, a4, L], 'And V_B now?', `The open voltage at B, ${IL >= 0 ? 'plus' : 'less'} the load current times ${a3} ∥ ${a4}.`,
      `V_B = ${f(VB0, 'V')} ${IL >= 0 ? '+' : '−'} ${f(Math.abs(IL), 'A')} × ${f(P34, 'Ω')} = ${f(VB, 'V')}`, { 'V:B': VB }, true),
  ];
  // the four arms: voltage from the points, then current
  for (const [id, Rv, v, from] of [[a1, R1, V - VA, `the supply minus V_A`], [a2, R2, VA, 'V_A'], [a3, R3, V - VB, 'the supply minus V_B'], [a4, R4, VB, 'V_B']]) {
    steps.push(st(`V:${id}`, 'V', Math.abs(v), [id], `What's the voltage across ${id}?`, `It's ${from}.`,
      `V_${id} = ${from === 'V_A' || from === 'V_B' ? from : `${f(V, 'V')} − ${keep(V - v, v, 'V')}`} = ${f(Math.abs(v), 'V')}`, { [`${id}:V`]: Math.abs(v) }));
    steps.push(st(`I:${id}`, 'A', Math.abs(v) / Rv, [id], `And the current through ${id}?`, 'Voltage divided by resistance.',
      `I_${id} = ${f(Math.abs(v), 'V')} ÷ ${f(Rv, 'Ω')} = ${f(Math.abs(v) / Rv, 'A')}`, { [`${id}:I`]: Math.abs(v) / Rv }));
  }
  const IT = (V - VA) / R1 + (V - VB) / R3;
  steps.push(st('IT', 'A', IT, [a1, a3], 'The supply feeds both top arms. I_T = ?', 'Add the currents in the two top arms.',
    `I_T = I_${a1} + I_${a3} = ${f((V - VA) / R1, 'A')} + ${f((V - VB) / R3, 'A')} = ${f(IT, 'A')}`, { IT }));
  steps.push(st('RT', 'Ω', V / IT, [], 'And the total resistance the supply sees? R_T = ?', 'The supply voltage divided by the total current.',
    `R_T = V_S ÷ I_T = ${f(V, 'V')} ÷ ${f(IT, 'A')} = ${f(V / IT, 'Ω')}`, { RT: V / IT }));
  return { ok: true, steps: withSlack(steps, sheet), how: 'thevenin' };
}
