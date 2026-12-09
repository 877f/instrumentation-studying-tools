/* 6-2 Series-parallel analysis. Most of the time: find R_T, I_T, one resistor's voltage drop and one branch
   current, on one of four shapes. Otherwise one resistor is unknown and the student finds it from what's given:
   - series unknown from V_S and I_T;  - parallel unknown from V_S and I_T;
   - parallel unknown from a branch current;  - series unknown from the parallel pair's voltage.
   Given values are shown to 3 figures, and the key is worked from exactly what's shown. */

import { rng, pick, e12, par, round3 } from '../num.js';
import { seriesParallelCircuit } from '../draw.js';
import { ask, num, t, eq, note, fmt } from './common.js';

const SOURCES = [6, 9, 10, 12, 15, 18, 20, 24, 30];
export const SHAPES = ['pair', 'sandwich', 'ladder', 'pairs'];
const SHAPE_WORDS = {
  pair: 'R2 and R3 are in parallel (both run between the same two points), and that pair is in series with R1.',
  sandwich: 'R2 and R3 are in parallel, and that pair is in series with R1 and R4 (all of the current goes through R1 and R4).',
  ladder: 'R3 and R4 are in series (one path, the same current). That path is in parallel with R2, and the whole group is in series with R1.',
  pairs: 'R1 and R2 are in parallel, R3 and R4 are in parallel, and the two pairs are in series.',
};
/** Resistors that sit in a parallel branch (their current is a branch current, not I_T). */
const BRANCH = { pair: ['R2', 'R3'], sandwich: ['R2', 'R3'], ladder: ['R2', 'R3', 'R4'], pairs: ['R1', 'R2', 'R3', 'R4'] };

/** Every resistor's current and voltage, plus the step lines that find them (the book's way: combine, I_T, back out). */
export function analyse({ shape, VS, R }) {
  const [R1, R2, R3, R4] = R;
  const r = (k) => fmt(R[k - 1], 'Ω');
  const I = {}, V = {}, lines = [];
  let RT;
  if (shape === 'pair' || shape === 'sandwich') {
    const Rp = par(R2, R3);
    RT = R1 + Rp + (shape === 'sandwich' ? R4 : 0);
    const IT = VS / RT, Vp = IT * Rp;
    I.R1 = IT; V.R1 = IT * R1; I.R2 = Vp / R2; V.R2 = Vp; I.R3 = Vp / R3; V.R3 = Vp;
    if (shape === 'sandwich') { I.R4 = IT; V.R4 = IT * R4; }
    lines.push(
      eq(`R_2 ∥ R_3 = (R_2 × R_3) ÷ (R_2 + R_3) = (${r(2)} × ${r(3)}) ÷ (${r(2)} + ${r(3)}) = ${fmt(Rp, 'Ω')}`),
      eq(shape === 'sandwich' ? `R_T = R_1 + R_2 ∥ R_3 + R_4 = ${r(1)} + ${fmt(Rp, 'Ω')} + ${r(4)} = ${fmt(RT, 'Ω')}`
        : `R_T = R_1 + R_2 ∥ R_3 = ${r(1)} + ${fmt(Rp, 'Ω')} = ${fmt(RT, 'Ω')}`),
      eq(`I_T = V_S ÷ R_T = ${fmt(VS, 'V')} ÷ ${fmt(RT, 'Ω')} = ${fmt(IT, 'A')}`),
      t(`All of I_T flows through R1${shape === 'sandwich' ? ' and R4' : ''}.`),
      eq(`V_1 = I_T × R_1 = ${fmt(IT, 'A')} × ${r(1)} = ${fmt(V.R1, 'V')}`),
      ...(shape === 'sandwich' ? [eq(`V_4 = I_T × R_4 = ${fmt(IT, 'A')} × ${r(4)} = ${fmt(V.R4, 'V')}`)] : []),
      t('R2 and R3 share one voltage, the voltage across the parallel pair.'),
      eq(`V_2 = V_3 = I_T × (R_2 ∥ R_3) = ${fmt(IT, 'A')} × ${fmt(Rp, 'Ω')} = ${fmt(Vp, 'V')}`),
      eq(`I_2 = V_2 ÷ R_2 = ${fmt(Vp, 'V')} ÷ ${r(2)} = ${fmt(I.R2, 'A')}`),
      eq(`I_3 = V_3 ÷ R_3 = ${fmt(Vp, 'V')} ÷ ${r(3)} = ${fmt(I.R3, 'A')}`),
      note(`Check: I_2 + I_3 = ${fmt(I.R2 + I.R3, 'A')}, which is I_T.`),
    );
  } else if (shape === 'ladder') {
    const Rs = R3 + R4, Rp = par(R2, Rs);
    RT = R1 + Rp;
    const IT = VS / RT, Vp = IT * Rp, I34 = Vp / Rs;
    I.R1 = IT; V.R1 = IT * R1; I.R2 = Vp / R2; V.R2 = Vp; I.R3 = I34; V.R3 = I34 * R3; I.R4 = I34; V.R4 = I34 * R4;
    lines.push(
      eq(`R_3 + R_4 = ${r(3)} + ${r(4)} = ${fmt(Rs, 'Ω')}`),
      eq(`R_2 ∥ (R_3 + R_4) = (${r(2)} × ${fmt(Rs, 'Ω')}) ÷ (${r(2)} + ${fmt(Rs, 'Ω')}) = ${fmt(Rp, 'Ω')}`),
      eq(`R_T = R_1 + R_2 ∥ (R_3 + R_4) = ${r(1)} + ${fmt(Rp, 'Ω')} = ${fmt(RT, 'Ω')}`),
      eq(`I_T = V_S ÷ R_T = ${fmt(VS, 'V')} ÷ ${fmt(RT, 'Ω')} = ${fmt(IT, 'A')}`),
      eq(`V_1 = I_T × R_1 = ${fmt(IT, 'A')} × ${r(1)} = ${fmt(V.R1, 'V')}`),
      eq(`V_2 = I_T × (R_2 ∥ (R_3 + R_4)) = ${fmt(IT, 'A')} × ${fmt(Rp, 'Ω')} = ${fmt(Vp, 'V')}`),
      eq(`I_2 = V_2 ÷ R_2 = ${fmt(Vp, 'V')} ÷ ${r(2)} = ${fmt(I.R2, 'A')}`),
      t('The R3 and R4 path has the same voltage as R2 across it, and one current through both.'),
      eq(`I_3 = I_4 = V_2 ÷ (R_3 + R_4) = ${fmt(Vp, 'V')} ÷ ${fmt(Rs, 'Ω')} = ${fmt(I34, 'A')}`),
      eq(`V_3 = I_3 × R_3 = ${fmt(I34, 'A')} × ${r(3)} = ${fmt(V.R3, 'V')}`),
      eq(`V_4 = I_4 × R_4 = ${fmt(I34, 'A')} × ${r(4)} = ${fmt(V.R4, 'V')}`),
      note(`Check: I_2 + I_3 = ${fmt(I.R2 + I34, 'A')}, which is I_T, and V_3 + V_4 = ${fmt(V.R3 + V.R4, 'V')}, which is V_2.`),
    );
  } else {
    const Ra = par(R1, R2), Rb = par(R3, R4);
    RT = Ra + Rb;
    const IT = VS / RT, Va = IT * Ra, Vb = IT * Rb;
    I.R1 = Va / R1; I.R2 = Va / R2; I.R3 = Vb / R3; I.R4 = Vb / R4; V.R1 = V.R2 = Va; V.R3 = V.R4 = Vb;
    lines.push(
      eq(`R_1 ∥ R_2 = (${r(1)} × ${r(2)}) ÷ (${r(1)} + ${r(2)}) = ${fmt(Ra, 'Ω')}`),
      eq(`R_3 ∥ R_4 = (${r(3)} × ${r(4)}) ÷ (${r(3)} + ${r(4)}) = ${fmt(Rb, 'Ω')}`),
      eq(`R_T = R_1 ∥ R_2 + R_3 ∥ R_4 = ${fmt(Ra, 'Ω')} + ${fmt(Rb, 'Ω')} = ${fmt(RT, 'Ω')}`),
      eq(`I_T = V_S ÷ R_T = ${fmt(VS, 'V')} ÷ ${fmt(RT, 'Ω')} = ${fmt(IT, 'A')}`),
      eq(`V_1 = V_2 = I_T × (R_1 ∥ R_2) = ${fmt(IT, 'A')} × ${fmt(Ra, 'Ω')} = ${fmt(Va, 'V')}`),
      eq(`V_3 = V_4 = I_T × (R_3 ∥ R_4) = ${fmt(IT, 'A')} × ${fmt(Rb, 'Ω')} = ${fmt(Vb, 'V')}`),
      eq(`I_1 = ${fmt(Va, 'V')} ÷ ${r(1)} = ${fmt(I.R1, 'A')},  I_2 = ${fmt(Va, 'V')} ÷ ${r(2)} = ${fmt(I.R2, 'A')}`),
      eq(`I_3 = ${fmt(Vb, 'V')} ÷ ${r(3)} = ${fmt(I.R3, 'A')},  I_4 = ${fmt(Vb, 'V')} ÷ ${r(4)} = ${fmt(I.R4, 'A')}`),
      note(`Check: V_1 + V_3 = ${fmt(Va + Vb, 'V')}, which is V_S, and I_1 + I_2 = I_3 + I_4 = I_T.`),
    );
  }
  return { RT, IT: VS / RT, I, V, lines };
}

// half analysis, half missing-resistor (one of each kind)
const VARIANTS = ['analysis', 'analysis', 'analysis', 'analysis', 'series-IT', 'parallel-IT', 'parallel-branchI', 'series-branchV'];

export function randomSpec(rnd) {
  const variant = pick(rnd, VARIANTS);
  const shape = variant === 'analysis' ? pick(rnd, SHAPES) : variant === 'series-IT' ? pick(rnd, ['pair', 'sandwich']) : 'pair';
  const decades = pick(rnd, [[1e3], [1e3], [1e3, 1e4], [100, 1e3]]);
  const R = [0, 0, 0, 0].map(() => e12(rnd, decades));
  return { variant, shape, VS: pick(rnd, SOURCES), R, drop: pick(rnd, ['R1', 'R2', 'R3', 'R4']), branch: pick(rnd, BRANCH[shape]) };
}

export function make(seed, given) {
  const rnd = rng(seed);
  for (;;) {
    const s = given || randomSpec(rnd);
    const p = s.variant === 'analysis' ? analysisProblem(seed, s) : missingProblem(seed, s);
    if (p) return p;
    if (given) throw new Error('That missing-resistor problem is ill-conditioned.');
  }
}

function analysisProblem(seed, s) {
  const a = analyse(s);
  const used = s.shape === 'pair' ? ['R1', 'R2', 'R3'] : ['R1', 'R2', 'R3', 'R4'];
  const drop = used.includes(s.drop) ? s.drop : 'R1';
  let branch = s.branch;
  if (branch === drop) branch = BRANCH[s.shape].find((x) => x !== drop) || branch;
  const circuit = seriesParallelCircuit({ shape: s.shape, VS: s.VS, R: s.R });
  const asks = [
    ask('RT', 'Total resistance, R_T', num('Ω', a.RT, { q: 'RT', src: 'VS' })),
    ask('IT', 'Total current, I_T', num('A', a.IT, { q: 'IT', src: 'VS' })),
    ask(`V${drop.slice(1)}`, `Voltage across ${drop}`, num('V', a.V[drop], { q: 'V', id: drop })),
    ask(`I${branch.slice(1)}`, `Current through ${branch}`, num('A', a.I[branch], { q: 'I', id: branch })),
  ];
  return {
    topic: '6-2', seed, spec: { ...s, drop, branch }, title: 'Series-parallel analysis',
    task: `Find the total resistance, the total current, the voltage across ${drop} and the current through ${branch}.`,
    hint: 'First decide which resistors are in parallel and which are in series. Combine from the part furthest from the source, find the total current, then work back out.',
    circuit, givens: [], asks,
    steps: [{ title: 'Step 1 · Spot the relationships', lines: [t(SHAPE_WORDS[s.shape])] },
      { title: 'Step 2 · Combine, find I_T, then work back out', lines: a.lines }],
    laws: lawsFor(s, a),
  };
}

/** KCL and KVL on the step values: every path from + to − adds up to V_S, and branch currents add up. */
function lawsFor(s, a) {
  const { I, V } = a, IT = a.IT;
  if (s.shape === 'pair') return [s.VS - V.R1 - V.R2, IT - I.R2 - I.R3, V.R2 - V.R3];
  if (s.shape === 'sandwich') return [s.VS - V.R1 - V.R2 - V.R4, IT - I.R2 - I.R3, V.R2 - V.R3];
  if (s.shape === 'ladder') return [s.VS - V.R1 - V.R2, s.VS - V.R1 - V.R3 - V.R4, IT - I.R2 - I.R3, I.R3 - I.R4];
  return [s.VS - V.R1 - V.R3, IT - I.R1 - I.R2, IT - I.R3 - I.R4];
}

/** A missing-resistor problem, or null when it's ill-conditioned (the shown 3-figure givens would move the
    answer more than 2 % from the resistor that was drawn, or make it negative). */
function missingProblem(seed, s) {
  const [R1, R2, R3, R4] = s.R;
  const truth = analyse(s);
  const r = (k) => fmt(s.R[k - 1], 'Ω');
  const vs = fmt(s.VS, 'V');
  let unknown, key, given, lines, checks, laws;
  if (s.variant === 'series-IT' || s.variant === 'parallel-IT') {
    const IT = round3(truth.IT);
    const RT = s.VS / IT;
    const Rp = par(R2, R3);
    given = { label: 'Total current', text: fmt(IT, 'A') };
    checks = [{ label: 'total current', value: IT, probe: { q: 'IT', src: 'VS' } }];
    if (s.variant === 'series-IT') {
      unknown = 'R1';
      key = RT - Rp - (s.shape === 'sandwich' ? R4 : 0);
      lines = [
        eq(`R_T = V_S ÷ I_T = ${vs} ÷ ${fmt(IT, 'A')} = ${fmt(RT, 'Ω')}`),
        eq(`R_2 ∥ R_3 = (${r(2)} × ${r(3)}) ÷ (${r(2)} + ${r(3)}) = ${fmt(Rp, 'Ω')}`),
        t(`R1 is in series with the rest, so it's whatever is left of R_T.`),
        eq(s.shape === 'sandwich' ? `R_1 = R_T − R_2 ∥ R_3 − R_4 = ${fmt(RT, 'Ω')} − ${fmt(Rp, 'Ω')} − ${r(4)} = ${fmt(key, 'Ω')}`
          : `R_1 = R_T − R_2 ∥ R_3 = ${fmt(RT, 'Ω')} − ${fmt(Rp, 'Ω')} = ${fmt(key, 'Ω')}`),
      ];
      laws = [s.VS - IT * (key + Rp + (s.shape === 'sandwich' ? R4 : 0))];
    } else {
      unknown = 'R3';
      const Rq = RT - R1;
      key = (Rq * R2) / (R2 - Rq);
      lines = [
        eq(`R_T = V_S ÷ I_T = ${vs} ÷ ${fmt(IT, 'A')} = ${fmt(RT, 'Ω')}`),
        t('R_T is R1 plus the parallel pair, so take R1 away to get the pair. Call the pair R_p.'),
        eq(`R_p = R_2 ∥ R_3 = R_T − R_1 = ${fmt(RT, 'Ω')} − ${r(1)} = ${fmt(Rq, 'Ω')}`),
        t('Now undo the parallel combination: 1 ÷ R_3 = 1 ÷ R_p − 1 ÷ R_2, which comes to:'),
        eq(`R_3 = (R_p × R_2) ÷ (R_2 − R_p) = (${fmt(Rq, 'Ω')} × ${r(2)}) ÷ (${r(2)} − ${fmt(Rq, 'Ω')}) = ${fmt(key, 'Ω')}`),
      ];
      laws = [s.VS - IT * (R1 + par(R2, key))];
    }
  } else if (s.variant === 'parallel-branchI') {
    unknown = 'R3';
    const I2 = round3(truth.I.R2);
    const Vp = I2 * R2, V1 = s.VS - Vp, IT = V1 / R1, I3 = IT - I2;
    key = Vp / I3;
    given = { label: 'Current through R2', text: fmt(I2, 'A') };
    checks = [{ label: 'current through R2', value: I2, probe: { q: 'I', id: 'R2' } }];
    lines = [
      t('R2 and R3 are in parallel, so they have the same voltage across them. R2’s current and resistance give that voltage.'),
      eq(`V_2 = I_2 × R_2 = ${fmt(I2, 'A')} × ${r(2)} = ${fmt(Vp, 'V')}`),
      eq(`V_1 = V_S − V_2 = ${vs} − ${fmt(Vp, 'V')} = ${fmt(V1, 'V')}`),
      eq(`I_T = V_1 ÷ R_1 = ${fmt(V1, 'V')} ÷ ${r(1)} = ${fmt(IT, 'A')}`),
      eq(`I_3 = I_T − I_2 = ${fmt(IT, 'A')} − ${fmt(I2, 'A')} = ${fmt(I3, 'A')}`),
      eq(`R_3 = V_3 ÷ I_3 = ${fmt(Vp, 'V')} ÷ ${fmt(I3, 'A')} = ${fmt(key, 'Ω')}`),
    ];
    laws = [IT - I2 - Vp / key, s.VS - IT * R1 - Vp];
  } else {
    unknown = 'R1';
    const Vp = round3(truth.V.R2);
    const Rp = par(R2, R3), IT = Vp / Rp, V1 = s.VS - Vp;
    key = V1 / IT;
    given = { label: 'Voltage across R2 (and R3)', text: fmt(Vp, 'V') };
    checks = [{ label: 'voltage across R2', value: Vp, probe: { q: 'V', id: 'R2' } }];
    lines = [
      eq(`R_2 ∥ R_3 = (${r(2)} × ${r(3)}) ÷ (${r(2)} + ${r(3)}) = ${fmt(Rp, 'Ω')}`),
      t('The parallel pair’s voltage and resistance give the total current, which all flows through R1.'),
      eq(`I_T = V_2 ÷ (R_2 ∥ R_3) = ${fmt(Vp, 'V')} ÷ ${fmt(Rp, 'Ω')} = ${fmt(IT, 'A')}`),
      eq(`V_1 = V_S − V_2 = ${vs} − ${fmt(Vp, 'V')} = ${fmt(V1, 'V')}`),
      eq(`R_1 = V_1 ÷ I_T = ${fmt(V1, 'V')} ÷ ${fmt(IT, 'A')} = ${fmt(key, 'Ω')}`),
    ];
    laws = [s.VS - IT * key - Vp];
  }
  const truthR = s.R[Number(unknown.slice(1)) - 1];
  if (!(key > 0) || Math.abs(key / truthR - 1) > 0.02) return null;
  const R = [...s.R];
  R[Number(unknown.slice(1)) - 1] = key;
  const circuit = seriesParallelCircuit({ shape: s.shape, VS: s.VS, R, unknown });
  return {
    topic: '6-2', seed, spec: s, title: 'Series-parallel: the missing resistor',
    task: `${unknown} is unknown. Use the value given under the circuit to find ${unknown}.`,
    hint: s.variant === 'parallel-branchI' ? 'Resistors in parallel share one voltage. Find it from the resistor you know everything about, then use the voltages and currents around the circuit.'
      : s.variant === 'series-branchV' ? 'The parallel pair’s voltage and its combined resistance tell you the current that flows through the series resistor.'
        : 'The supply and the total current give the total resistance. Then take away what you know.',
    circuit, givens: [given], checks,
    asks: [ask(unknown, `Resistance of ${unknown}`, num('Ω', key, { q: 'param', id: unknown, key: 'R' }))],
    steps: [{ title: 'Step 1 · Spot the relationships', lines: [t(SHAPE_WORDS[s.shape])] },
      { title: `Step 2 · Work back to ${unknown}`, lines: [...lines, note('The given value is already rounded to 3 figures, so the answer is worked from it exactly as shown.')] }],
    laws,
  };
}
