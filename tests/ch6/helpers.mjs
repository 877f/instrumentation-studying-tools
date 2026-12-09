import assert from 'node:assert/strict';
import { verify } from '../../static/ch6/js/core/verify.js';
import { round3 } from '../../static/ch6/js/core/num.js';
import { gradeAsk, answerText } from '../../static/ch6/js/core/grade.js';

export const RUNS = 500;

/** Every ask in a problem: the solver agrees with the key, the KCL / KVL residuals are ~0, typing the shown
    answer (and the right choices) grades as right, and the question screen has no formulas. */
export function checkProblem(p, where = '') {
  const tag = `${p.topic} seed ${p.seed}${where}`;
  assert.deepEqual(verify(p), [], `${tag}: solver disagrees`);
  for (const r of p.laws || []) assert.ok(Math.abs(r) < 1e-11, `${tag}: KCL/KVL residual ${r}`);
  for (const a of p.asks) {
    const resp = Object.fromEntries(a.parts.map((part, i) => [i,
      part.kind === 'num' ? { text: answerText(part).replace(/\s/g, ''), prefix: '' } : part.kind === 'choice' ? part.key : part.key]));
    assert.ok(gradeAsk(a, resp).right, `${tag}: typing the shown answer for ${a.id} (${a.parts.map(answerText).join(', ')}) must be right`);
    for (const part of a.parts) {
      if (part.kind === 'num') assert.ok(Number.isFinite(part.key) && part.key > 0, `${tag}: ${a.id} key ${part.key}`);
      if (part.kind === 'choice') assert.ok(part.options.includes(part.key), `${tag}: ${a.id} choice key ${part.key}`);
    }
  }
  noFormula(p.task, `${tag} task`);
  noFormula(p.hint, `${tag} hint`);
  for (const a of p.asks) noFormula(a.label, `${tag} label`);
  for (const g of p.givens || []) noFormula(g.label, `${tag} given`);
}

/** Question screens stay formula-free: no equals signs or operators between symbols. */
export function noFormula(text, what) {
  const t = String(text || '').replace(/\b(end|is) \+/g, '');    // polarity choices ("Top end +", "Which end is +") aren't formulas
  assert.ok(!/[=×÷∥√^]|\s[+\-−*/]\s|\d\s*[+*/]\s*\d/.test(t), `${what} has a formula: ${text}`);
}

/** The value as shown to 3 figures. */
export const shown = (v) => round3(v);
export const near3 = (v, want, msg) => assert.equal(Number(shown(v).toPrecision(3)), want, `${msg}: ${v} shows as ${shown(v)}, want ${want}`);
