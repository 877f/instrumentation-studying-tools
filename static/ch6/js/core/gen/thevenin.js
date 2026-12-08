/* 6-6 Thevenin's theorem. Two shapes, half the time each:
   - divider: VS, R1 down to node X, R2 from X to the bottom rail, R3 from X to terminal A, load RL across A–B;
   - bridge: an unbalanced Wheatstone bridge with the load RL across its middle (A to B).
   The student finds V_TH, R_TH, then I_L and V_L for the load. */

import { rng, pick, chance, e12, par } from '../num.js';
import { theveninDividerCircuit, bridgeCircuit, equivalentCircuit, figure } from '../draw.js';
import { ask, num, choice, t, eq, note, keep, fmt, fmtFull } from './common.js';

const SOURCES = [5, 9, 10, 12, 15, 18, 20, 24];
export const HIGHER = ['A is higher', 'B is higher'];

export function randomSpec(rnd) {
  if (chance(rnd, 0.5)) {
    return { shape: 'divider', VS: pick(rnd, SOURCES), R1: e12(rnd, [1e3, 1e3, 1e4]), R2: e12(rnd, [1e3, 1e3, 1e4]),
      R3: e12(rnd, [1e3]), RL: e12(rnd, [1e3, 1e3, 1e4]) };
  }
  let arms;
  const V = pick(rnd, SOURCES);
  do arms = [0, 0, 0, 0].map(() => e12(rnd, [1e3])); while (!bridgeFair(V, arms));
  return { shape: 'bridge', V, arms, RL: e12(rnd, [1e3, 1e4]) };
}

/** An unbalanced bridge with an output big enough to be a real question (at least 3 % of the supply). */
export function bridgeFair(V, [R1, R2, R3, R4]) {
  return Math.abs(R2 / (R1 + R2) - R4 / (R3 + R4)) >= 0.03;
}

export function workDivider(s) {
  const VTH = (s.VS * s.R2) / (s.R1 + s.R2);
  const p12 = par(s.R1, s.R2);
  const RTH = s.R3 + p12;
  const IL = VTH / (RTH + s.RL);
  const VL = IL * s.RL;
  return { VTH, p12, RTH, IL, VL };
}

export function workBridge(s) {
  const [R1, R2, R3, R4] = s.arms;
  const VA = (s.V * R2) / (R1 + R2), VB = (s.V * R4) / (R3 + R4);
  const VTH = VA - VB;                        // A relative to B
  const p12 = par(R1, R2), p34 = par(R3, R4);
  const RTH = p12 + p34;
  const IL = Math.abs(VTH) / (RTH + s.RL);
  const VL = IL * s.RL;
  return { VA, VB, VTH, p12, p34, RTH, IL, VL };
}

export function make(seed, given) {
  const rnd = rng(seed);
  const s = given || randomSpec(rnd);
  return s.shape === 'bridge' ? bridgeProblem(seed, s) : dividerProblem(seed, s);
}

const loadSteps = (w, RL) => [
  t('Put R_L back, connected to the Thevenin equivalent: V_TH in series with R_TH.'),
  eq(`I_L = V_TH ÷ (R_TH + R_L) = ${fmt(Math.abs(w.VTH), 'V')} ÷ (${fmt(w.RTH, 'Ω')} + ${fmt(RL, 'Ω')}) = ${fmt(w.IL, 'A')}`),
  eq(`V_L = I_L × R_L = ${fmt(w.IL, 'A')} × ${fmt(RL, 'Ω')} = ${fmt(w.VL, 'V')}`),
];

function dividerProblem(seed, s) {
  const w = workDivider(s);
  const circuit = theveninDividerCircuit(s);
  const A = 'JA.j', B = 'JB.j';
  const asks = [
    ask('VTH', 'Thevenin voltage, V_TH', num('V', w.VTH, { q: 'Vab', a: A, b: B, remove: ['RL'] })),
    ask('RTH', 'Thevenin resistance, R_TH', num('Ω', w.RTH, { q: 'Rab', a: A, b: B, remove: ['RL'] })),
    ask('IL', 'Load current, I_L', num('A', w.IL, { q: 'I', id: 'RL' })),
    ask('VL', 'Load voltage, V_L', num('V', w.VL, { q: 'V', id: 'RL' })),
  ];
  const [vs, r1, r2, r3] = [fmt(s.VS, 'V'), fmt(s.R1, 'Ω'), fmt(s.R2, 'Ω'), fmt(s.R3, 'Ω')];
  const steps = [
    {
      title: 'Step 1 · V_TH: take the load out',
      figure: { circuit: figure(circuit, { ghost: ['RL'] }) },
      lines: [
        t('Remove R_L. With nothing connected across A and B, no current flows through R3, so it drops no voltage: the voltage from A to B is the voltage across R2. R1 and R2 form a plain voltage divider.'),
        eq(`V_TH = V_S × R_2 ÷ (R_1 + R_2) = ${vs} × ${r2} ÷ (${r1} + ${r2}) = ${fmt(w.VTH, 'V')}`),
      ],
    },
    {
      title: 'Step 2 · R_TH: short the source',
      figure: { circuit: figure(circuit, { ghost: ['RL'], short: ['VS'] }) },
      lines: [
        t('Replace V_S with a short and look back into the circuit from A and B. R1 and R2 now both run from node X to the bottom rail, so R1 and R2 are in parallel. That pair is in series with R3.'),
        eq(`R_1 ∥ R_2 = (R_1 × R_2) ÷ (R_1 + R_2) = (${r1} × ${r2}) ÷ (${r1} + ${r2}) = ${fmt(w.p12, 'Ω')}`),
        eq(`R_TH = R_3 + R_1 ∥ R_2 = ${r3} + ${fmt(w.p12, 'Ω')} = ${fmt(w.RTH, 'Ω')}`),
      ],
    },
    {
      title: 'Step 3 · The load',
      figure: { circuit: equivalentCircuit({ VTH: w.VTH, RTH: w.RTH, RL: s.RL }) },
      lines: loadSteps(w, s.RL),
    },
  ];
  // KCL at node X in the full circuit, from the Thevenin answers: the load current comes through R3
  const VX = w.VL + w.IL * s.R3;
  return {
    topic: '6-6', seed, spec: s, title: 'Thevenin’s theorem',
    task: 'Find the Thevenin equivalent of the circuit as seen by the load R_L (between A and B), then the load current and load voltage.',
    hint: 'Take the load out first and find the voltage it was across. For the resistance, replace the source with a wire and look back in from the load’s terminals.',
    circuit, givens: [], asks, steps,
    laws: [(s.VS - VX) / s.R1 - VX / s.R2 - w.IL, w.VTH - w.IL * w.RTH - w.VL],
  };
}

function bridgeProblem(seed, s) {
  const w = workBridge(s);
  const circuit = bridgeCircuit({ V: s.V, arms: s.arms, RL: s.RL });
  const A = 'JA.j', B = 'JB.j';
  const higher = w.VTH > 0 ? HIGHER[0] : HIGHER[1];
  const asks = [
    ask('VTH', 'Thevenin voltage, V_TH',
      num('V', Math.abs(w.VTH), { q: 'Vab', a: A, b: B, remove: ['RL'] }),
      choice(HIGHER, higher, { q: 'higher', a: A, b: B, names: HIGHER, remove: ['RL'] })),
    ask('RTH', 'Thevenin resistance, R_TH', num('Ω', w.RTH, { q: 'Rab', a: A, b: B, remove: ['RL'] })),
    ask('IL', 'Load current, I_L', num('A', w.IL, { q: 'I', id: 'RL' })),
    ask('VL', 'Load voltage, V_L', num('V', w.VL, { q: 'V', id: 'RL' })),
  ];
  const [R1, R2, R3, R4] = s.arms.map((r) => fmt(r, 'Ω'));
  const vs = fmt(s.V, 'V');
  const steps = [
    {
      title: 'Step 1 · V_TH: take the load out',
      figure: { circuit: figure(circuit, { ghost: ['RL'] }) },
      lines: [
        t('Remove R_L. Each side of the bridge is now a plain voltage divider across the supply: R1 over R2 sets the voltage at A, and R3 over R4 sets the voltage at B.'),
        eq(`V_A = V_S × R_2 ÷ (R_1 + R_2) = ${vs} × ${R2} ÷ (${R1} + ${R2}) = ${fmtFull(w.VA, 'V')}`),
        eq(`V_B = V_S × R_4 ÷ (R_3 + R_4) = ${vs} × ${R4} ÷ (${R3} + ${R4}) = ${fmtFull(w.VB, 'V')}`),
        keep('Keep full precision on V_A and V_B before subtracting. They are close together, so rounding them first can change the answer.'),
        eq(`V_TH = V_A − V_B = ${fmtFull(w.VA, 'V')} − ${fmtFull(w.VB, 'V')} = ${fmt(w.VTH, 'V')}, so V_TH = ${fmt(Math.abs(w.VTH), 'V')}: ${higher}.`),
      ],
    },
    {
      title: 'Step 2 · R_TH: short the source',
      figure: { circuit: figure(circuit, { ghost: ['RL'], short: ['VS'] }) },
      lines: [
        t('Replace V_S with a short. The top and bottom rails become the same point. Looking in from A, R1 and R2 both run from A to that point, so R1 and R2 are in parallel. From B, R3 and R4 are in parallel. The two pairs are in series between A and B.'),
        eq(`R_1 ∥ R_2 = (${R1} × ${R2}) ÷ (${R1} + ${R2}) = ${fmt(w.p12, 'Ω')}`),
        eq(`R_3 ∥ R_4 = (${R3} × ${R4}) ÷ (${R3} + ${R4}) = ${fmt(w.p34, 'Ω')}`),
        eq(`R_TH = R_1 ∥ R_2 + R_3 ∥ R_4 = ${fmt(w.p12, 'Ω')} + ${fmt(w.p34, 'Ω')} = ${fmt(w.RTH, 'Ω')}`),
      ],
    },
    {
      title: 'Step 3 · The load',
      figure: { circuit: equivalentCircuit({ VTH: Math.abs(w.VTH), RTH: w.RTH, RL: s.RL }) },
      lines: [...loadSteps(w, s.RL), note(`Current flows through R_L from ${w.VTH > 0 ? 'A to B' : 'B to A'}, from the higher point to the lower one.`)],
    },
  ];
  // the loaded bridge, from the Thevenin answers: each midpoint sags by I_L times its side's resistance
  const sgn = Math.sign(w.VTH);
  const VAl = w.VA - sgn * w.IL * w.p12, VBl = w.VB + sgn * w.IL * w.p34;
  return {
    topic: '6-6', seed, spec: s, title: 'Thevenin’s theorem (bridge)',
    task: 'Find the Thevenin equivalent of the bridge as seen by the load R_L (between A and B), then the load current and load voltage. Give V_TH’s size and which point is higher.',
    hint: 'Take the load out first: each side of the bridge is then its own voltage divider. For the resistance, replace the source with a wire, so the top and bottom rails become one point.',
    circuit, givens: [], asks, steps,
    laws: [
      (s.V - VAl) / s.arms[0] - VAl / s.arms[1] - sgn * w.IL,     // KCL at A
      (s.V - VBl) / s.arms[2] - VBl / s.arms[3] + sgn * w.IL,     // KCL at B
      Math.abs(VAl - VBl) - w.VL,                                // KVL through the load
    ],
  };
}
