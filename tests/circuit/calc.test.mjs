/* The bench calculator: keys, order of operations, Ans, E notation, errors in words, and how results are shown. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { initialCalc, press, evaluate, formatNumber } from '../../static/circuit/js/core/calc.js';

/** Press keys in order; a string is split into characters, except the multi-character keys. */
function keys(...seq) {
  let s = initialCalc();
  for (const k of seq.flatMap((x) => (['Ans', '⁻¹', 'back', 'clear'].includes(x) ? [x] : [...x]))) s = press(s, k);
  return s;
}
const result = (...seq) => { const s = keys(...seq, '='); assert.equal(s.error, null, s.error); return s.ans; };
const close = (a, b) => assert.ok(Math.abs(a - b) <= 1e-12 * Math.max(1, Math.abs(b)), `${a} vs ${b}`);

test('order of operations, parentheses, and powers', () => {
  assert.equal(result('2+3×4'), 14);
  assert.equal(result('(2+3)×4'), 20);
  assert.equal(result('12÷(100+200)'), 0.04);
  assert.equal(result('2^3^2'), 512);
  assert.equal(result('−2²'), -4);
  assert.equal(result('2^−1'), 0.5);
  assert.equal(result('6÷2(3)'), 9);
  assert.equal(result('2(3)'), 6);
});

test('square, square root and reciprocal, for the wheel and parallel resistors', () => {
  assert.equal(result('0.5²×100'), 25);                       // P = I²R
  assert.equal(result('√(', '2÷50'), 0.2);                    // I = √(P÷R), ) closed for you
  close(result('(100', '⁻¹', '+220', '⁻¹', ')', '⁻¹'), 68.75); // 100 ∥ 220
  assert.equal(result('√(9)²'), 9);
  assert.equal(result('3√(4)'), 6);
});

test('E notation: 4.7E3, E−3, and a bare E is 1E', () => {
  assert.equal(result('4.7E3'), 4700);
  close(result('12÷4.7E3'), 12 / 4700);
  assert.equal(result('2.5E−3×1000'), 2.5);
  assert.equal(result('E3'), 1000);
  assert.equal(keys('4.7E3.').expr, '4.7E3');     // no point in the exponent
  assert.equal(keys('4.7EE').expr, '4.7E');        // one E per number
  assert.equal(keys('4.7E×').expr, '4.7E');        // only a sign or digits after E
  assert.equal(keys('4.7E−−').expr, '4.7E−');
});

test('Ans: an operator after an answer carries on from it, a number starts over', () => {
  let s = keys('12÷4', '=');
  assert.equal(s.ans, 3);
  assert.ok(s.fresh);
  s = press(s, '×');
  assert.equal(s.expr, 'Ans×');
  s = press(press(s, '2'), '=');
  assert.equal(s.ans, 6);
  s = press(s, '5');
  assert.equal(s.expr, '5');
  assert.equal(keys('7=', '²').expr, 'Ans²');
  assert.equal(keys('7=', '−').expr, 'Ans−');
  assert.equal(result('7=', 'Ans', '+1'), 8);
  assert.equal(keys('−').expr, '−');               // nothing typed: minus is a sign
});

test('typing rules: one decimal point, 0. before a bare point, operator swaps, ) only when one is open', () => {
  assert.equal(keys('1.2.3').expr, '1.23');
  assert.equal(keys('.5').expr, '0.5');
  assert.equal(keys('5+×').expr, '5×');
  assert.equal(keys('5×−').expr, '5×−');
  assert.equal(keys('5×−+').expr, '5+');
  assert.equal(keys('5)').expr, '5');
  assert.equal(keys('(5+)').expr, '(5+');
  assert.equal(keys('(').expr, '(');
  assert.equal(keys('(×').expr, '(');
});

test('backspace takes a whole key back; C clears and keeps Ans', () => {
  assert.equal(keys('2', '⁻¹', 'back').expr, '2');
  assert.equal(keys('√', 'back').expr, '');
  assert.equal(keys('3+', 'Ans', 'back').expr, '3+');
  const s = keys('9=', 'clear');
  assert.equal(s.expr, '');
  assert.equal(s.ans, 9);
  assert.equal(s.fresh, false);
});

test('errors are in words and leave the entry so it can be fixed', () => {
  let s = keys('5÷0=');
  assert.equal(s.error, "Can't divide by zero.");
  assert.equal(s.expr, '5÷0');
  s = press(press(s, 'back'), '2');
  assert.equal(press(s, '=').ans, 2.5);
  assert.equal(keys('5+=').error, 'Finish the expression first.');
  assert.equal(keys('(=').error, 'Finish the expression first.');
  assert.equal(keys('4.7E=').error, 'Finish the number after E.');
  assert.equal(keys('√(−4=').error, "Can't take the square root of a negative number.");
  assert.equal(keys('0', '⁻¹', '=').error, "Can't divide by zero.");
  assert.equal(keys('E999=').error, "That's too big for the calculator.");
  assert.equal(evaluate('(−8)^(1÷3)').error, "That doesn't have a real-number answer.");
  assert.equal(evaluate('5)').error, 'There is a ) with no ( before it.');
});

test('the answer line shows the expression with its ) closed', () => {
  const s = keys('2×(3+4=');
  assert.equal(s.last.expr, '2×(3+4)');
  assert.equal(s.ans, 14);
});

test('results: 10 figures, commas, E below 0.001 and from 10 billion, a real minus sign', () => {
  assert.equal(formatNumber(0.1 + 0.2), '0.3');
  assert.equal(formatNumber(2200000), '2,200,000');
  assert.equal(formatNumber(-1234.5), '−1,234.5');
  assert.equal(formatNumber(1 / 3), '0.3333333333');
  assert.equal(formatNumber(0.001), '0.001');
  assert.equal(formatNumber(0.000556), '5.56E−4');
  assert.equal(formatNumber(-2.2e-6), '−2.2E−6');
  assert.equal(formatNumber(1.5e10), '1.5E10');
  assert.equal(formatNumber(0), '0');
  assert.equal(formatNumber(68.75), '68.75');
});
