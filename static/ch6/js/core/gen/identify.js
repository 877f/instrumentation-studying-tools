/* 6-1 Identifying series-parallel relationships. A circuit, then statements to tick (every true one), then the
   total resistance. Statements are only ever ones with a clear answer by the textbook's rules: parallel means
   connected between the same two points; series means the same current flows through both. (Two resistors that
   carry the same current but sit on opposite sides of a parallel group are never asked about.)
   Every statement's truth is checked by the solver from the circuit's nodes and currents (verify.js). */

import { rng, pick, e12 } from '../num.js';
import { seriesParallelCircuit } from '../draw.js';
import { analyse } from './seriesparallel.js';
import { ask, num, t } from './common.js';

const P = (a, b) => ({ kind: 'parallel', a, b, text: `${a} and ${b} are in parallel` });
const S = (a, b) => ({ kind: 'series', a, b, text: `${a} and ${b} are in series` });
const PP = (a, path) => ({ kind: 'parallel-path', a, path, text: `${a} is in parallel with the ${path.join('–')} path` });
const SG = (a, b, text) => ({ kind: 'series-groups', a, b, text });

/** Per shape: [statement, true?, why]. */
export const STATEMENTS = {
  pair: [
    [P('R2', 'R3'), true, 'Both run from the junction after R1 straight down to the bottom rail: the same two points.'],
    [SG(['R1'], ['R2', 'R3'], 'R1 is in series with the R2–R3 pair'), true, 'All of R1’s current goes into the pair and nowhere else.'],
    [P('R1', 'R2'), false, 'R1 runs from the supply’s + to the junction; R2 runs from the junction to the bottom rail. Not the same two points.'],
    [S('R1', 'R2'), false, 'R1 carries the total current, but it splits at the junction, so R2 carries only part of it.'],
    [S('R2', 'R3'), false, 'Each takes its own share of the current from the junction; one doesn’t feed the other.'],
    [P('R1', 'R3'), false, 'R1 and R3 share only one point, the junction.'],
  ],
  sandwich: [
    [P('R2', 'R3'), true, 'Both run between the same two junctions.'],
    [SG(['R1'], ['R2', 'R3'], 'R1 is in series with the R2–R3 pair'), true, 'All of R1’s current goes into the pair.'],
    [SG(['R2', 'R3'], ['R4'], 'The R2–R3 pair is in series with R4'), true, 'All of the pair’s current comes back through R4.'],
    [S('R1', 'R2'), false, 'The current through R1 splits between R2 and R3.'],
    [P('R1', 'R4'), false, 'R1 is at the top of the circuit and R4 at the bottom; they don’t connect between the same two points.'],
    [S('R3', 'R4'), false, 'R4 carries the total current; R3 carries only its share.'],
    [P('R3', 'R4'), false, 'R3 and R4 share only one point.'],
  ],
  ladder: [
    [S('R3', 'R4'), true, 'They form one path with nothing branching off between them, so the same current flows through both.'],
    [PP('R2', ['R3', 'R4']), true, 'R2 and the R3–R4 path both run from the junction after R1 to the bottom rail.'],
    [P('R2', 'R3'), false, 'R3 on its own doesn’t reach the bottom rail; it’s the R3–R4 path that is in parallel with R2.'],
    [S('R1', 'R2'), false, 'R1’s current splits between R2 and the R3–R4 path.'],
    [P('R2', 'R4'), false, 'R4 on its own starts after R3, not at the junction.'],
    [S('R1', 'R3'), false, 'R3 carries only the share of R1’s current that takes the R3–R4 path.'],
    [P('R3', 'R4'), false, 'R3 and R4 share only the point between them.'],
  ],
  pairs: [
    [P('R1', 'R2'), true, 'Both run between the same two junctions.'],
    [P('R3', 'R4'), true, 'Both run from the middle junction to the bottom rail.'],
    [SG(['R1', 'R2'], ['R3', 'R4'], 'The R1–R2 pair is in series with the R3–R4 pair'), true, 'All the current through the first pair goes on through the second.'],
    [S('R1', 'R3'), false, 'R1 carries only part of the first pair’s current, and R3 only part of the second’s.'],
    [P('R2', 'R3'), false, 'R2 and R3 share only the middle junction.'],
    [S('R1', 'R2'), false, 'They sit side by side between the same two points, which makes them parallel, not series.'],
    [P('R1', 'R4'), false, 'R1 and R4 don’t connect between the same two points.'],
  ],
};
export const SHAPES = Object.keys(STATEMENTS);
const COUNT = 5;

export function randomSpec(rnd) {
  const shape = pick(rnd, SHAPES);
  const decades = pick(rnd, [[1e3], [1e3, 1e4], [100, 1e3]]);
  const all = STATEMENTS[shape].map((_, i) => i);
  const trues = all.filter((i) => STATEMENTS[shape][i][1]);
  const falses = all.filter((i) => !STATEMENTS[shape][i][1]);
  for (let i = falses.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [falses[i], falses[j]] = [falses[j], falses[i]]; }
  const chosen = [...trues, ...falses.slice(0, COUNT - trues.length)];
  for (let i = chosen.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [chosen[i], chosen[j]] = [chosen[j], chosen[i]]; }
  return { shape, VS: pick(rnd, [6, 9, 12, 15, 24]), R: [0, 0, 0, 0].map(() => e12(rnd, decades)), chosen };
}

export function make(seed, given) {
  const rnd = rng(seed);
  const s = given || randomSpec(rnd);
  const rows = s.chosen.map((i, k) => ({ id: `s${k + 1}`, st: STATEMENTS[s.shape][i][0], truth: STATEMENTS[s.shape][i][1], why: STATEMENTS[s.shape][i][2] }));
  const a = analyse({ shape: s.shape, VS: s.VS, R: s.R });
  const circuit = seriesParallelCircuit({ shape: s.shape, VS: s.VS, R: s.R });
  const statements = rows.map((r) => ({ id: r.id, ...r.st }));
  const rtLines = [];
  for (const l of a.lines) { if (l.eq && l.eq.startsWith('I_T')) break; rtLines.push(l); }
  return {
    topic: '6-1', seed, spec: s, title: 'Identifying series-parallel relationships',
    task: 'Tick every statement that is true for this circuit. Then find the total resistance the supply sees.',
    hint: 'Parallel parts connect between the same two points. Series parts carry the same current, one after the other, with nothing branching off between them.',
    circuit, givens: [],
    asks: [
      ask('REL', 'Which statements are true?', { kind: 'ticks', options: rows.map((r) => ({ id: r.id, text: r.st.text })),
        key: rows.filter((r) => r.truth).map((r) => r.id), probe: { q: 'ticks', statements } }),
      ask('RT', 'Total resistance, R_T', num('Ω', a.RT, { q: 'RT', src: 'VS' })),
    ],
    steps: [
      { title: 'Step 1 · Each statement', lines: rows.map((r) => t(`${r.truth ? '✓ True' : '✗ False'}: ${r.st.text}. ${r.why}`)) },
      { title: 'Step 2 · Total resistance', lines: rtLines },
    ],
    laws: [s.VS / a.RT - a.IT],
  };
}
