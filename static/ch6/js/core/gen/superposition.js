/* 6-8 Superposition, on the user's topology: V1 on the left, V2 on the right, R1 across the top left, R2 across
   the top right, R3 from the center node to ground. Source values are random, and sometimes one source is
   flipped. The student finds one resistor's current (size and direction) and voltage (size and which end is +). */

import { rng, pick, chance, e12, par } from '../num.js';
import { superpositionCircuit, figure, DIRS, ENDS, plusEnd } from '../draw.js';
import { ask, num, choice, t, eq, note, fmt } from './common.js';

const SOURCES = [5, 6, 9, 10, 12, 15, 18, 20, 24];

export function randomSpec(rnd) {
  const flip = chance(rnd, 0.35) ? pick(rnd, [1, 2]) : 0;
  return {
    V1: pick(rnd, SOURCES), V2: pick(rnd, SOURCES),
    R1: e12(rnd, [1e3]), R2: e12(rnd, [1e3]), R3: e12(rnd, [1e3, 1e3, 1e4]),
    flip1: flip === 1, flip2: flip === 2,
    target: pick(rnd, ['R1', 'R2', 'R3']),
  };
}

/** Every value, worked the textbook way. Signs: R1 and R2 positive to the right (→), R3 positive down (↓). */
export function work(s) {
  const e1 = s.flip1 ? -s.V1 : s.V1;       // the top of V1 relative to the bottom rail
  const e2 = s.flip2 ? -s.V2 : s.V2;
  // V1 alone: V2 shorted, so R2 ∥ R3, in series with R1
  const p23 = par(s.R2, s.R3);
  const RT1 = s.R1 + p23;
  const I1a = e1 / RT1;                   // through R1, → when positive
  const Vca = I1a * p23;                  // the center node
  const I3a = Vca / s.R3, I2a = Vca / s.R2;
  // V2 alone: V1 shorted, so R1 ∥ R3, in series with R2
  const p13 = par(s.R1, s.R3);
  const RT2 = s.R2 + p13;
  const I2b = e2 / RT2;                   // through R2, ← when positive
  const Vcb = I2b * p13;
  const I3b = Vcb / s.R3, I1b = Vcb / s.R1;   // I1b is ← when positive
  // together (→ and ↓ positive)
  const I1 = I1a - I1b, I2 = I2a - I2b, I3 = I3a + I3b;
  return { e1, e2, p23, RT1, I1a, Vca, I3a, I2a, p13, RT2, I2b, Vcb, I3b, I1b, I1, I2, I3, Vc: Vca + Vcb };
}

/** Not a fair question: a current so close to zero that its direction is a coin flip. */
export function degenerate(s, w = work(s)) {
  const pairs = [[w.I1, w.I1a, -w.I1b], [w.I2, w.I2a, -w.I2b], [w.I3, w.I3a, w.I3b]];
  return pairs.some(([tot, a, b]) => Math.abs(tot) < 0.05 * Math.max(Math.abs(a), Math.abs(b)) || Math.abs(a) < 1e-12 || Math.abs(b) < 1e-12);
}

const arrowH = (i) => (i >= 0 ? '→' : '←');
const arrowV = (i) => (i >= 0 ? '↓' : '↑');
const mag = (v, u) => fmt(Math.abs(v), u);

export function make(seed, given) {
  const rnd = rng(seed);
  let s = given;
  if (!s) do s = randomSpec(rnd); while (degenerate(s));
  const w = work(s);
  const circuit = superpositionCircuit(s);
  const R = { R1: s.R1, R2: s.R2, R3: s.R3 };
  const I = { R1: w.I1, R2: w.I2, R3: w.I3 };
  const arrow = { R1: arrowH(w.I1), R2: arrowH(w.I2), R3: arrowV(w.I3) };
  const k = s.target;
  const n = k.slice(1);
  const orient = k === 'R3' ? 'v' : 'h';
  const Ik = Math.abs(I[k]), Vk = Ik * R[k];

  const asks = [
    ask(`I${n}`, `Current through ${k}`,
      num('A', Ik, { q: 'I', id: k }),
      choice(DIRS[orient], arrow[k], { q: 'dir', id: k })),
    ask(`V${n}`, `Voltage across ${k}`,
      num('V', Vk, { q: 'V', id: k }),
      choice(ENDS[orient], plusEnd(arrow[k]), { q: 'pol', id: k })),
  ];

  // ---- the worked solution
  const flipWord = (f, name) => (f ? ` ${name}'s + terminal is at the bottom, so on its own it pushes current the other way around the loop.` : '');
  const v1 = fmt(s.V1, 'V'), v2 = fmt(s.V2, 'V');
  const r1 = fmt(s.R1, 'Ω'), r2 = fmt(s.R2, 'Ω'), r3 = fmt(s.R3, 'Ω');
  const vals = (i1, i2, i3) => new Map([['R1', { i: i1, v: i1 * s.R1 }], ['R2', { i: i2, v: i2 * s.R2 }], ['R3', { i: i3, v: i3 * s.R3 }]]);
  const steps = [
    {
      title: 'Step 1 · V1 acting alone',
      figure: { circuit: figure(circuit, { short: ['V2'] }), values: vals(w.I1a, w.I2a, w.I3a) },
      lines: [
        t(`Replace V2 with a short (a plain wire). R2 and R3 now both run from the center node to the bottom rail, so R2 and R3 are in parallel. That pair is in series with R1.${flipWord(s.flip1, 'V1')}`),
        eq(`R_2 ∥ R_3 = (R_2 × R_3) ÷ (R_2 + R_3) = (${r2} × ${r3}) ÷ (${r2} + ${r3}) = ${fmt(w.p23, 'Ω')}`),
        eq(`R_T1 = R_1 + R_2 ∥ R_3 = ${r1} + ${fmt(w.p23, 'Ω')} = ${fmt(w.RT1, 'Ω')}`),
        eq(`I_1′ = V_1 ÷ R_T1 = ${v1} ÷ ${fmt(w.RT1, 'Ω')} = ${mag(w.I1a, 'A')} ${arrowH(w.I1a)} through R1`),
        eq(`V_C′ = I_1′ × (R_2 ∥ R_3) = ${mag(w.I1a, 'A')} × ${fmt(w.p23, 'Ω')} = ${mag(w.Vca, 'V')} at the center node`),
        eq(`I_2′ = V_C′ ÷ R_2 = ${mag(w.Vca, 'V')} ÷ ${r2} = ${mag(w.I2a, 'A')} ${arrowH(w.I2a)}`),
        eq(`I_3′ = V_C′ ÷ R_3 = ${mag(w.Vca, 'V')} ÷ ${r3} = ${mag(w.I3a, 'A')} ${arrowV(w.I3a)}`),
        note(`Check: I_2′ + I_3′ = ${mag(w.I2a + w.I3a, 'A')}, which is I_1′ (the current into the center node equals the current out).`),
      ],
    },
    {
      title: 'Step 2 · V2 acting alone',
      figure: { circuit: figure(circuit, { short: ['V1'] }), values: vals(-w.I1b, -w.I2b, w.I3b) },
      lines: [
        t(`Replace V1 with a short. R1 and R3 now both run from the center node to the bottom rail, so R1 and R3 are in parallel. That pair is in series with R2.${flipWord(s.flip2, 'V2')}`),
        eq(`R_1 ∥ R_3 = (R_1 × R_3) ÷ (R_1 + R_3) = (${r1} × ${r3}) ÷ (${r1} + ${r3}) = ${fmt(w.p13, 'Ω')}`),
        eq(`R_T2 = R_2 + R_1 ∥ R_3 = ${r2} + ${fmt(w.p13, 'Ω')} = ${fmt(w.RT2, 'Ω')}`),
        eq(`I_2″ = V_2 ÷ R_T2 = ${v2} ÷ ${fmt(w.RT2, 'Ω')} = ${mag(w.I2b, 'A')} ${arrowH(-w.I2b)} through R2`),
        eq(`V_C″ = I_2″ × (R_1 ∥ R_3) = ${mag(w.I2b, 'A')} × ${fmt(w.p13, 'Ω')} = ${mag(w.Vcb, 'V')} at the center node`),
        eq(`I_1″ = V_C″ ÷ R_1 = ${mag(w.Vcb, 'V')} ÷ ${r1} = ${mag(w.I1b, 'A')} ${arrowH(-w.I1b)}`),
        eq(`I_3″ = V_C″ ÷ R_3 = ${mag(w.Vcb, 'V')} ÷ ${r3} = ${mag(w.I3b, 'A')} ${arrowV(w.I3b)}`),
        note(`Check: I_1″ + I_3″ = ${mag(w.I1b + w.I3b, 'A')}, which is I_2″.`),
      ],
    },
    {
      title: 'Step 3 · Put the two results together',
      lines: [
        t('For each resistor, compare the two arrows. Same direction: add the currents. Opposite directions: subtract the smaller from the larger, and the larger one sets the direction.'),
        ...['R1', 'R2', 'R3'].map((id) => combineLine(id, w)),
      ],
    },
    {
      title: `Step 4 · ${k}`,
      lines: [
        eq(`I_${n} = ${mag(Ik, 'A')} ${arrow[k]}`),
        eq(`V_${n} = I_${n} × R_${n} = ${mag(Ik, 'A')} × ${fmt(R[k], 'Ω')} = ${fmt(Vk, 'V')}`),
        t(`Current enters ${k} at its ${plusEnd(arrow[k]).split(' ')[0].toLowerCase()} end, so that end is +.`),
      ],
    },
  ];

  return {
    topic: '6-8', seed, spec: s, title: 'Superposition',
    task: `Use superposition to find the current through ${k} and the voltage across it. Give each size, then pick the direction of the current and which end of ${k} is positive.`,
    hint: 'Take one source at a time and replace the other with a plain wire. Then look at which resistors end up side by side between the same two points.',
    circuit, givens: [], asks, steps,
    laws: [
      w.I1 - w.I2 - w.I3,                       // KCL at the center node
      w.e1 - w.I1 * s.R1 - w.I3 * s.R3,          // KVL around the left loop
      w.e2 + w.I2 * s.R2 - w.I3 * s.R3,          // KVL around the right loop
    ],
  };
}

function combineLine(id, w) {
  const n = id.slice(1);
  const [a, b, tot, arr] = id === 'R1' ? [w.I1a, -w.I1b, w.I1, arrowH]
    : id === 'R2' ? [w.I2a, -w.I2b, w.I2, arrowH] : [w.I3a, w.I3b, w.I3, arrowV];
  const A = fmt(Math.abs(a), 'A'), B = fmt(Math.abs(b), 'A'), T = fmt(Math.abs(tot), 'A');
  if (Math.sign(a) === Math.sign(b)) return eq(`${id}: ${A} ${arr(a)} and ${B} ${arr(b)} point the same way, so add: I_${n} = ${A} + ${B} = ${T} ${arr(tot)}`);
  const [big, small] = Math.abs(a) >= Math.abs(b) ? [A, B] : [B, A];
  return eq(`${id}: ${A} ${arr(a)} and ${B} ${arr(b)} are opposite, so subtract: I_${n} = ${big} − ${small} = ${T} ${arr(tot)}`);
}
