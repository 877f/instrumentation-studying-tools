/* 6-5 Wheatstone bridge. Half the time balanced: one arm is unknown and the student finds the value that balances
   it. Otherwise unbalanced: the voltage at A and at B, then the output's size and which point is higher. */

import { rng, pick, chance, e12 } from '../num.js';
import { bridgeCircuit, comp } from '../draw.js';
import { ask, num, choice, t, eq, keep, fmt, fmtFull } from './common.js';
import { bridgeFair, HIGHER } from './thevenin.js';

const SOURCES = [5, 10, 12, 15, 20, 24];

export function randomSpec(rnd) {
  const V = pick(rnd, SOURCES);
  if (chance(rnd, 0.5)) {
    let s;
    do s = { kind: 'balanced', V, arms: [0, 0, 0, 0].map(() => e12(rnd, [1e3, 1e3, 1e4])), unknown: pick(rnd, ['R1', 'R2', 'R3', 'R4']) };
    while (!(balancing(s.arms, s.unknown) >= 100 && balancing(s.arms, s.unknown) <= 1e6));     // a value a real bridge would use
    return s;
  }
  let arms;
  do arms = [0, 0, 0, 0].map(() => e12(rnd, [1e3])); while (!bridgeFair(V, arms));
  return { kind: 'unbalanced', V, arms };
}

/** The arm that balances the bridge (R1 ÷ R2 = R3 ÷ R4), from the other three. */
export function balancing(arms, unknown) {
  const [R1, R2, R3, R4] = arms;
  return { R1: (R2 * R3) / R4, R2: (R1 * R4) / R3, R3: (R1 * R4) / R2, R4: (R2 * R3) / R1 }[unknown];
}
const FORMULA = {
  R1: ['R_1 = R_2 × R_3 ÷ R_4', [2, 3, 4]], R2: ['R_2 = R_1 × R_4 ÷ R_3', [1, 4, 3]],
  R3: ['R_3 = R_1 × R_4 ÷ R_2', [1, 4, 2]], R4: ['R_4 = R_2 × R_3 ÷ R_1', [2, 3, 1]],
};

export function make(seed, given) {
  const rnd = rng(seed);
  const s = given || randomSpec(rnd);
  return s.kind === 'balanced' ? balanced(seed, s) : unbalanced(seed, s);
}

function balanced(seed, s) {
  const key = balancing(s.arms, s.unknown);
  const arms = [...s.arms];
  arms[Number(s.unknown.slice(1)) - 1] = key;
  const circuit = bridgeCircuit({ V: s.V, arms });
  comp(circuit, s.unknown).unknown = true;
  const [f, [a, b, c]] = FORMULA[s.unknown];
  const r = (k) => fmt(arms[k - 1], 'Ω');
  return {
    topic: '6-5', seed, spec: s, title: 'Wheatstone bridge (balanced)',
    task: `The bridge is balanced: the output between A and B is zero. Find ${s.unknown}.`,
    hint: 'Balanced means A and B sit at the same voltage, so the two sides divide the supply in the same ratio.',
    circuit, givens: [], checks: [{ label: 'balanced', value: true, probe: { q: 'balanced', a: 'JA.j', b: 'JB.j' } }],
    asks: [ask(s.unknown, `Resistance of ${s.unknown}`, num('Ω', key, { q: 'param', id: s.unknown, key: 'R' }))],
    steps: [{ title: 'Balance', lines: [
      t('Balanced means V_A = V_B. Each side is a divider across the same supply, so the ratios match: R_1 ÷ R_2 = R_3 ÷ R_4. The supply voltage doesn’t matter.'),
      eq(`${f} = ${r(a)} × ${r(b)} ÷ ${r(c)} = ${fmt(key, 'Ω')}`),
      t(`Check: R_1 ÷ R_2 = ${(arms[0] / arms[1]).toPrecision(4)} and R_3 ÷ R_4 = ${(arms[2] / arms[3]).toPrecision(4)}.`),
    ] }],
    laws: [arms[0] * arms[3] - arms[1] * arms[2]].map((x) => x / (arms[0] * arms[3])),
  };
}

function unbalanced(seed, s) {
  const [R1, R2, R3, R4] = s.arms;
  const VA = (s.V * R2) / (R1 + R2), VB = (s.V * R4) / (R3 + R4), Vout = VA - VB;
  const higher = Vout > 0 ? HIGHER[0] : HIGHER[1];
  const circuit = bridgeCircuit({ V: s.V, arms: s.arms });
  const r = (k) => fmt(s.arms[k - 1], 'Ω');
  const vs = fmt(s.V, 'V');
  return {
    topic: '6-5', seed, spec: s, title: 'Wheatstone bridge (unbalanced)',
    task: 'The bridge is not balanced. Find the voltage at A and at B (each to ground), then the output voltage between A and B: its size, and which point is higher.',
    hint: 'Each side of the bridge is its own voltage divider across the supply.',
    circuit, givens: [],
    asks: [
      ask('VA', 'Voltage at A (to ground)', num('V', VA, { q: 'Vnode', term: 'JA.j' })),
      ask('VB', 'Voltage at B (to ground)', num('V', VB, { q: 'Vnode', term: 'JB.j' })),
      ask('VOUT', 'Output voltage between A and B',
        num('V', Math.abs(Vout), { q: 'Vab', a: 'JA.j', b: 'JB.j' }),
        choice(HIGHER, higher, { q: 'higher', a: 'JA.j', b: 'JB.j', names: HIGHER })),
    ],
    steps: [{ title: 'Each side is a divider', lines: [
      eq(`V_A = V_S × R_2 ÷ (R_1 + R_2) = ${vs} × ${r(2)} ÷ (${r(1)} + ${r(2)}) = ${fmtFull(VA, 'V')}`),
      eq(`V_B = V_S × R_4 ÷ (R_3 + R_4) = ${vs} × ${r(4)} ÷ (${r(3)} + ${r(4)}) = ${fmtFull(VB, 'V')}`),
      keep('Keep full precision on V_A and V_B before subtracting. Rounded, they are 3-figure answers on their own, but subtracting two rounded values can change the output’s last figure.'),
      eq(`V_OUT = V_A − V_B = ${fmtFull(VA, 'V')} − ${fmtFull(VB, 'V')} = ${fmt(Vout, 'V')}, so V_OUT = ${fmt(Math.abs(Vout), 'V')}: ${higher}.`),
    ] }],
    laws: [Vout - (VA - VB), s.V - VA - (s.V * R1) / (R1 + R2), s.V - VB - (s.V * R3) / (R3 + R4)],
  };
}
