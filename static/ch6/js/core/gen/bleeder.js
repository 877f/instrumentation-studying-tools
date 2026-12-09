/* 6-3 Loaded voltage dividers. Two times in three: one tap (R1 over the bleeder R2, load R_L at A), asking the
   unloaded and loaded output, the load current, the bleeder current and the total current. Otherwise two taps like
   Floyd Fig. 6-28 (R1, A, R2, B, bleeder R3, loads RL1 at A and RL2 at B), asking both tap voltages and every
   load, bleeder and total current. */

import { rng, pick, chance, e12, par } from '../num.js';
import { dividerCircuit, figure } from '../draw.js';
import { ask, num, t, eq, note, fmt } from './common.js';

const SOURCES = [12, 15, 18, 20, 24, 30];

export function randomSpec(rnd) {
  const VS = pick(rnd, SOURCES);
  if (chance(rnd, 2 / 3)) {
    return { VS, chain: [e12(rnd, [1e3, 1e4]), e12(rnd, [1e3, 1e4])], loads: [e12(rnd, [1e3, 1e4, 1e4, 1e5])] };
  }
  return { VS, chain: [0, 0, 0].map(() => e12(rnd, [1e3, 1e4])), loads: [0, 0].map(() => e12(rnd, [1e4, 1e5])) };
}

export function workOne({ VS, chain: [R1, R2], loads: [RL] }) {
  const Vnl = (VS * R2) / (R1 + R2);
  const Rp = par(R2, RL), RT = R1 + Rp, IT = VS / RT, Vout = IT * Rp;
  return { Vnl, Rp, RT, IT, Vout, IL: Vout / RL, IB: Vout / R2 };
}

export function workTwo({ VS, chain: [R1, R2, R3], loads: [RL1, RL2] }) {
  const Ra = par(R3, RL2), Rb = R2 + Ra, Rc = par(RL1, Rb), RT = R1 + Rc;
  const IT = VS / RT, VA = IT * Rc, IL1 = VA / RL1, I2 = VA / Rb, VB = I2 * Ra;
  return { Ra, Rb, Rc, RT, IT, VA, IL1, I2, VB, IL2: VB / RL2, IB: VB / R3 };
}

export function make(seed, given) {
  const rnd = rng(seed);
  const s = given || randomSpec(rnd);
  return s.chain.length === 2 ? oneTap(seed, s) : twoTaps(seed, s);
}

function oneTap(seed, s) {
  const w = workOne(s);
  const [R1, R2] = s.chain, [RL] = s.loads;
  const circuit = dividerCircuit(s);
  const A = 'JA.j';
  const asks = [
    ask('VNL', 'Output voltage with no load (R_L removed)', num('V', w.Vnl, { q: 'Vnode', term: A, remove: ['RL'] })),
    ask('VOUT', 'Output voltage with the load', num('V', w.Vout, { q: 'Vnode', term: A })),
    ask('IL', 'Load current, I_L', num('A', w.IL, { q: 'I', id: 'RL' })),
    ask('IB', 'Bleeder current (through R2)', num('A', w.IB, { q: 'I', id: 'R2' })),
    ask('IT', 'Total current, I_T', num('A', w.IT, { q: 'IT', src: 'VS' })),
  ];
  const [vs, r1, r2, rl] = [fmt(s.VS, 'V'), fmt(R1, 'Ω'), fmt(R2, 'Ω'), fmt(RL, 'Ω')];
  return {
    topic: '6-3', seed, spec: s, title: 'Loaded voltage divider',
    task: 'Find the output voltage at A with no load and with the load connected, then the load current, the bleeder current and the total current.',
    hint: 'With no load it’s a plain divider. With the load connected, the load sits side by side with the bottom resistor, so combine those two first.',
    circuit, givens: [], asks,
    steps: [
      { title: 'Step 1 · No load', figure: { circuit: figure(circuit, { ghost: ['RL'] }) }, lines: [
        t('Take R_L away. R1 and R2 are a plain voltage divider.'),
        eq(`V_OUT(no load) = V_S × R_2 ÷ (R_1 + R_2) = ${vs} × ${r2} ÷ (${r1} + ${r2}) = ${fmt(w.Vnl, 'V')}`),
      ] },
      { title: 'Step 2 · With the load', lines: [
        t('R_L is connected from A to ground, the same two points as R2, so R2 and R_L are in parallel. That pair is in series with R1.'),
        eq(`R_2 ∥ R_L = (${r2} × ${rl}) ÷ (${r2} + ${rl}) = ${fmt(w.Rp, 'Ω')}`),
        eq(`R_T = R_1 + R_2 ∥ R_L = ${r1} + ${fmt(w.Rp, 'Ω')} = ${fmt(w.RT, 'Ω')}`),
        eq(`I_T = V_S ÷ R_T = ${vs} ÷ ${fmt(w.RT, 'Ω')} = ${fmt(w.IT, 'A')}`),
        eq(`V_OUT = I_T × (R_2 ∥ R_L) = ${fmt(w.IT, 'A')} × ${fmt(w.Rp, 'Ω')} = ${fmt(w.Vout, 'V')}`),
        eq(`I_L = V_OUT ÷ R_L = ${fmt(w.Vout, 'V')} ÷ ${rl} = ${fmt(w.IL, 'A')}`),
        eq(`I_BLEEDER = V_OUT ÷ R_2 = ${fmt(w.Vout, 'V')} ÷ ${r2} = ${fmt(w.IB, 'A')}`),
        note(`Check: I_L + I_BLEEDER = ${fmt(w.IL + w.IB, 'A')}, which is I_T. The load pulls the output down from ${fmt(w.Vnl, 'V')} to ${fmt(w.Vout, 'V')}.`),
      ] },
    ],
    laws: [s.VS - w.IT * R1 - w.Vout, w.IT - w.IL - w.IB],
  };
}

function twoTaps(seed, s) {
  const w = workTwo(s);
  const [R1, R2, R3] = s.chain, [RL1, RL2] = s.loads;
  const circuit = dividerCircuit(s);
  const asks = [
    ask('VA', 'Voltage at A (to ground)', num('V', w.VA, { q: 'Vnode', term: 'JA.j' })),
    ask('VB', 'Voltage at B (to ground)', num('V', w.VB, { q: 'Vnode', term: 'JB.j' })),
    ask('IL1', 'Load current through R_L1', num('A', w.IL1, { q: 'I', id: 'RL1' })),
    ask('IL2', 'Load current through R_L2', num('A', w.IL2, { q: 'I', id: 'RL2' })),
    ask('IB', 'Bleeder current (through R3)', num('A', w.IB, { q: 'I', id: 'R3' })),
    ask('IT', 'Total current, I_T', num('A', w.IT, { q: 'IT', src: 'VS' })),
  ];
  const [vs, r1, r2, r3, rl1, rl2] = [fmt(s.VS, 'V'), ...s.chain.map((x) => fmt(x, 'Ω')), ...s.loads.map((x) => fmt(x, 'Ω'))];
  return {
    topic: '6-3', seed, spec: s, title: 'Loaded voltage divider (two taps)',
    task: 'Find the voltage at each tap with both loads connected, the current through each load, the bleeder current and the total current.',
    hint: 'Start at the far end, away from the supply: the bleeder and the load beside it come first. Keep combining toward the supply, then work back out.',
    circuit, givens: [], asks,
    steps: [
      { title: 'Step 1 · Combine from the far end', lines: [
        t('R3 (the bleeder) and R_L2 both run from B to ground, so they are in parallel. That pair is in series with R2. R_L1 runs from A to ground, so it is in parallel with that whole path. All of it is in series with R1.'),
        eq(`R_a = R_3 ∥ R_L2 = (${r3} × ${rl2}) ÷ (${r3} + ${rl2}) = ${fmt(w.Ra, 'Ω')}`),
        eq(`R_b = R_2 + R_a = ${r2} + ${fmt(w.Ra, 'Ω')} = ${fmt(w.Rb, 'Ω')}`),
        eq(`R_c = R_L1 ∥ R_b = (${rl1} × ${fmt(w.Rb, 'Ω')}) ÷ (${rl1} + ${fmt(w.Rb, 'Ω')}) = ${fmt(w.Rc, 'Ω')}`),
        eq(`R_T = R_1 + R_c = ${r1} + ${fmt(w.Rc, 'Ω')} = ${fmt(w.RT, 'Ω')}`),
      ] },
      { title: 'Step 2 · I_T, then back out', lines: [
        eq(`I_T = V_S ÷ R_T = ${vs} ÷ ${fmt(w.RT, 'Ω')} = ${fmt(w.IT, 'A')}`),
        eq(`V_A = I_T × R_c = ${fmt(w.IT, 'A')} × ${fmt(w.Rc, 'Ω')} = ${fmt(w.VA, 'V')}`),
        eq(`I_L1 = V_A ÷ R_L1 = ${fmt(w.VA, 'V')} ÷ ${rl1} = ${fmt(w.IL1, 'A')}`),
        eq(`I_2 = V_A ÷ R_b = ${fmt(w.VA, 'V')} ÷ ${fmt(w.Rb, 'Ω')} = ${fmt(w.I2, 'A')} (through R2)`),
        eq(`V_B = I_2 × R_a = ${fmt(w.I2, 'A')} × ${fmt(w.Ra, 'Ω')} = ${fmt(w.VB, 'V')}`),
        eq(`I_L2 = V_B ÷ R_L2 = ${fmt(w.VB, 'V')} ÷ ${rl2} = ${fmt(w.IL2, 'A')}`),
        eq(`I_BLEEDER = V_B ÷ R_3 = ${fmt(w.VB, 'V')} ÷ ${r3} = ${fmt(w.IB, 'A')}`),
        note(`Check: I_L1 + I_2 = ${fmt(w.IL1 + w.I2, 'A')}, which is I_T, and I_L2 + I_BLEEDER = ${fmt(w.IL2 + w.IB, 'A')}, which is I_2.`),
      ] },
    ],
    laws: [s.VS - w.IT * R1 - w.VA, w.VA - w.I2 * R2 - w.VB, w.IT - w.IL1 - w.I2, w.I2 - w.IL2 - w.IB],
  };
}
