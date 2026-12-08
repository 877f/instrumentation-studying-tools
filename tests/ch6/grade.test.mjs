/* Chapter 6 Final Prep grading: right means equal to the true value rounded once to 3 significant figures. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readAnswer, gradeNumber, sigFigs, acceptable, gradeChoice, gradeTicks, gradeAsk } from '../../static/ch6/js/core/grade.js';
import { round3, fmt } from '../../static/ch6/js/core/num.js';

const g = (text, key, unit = 'V', prefix = '') => gradeNumber(text, prefix, { unit, key });

test('significant figures as typed', () => {
  assert.equal(sigFigs('6.19'), 3);
  assert.equal(sigFigs('6.190'), 4);
  assert.equal(sigFigs('4.70'), 3);
  assert.equal(sigFigs('4.7'), 2);
  assert.equal(sigFigs('0.000619'), 3);
  assert.equal(sigFigs('1000'), 1, "a whole number's trailing zeros don't count");
  assert.equal(sigFigs('1240'), 3);
  assert.equal(sigFigs('1001'), 4);
  assert.equal(sigFigs('10.0'), 3);
});

test('reading prefixes, units and the dropdown', () => {
  const v = (s, d) => readAnswer(s, d).value;
  assert.equal(v('4.7k'), 4700);
  assert.equal(v('4.70 kΩ'), 4700);
  assert.equal(v('4.7kohm'), 4700);
  assert.ok(Math.abs(v('2.5m') - 0.0025) < 1e-15);
  assert.equal(v('10M'), 10e6);
  assert.ok(Math.abs(v('3.3µ') - 3.3e-6) < 1e-18);
  assert.ok(Math.abs(v('3.3u') - 3.3e-6) < 1e-18);
  assert.ok(Math.abs(v('3.3uA') - 3.3e-6) < 1e-18);
  assert.ok(Math.abs(v('6.19e-3') - 0.00619) < 1e-15);
  assert.ok(Math.abs(v('1,240 µA') - 0.00124) < 1e-15);
  assert.ok(Math.abs(v('1.24', 'm') - 0.00124) < 1e-15, 'no typed prefix: the dropdown counts');
  assert.ok(Math.abs(v('1.24µ', 'm') - 1.24e-6) < 1e-18, 'a typed prefix beats the dropdown');
  assert.equal(v('6.19 V', 'm'), 6.19, 'a typed unit with no prefix means the base unit');
  assert.equal(readAnswer('6.19 mA').unit, 'A');
  assert.equal(readAnswer('2 MA').value, 2e6, 'M is mega, m is milli');
  assert.ok(readAnswer('abc').error);
  assert.ok(readAnswer('').error);
  assert.ok(readAnswer('4.7x').error);
});

test('right only when it equals the 3-figure value', () => {
  const key = 6.18556701;                 // 12 V × 5 kΩ ÷ 9.7 kΩ, shows as 6.19 V
  assert.equal(g('6.19', key).status, 'right');
  assert.equal(g('6.19 V', key).status, 'right');
  assert.equal(g('6190m', key).status, 'right');
  assert.equal(g('6.18', key).status, 'wrong', 'off by one in the last place is wrong');
  assert.equal(g('6.2', key).status, 'wrong', 'fewer figures that round differently are wrong');
  const four = g('6.186', key);
  assert.equal(four.status, 'wrong');
  assert.match(four.note, /Round to 3 significant figures/);
  assert.equal(g('6.190', key).status, 'wrong', 'a fourth figure, even a zero, is too many');
  assert.equal(g('6.19', key, 'A').status, 'right', 'unit-less answers are read in the box unit');
  assert.match(g('6.19 A', key).note, /volts/);
  assert.equal(g('', key).status, 'blank');
  assert.equal(g('six', key).status, 'unreadable');
});

test('trailing zeros are optional', () => {
  assert.equal(g('4.7k', 4700, 'Ω').status, 'right');
  assert.equal(g('4.70k', 4700, 'Ω').status, 'right');
  assert.equal(g('4700', 4700, 'Ω').status, 'right');
  assert.equal(g('1000', 999.6, 'Ω').status, 'right', '999.6 Ω shows as 1.00 kΩ');
  assert.equal(g('1.00k', 999.6, 'Ω').status, 'right');
  assert.equal(g('10', 0.0100004, 'A', 'm').status, 'right');
});

test('prefix mistakes get a note', () => {
  const r = g('6.19', 0.00619, 'A');
  assert.equal(r.status, 'wrong');
  assert.match(r.note, /prefix/);
  assert.match(g('6.20', 6.193, 'V').note, /full precision/);
});

test('an exact half accepts either neighbour', () => {
  assert.deepEqual(acceptable(1.125e-3).map((x) => Number(x.toPrecision(3))).sort(), [0.00112, 0.00113, 0.00113].sort());
  assert.equal(g('1.13m', 1.125e-3, 'A').status, 'right');
  assert.equal(g('1.12m', 1.125e-3, 'A').status, 'right');
  assert.equal(g('1.12m', 1.1251e-3, 'A').status, 'wrong');
});

test('round3 matches what the screen shows', () => {
  for (const v of [6.18556701, 0.0103448, 4196.93, 999.96, 1.125e-3, 8.3793, 2.539e-3, 12, 0.5]) {
    const shown = fmt(v, '');
    const back = Number(shown.replace(/ ?([kmµM])$/, (m, p) => ({ k: 'e3', m: 'e-3', 'µ': 'e-6', M: 'e6' }[p])));
    assert.ok(Math.abs(round3(v) - back) <= 1e-12 * Math.abs(back), `${v}: ${shown} vs ${round3(v)}`);
  }
});

test('choices, tick boxes, and an ask is right only when every part is', () => {
  assert.equal(gradeChoice('→', { key: '→' }).status, 'right');
  assert.equal(gradeChoice('←', { key: '→' }).status, 'wrong');
  assert.equal(gradeChoice('', { key: '→' }).status, 'blank');
  const ticks = { options: [{ id: 'a', text: 'R2 and R3 are in parallel' }, { id: 'b', text: 'R1 and R2 are in series' }], key: ['a'] };
  assert.equal(gradeTicks(['a'], ticks).status, 'right');
  assert.equal(gradeTicks(['a', 'b'], ticks).status, 'wrong');
  assert.equal(gradeTicks([], ticks).status, 'wrong');
  const ask = { parts: [{ kind: 'num', unit: 'A', key: 2.539e-3 }, { kind: 'choice', options: ['↓', '↑'], key: '↓' }] };
  assert.equal(gradeAsk(ask, { 0: { text: '2.54m' }, 1: '↓' }).right, true);
  const half = gradeAsk(ask, { 0: { text: '2.54m' }, 1: '↑' });
  assert.equal(half.right, false);
  assert.deepEqual(half.parts.map((p) => p.status), ['right', 'wrong'], 'size and direction are marked separately');
});
