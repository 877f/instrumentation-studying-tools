/* Shared pieces for the generators: answer boxes and solution lines. Pure; no DOM.

   A problem is { topic, seed, title, task, circuit, givens, asks, steps, hint, checks?, laws? }:
   - task and hint are words only (no formulas on a question screen).
   - asks: [{ id, label, parts: [{ kind: 'num', unit, key, probe } | { kind: 'choice', options, key, probe }
     | { kind: 'ticks', options: [{ id, text }], key: [ids], probe }] }]. Keys are full precision.
   - steps: [{ title, figure?, lines: [{ t } | { eq } | { note } | { keep }] }]: the worked solution, shown only after Check.
   - laws: residuals of KCL / KVL from the step-by-step values (each should be ~0), for the tests. */

import { fmt, fmtFull } from '../num.js';

export const num = (unit, key, probe) => ({ kind: 'num', unit, key, probe });
export const choice = (options, key, probe) => ({ kind: 'choice', options, key, probe });
export const ask = (id, label, ...parts) => ({ id, label, parts });

export const t = (text) => ({ t: text });
export const eq = (text) => ({ eq: text });
export const note = (text) => ({ note: text });
/** A value the solution says to keep at full precision. */
export const keep = (text) => ({ keep: text });

export { fmt, fmtFull };
/** Bracket a value for a formula line: (4.70 kΩ + 10.0 kΩ). */
export const sum = (...vals) => vals.join(' + ');
