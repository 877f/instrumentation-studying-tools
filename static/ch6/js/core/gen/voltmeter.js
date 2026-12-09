/* 6-4 Voltmeter loading (off by default: the user expects it isn't on the test). A divider, and a voltmeter
   across one resistor, drawn as its internal resistance R_M. Half the time a digital multimeter (10 MΩ on every
   range), otherwise an analog meter rated in Ω/V on a given range (R_M = sensitivity × range, which the student
   finds first). Find the true voltage (no meter), then what the meter reads. The meter always pulls the reading
   down by at least 1 %, so the effect is there to see. */

import { rng, pick, chance, e12, par } from '../num.js';
import { meterDividerCircuit, figure } from '../draw.js';
import { ask, num, t, eq, note, fmt } from './common.js';

export const DMM_R = 10e6;
const RANGES = [1, 2.5, 10, 50, 250];
const SENSITIVITY = [1000, 5000, 20000];       // Ω/V

export function randomSpec(rnd) {
  for (;;) {
    const dmm = chance(rnd, 0.5);
    const VS = pick(rnd, [10, 12, 15, 20, 24]);
    const R1 = e12(rnd, dmm ? [1e5, 1e6] : [1e4, 1e5]), R2 = e12(rnd, dmm ? [1e5, 1e6] : [1e4, 1e5]);
    const across = chance(rnd, 2 / 3) ? 'R2' : 'R1';
    const s = { meter: dmm ? 'dmm' : 'analog', VS, R1, R2, across };
    const Vtrue = (VS * (across === 'R2' ? R2 : R1)) / (R1 + R2);
    if (!dmm) { s.S = pick(rnd, SENSITIVITY); s.range = RANGES.find((r) => r >= Vtrue * 1.05) || 250; }
    const w = work(s);
    if (w.Vread < w.Vtrue * 0.99 && w.Vread > w.Vtrue * 0.2) return s;
  }
}

export function work(s) {
  const RM = s.meter === 'dmm' ? DMM_R : s.S * s.range;
  const [Rm, Ro] = s.across === 'R2' ? [s.R2, s.R1] : [s.R1, s.R2];      // the measured resistor, the other one
  const Vtrue = (s.VS * Rm) / (s.R1 + s.R2);
  const Rp = par(Rm, RM);
  const Vread = (s.VS * Rp) / (Rp + Ro);
  return { RM, Rm, Ro, Vtrue, Rp, Vread, error: (100 * (Vtrue - Vread)) / Vtrue };
}

export function make(seed, given) {
  const rnd = rng(seed);
  const s = given || randomSpec(rnd);
  const w = work(s);
  const circuit = meterDividerCircuit({ VS: s.VS, R1: s.R1, R2: s.R2, across: s.across, RM: w.RM });
  if (s.meter === 'analog') circuit.components.find((c) => c.id === 'RM').unknown = true;
  const m = s.across;
  const [a, b] = m === 'R2' ? ['JA.j', 'JC.j'] : ['JT.j', 'JA.j'];
  const asks = [
    ...(s.meter === 'analog' ? [ask('RM', 'Meter’s internal resistance on this range, R_M', num('Ω', w.RM, { q: 'param', id: 'RM', key: 'R' }))] : []),
    ask('VTRUE', `True voltage across ${m} (no meter connected)`, num('V', w.Vtrue, { q: 'Vab', a, b, remove: ['RM'] })),
    ask('VREAD', 'What the meter reads', num('V', w.Vread, { q: 'Vab', a, b })),
  ];
  const sText = `${s.S / 1000} kΩ/V`;
  const givens = s.meter === 'dmm'
    ? [{ label: 'Meter', text: 'digital multimeter, 10 MΩ input resistance' }]
    : [{ label: 'Meter', text: `analog, ${sText}` }, { label: 'Range in use', text: `${s.range} V` }];
  const [vs, rm, ro] = [fmt(s.VS, 'V'), fmt(w.Rm, 'Ω'), fmt(w.Ro, 'Ω')];
  const n = m.slice(1), o = m === 'R2' ? '1' : '2';
  return {
    topic: '6-4', seed, spec: s, title: 'Voltmeter loading',
    task: `A voltmeter is connected across ${m}. It’s drawn as its internal resistance, R_M. Find ${s.meter === 'analog' ? 'R_M on this range, ' : ''}the true voltage across ${m} with no meter connected, then what the meter reads.`,
    hint: 'The meter’s resistance ends up side by side with the resistor it measures. Work the divider once without it and once with it.',
    circuit, givens, asks,
    steps: [
      { title: 'Step 1 · The true voltage', figure: { circuit: figure(circuit, { ghost: ['RM'] }) }, lines: [
        t('Without the meter, R1 and R2 are a plain voltage divider.'),
        eq(`V_${n} = V_S × R_${n} ÷ (R_1 + R_2) = ${vs} × ${rm} ÷ (${fmt(s.R1, 'Ω')} + ${fmt(s.R2, 'Ω')}) = ${fmt(w.Vtrue, 'V')}`),
      ] },
      { title: 'Step 2 · The meter’s resistance', lines: s.meter === 'dmm'
        ? [t('A digital multimeter’s input resistance is 10 MΩ on every voltage range.'), eq(`R_M = ${fmt(w.RM, 'Ω')}`)]
        : [t('An analog meter’s resistance is its sensitivity times the full-scale range in use.'), eq(`R_M = sensitivity × range = ${sText} × ${s.range} V = ${fmt(w.RM, 'Ω')}`)] },
      { title: 'Step 3 · What the meter reads', lines: [
        t(`The meter connects across ${m}, the same two points, so ${m} and R_M are in parallel. That pair is in series with R${o}.`),
        eq(`R_${n} ∥ R_M = (${rm} × ${fmt(w.RM, 'Ω')}) ÷ (${rm} + ${fmt(w.RM, 'Ω')}) = ${fmt(w.Rp, 'Ω')}`),
        eq(`V_reading = V_S × (R_${n} ∥ R_M) ÷ (R_${n} ∥ R_M + R_${o}) = ${vs} × ${fmt(w.Rp, 'Ω')} ÷ (${fmt(w.Rp, 'Ω')} + ${ro}) = ${fmt(w.Vread, 'V')}`),
        note(`The meter reads ${fmt(w.Vtrue - w.Vread, 'V')} low, ${w.error.toFixed(1)} % below the true value. That’s voltmeter loading: the higher the circuit’s resistance compared with R_M, the bigger the error.`),
      ] },
    ],
    laws: [w.Vread / w.Rp - (s.VS - w.Vread) / w.Ro],
  };
}
