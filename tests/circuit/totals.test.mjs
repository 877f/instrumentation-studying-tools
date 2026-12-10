/* The R_T / I_T card: R_T, the combine steps from the far end, then I_T. Respects "Let me guess first" and "Show formulas". */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { builder } from './helpers.mjs';
import { reduceCircuit, leafIds } from '../../static/circuit/js/core/reduce.js';
import { totalsPanel, totalsClosed } from '../../static/circuit/js/views/tools.js';

const ctx = (o = {}) => ({ guessFirst: false, formulas: false, guesses: {}, drafts: {}, answers: new Map(), ...o });
const text = (h) => h.replace(/<sub>(\w+)<\/sub>/g, '_$1').replace(/<span class="q-\w+">([^<]*)<\/span>/g, '$1').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

/** 12 V across R1 1k in series with (R2 2.2k ∥ R3 2.2k): R_T = 2.1 kΩ, I_T = 5.71 mA. */
function sp() {
  const b = builder();
  b.V('top', 'gnd', 12);
  b.R('top', 'A', 1000);
  b.R('A', 'gnd', 2200);
  b.R('A', 'gnd', 2200);
  return b.circuit;
}

test('the closed card offers Show R_T', () => {
  assert.match(totalsClosed(), /data-act="rt-open"/);
});

test('R_T, each step from the far end, then I_T', () => {
  const red = reduceCircuit(sp());
  const t = text(totalsPanel(ctx(), red, null));
  assert.match(t, /R_T 2\.10 kΩ/);
  assert.match(t, /R_a = R2 ∥ R3 = 1\.10 kΩ/);
  assert.match(t, /R_T = R1 \+ R_a = 2\.10 kΩ/);
  assert.match(t, /I_T 5\.71 mA/);
  assert.match(t, /Light the steps on the board/);
  assert.doesNotMatch(t, /÷/, 'no arithmetic unless Show formulas is on');
});

test('Show formulas adds the arithmetic for each step and for I_T', () => {
  const t = text(totalsPanel(ctx({ formulas: true }), reduceCircuit(sp()), null));
  assert.match(t, /\(2\.20 kΩ × 2\.20 kΩ\) ÷ \(2\.20 kΩ \+ 2\.20 kΩ\)/);
  assert.match(t, /= 1\.00 kΩ \+ 1\.10 kΩ/);
  assert.match(t, /I_T = V_S ÷ R_T = 12\.0 V ÷ 2\.10 kΩ = 5\.71 mA/);
});

test('three in parallel use the reciprocal form', () => {
  const b = builder();
  b.V('top', 'gnd', 9);
  b.R('top', 'gnd', 3000);
  b.R('top', 'gnd', 3000);
  b.R('top', 'gnd', 3000);
  const t = text(totalsPanel(ctx({ formulas: true }), reduceCircuit(b.circuit), null));
  assert.match(t, /R_T = R1 ∥ R2 ∥ R3 = 1\.00 kΩ/);
  assert.match(t, /1 ÷ \(1 ÷ 3\.00 kΩ \+ 1 ÷ 3\.00 kΩ \+ 1 ÷ 3\.00 kΩ\)/);
});

test('Let me guess first hides R_T, the steps and I_T until R_T is checked', () => {
  const red = reduceCircuit(sp());
  const c = ctx({ guessFirst: true });
  const h = totalsPanel(c, red, null);
  assert.match(h, /data-act="guess-check"/);
  assert.doesNotMatch(text(h), /R_a|I_T|2\.10 kΩ/);
  const key = [...c.answers.keys()].find((k) => k.startsWith('rt-rt|'));
  const after = totalsPanel(ctx({ guessFirst: true, guesses: { [key]: { how: 'checked' } } }), red, null);
  assert.match(text(after), /R_a = R2 ∥ R3/);
  assert.match(after, /data-guess-key="rt-it\|/, 'I_T is its own guess');
});

test('a lit step shows Next step and Done; the last step only Done', () => {
  const red = reduceCircuit(sp());
  const h0 = totalsPanel(ctx(), red, 0);
  assert.match(h0, /class="stepbtn on" data-act="rt-step" data-step="0"/);
  assert.match(h0, /data-step="1">Next step/);
  const h1 = totalsPanel(ctx(), red, 1);
  assert.doesNotMatch(h1, /Next step/);
  assert.match(h1, /data-act="rt-done"/);
});

test('leafIds gives every part a step combines', () => {
  const red = reduceCircuit(sp());
  assert.deepEqual(leafIds(red.steps[0]).sort(), ['R2', 'R3']);
  assert.deepEqual(leafIds(red.steps[1]).sort(), ['R1', 'R2', 'R3']);
});

test('one resistor: no steps, R_T is that resistor', () => {
  const b = builder();
  b.V('top', 'gnd', 5);
  b.R('top', 'gnd', 470);
  const t = text(totalsPanel(ctx(), reduceCircuit(b.circuit), null));
  assert.match(t, /Only R1 is in the path/);
  assert.match(t, /I_T 10\.6 mA/);
  assert.doesNotMatch(t, /Light the steps/);
});

test('a part that carries nothing is named and left out', () => {
  const b = builder();
  b.V('top', 'gnd', 10);
  b.R('top', 'gnd', 1000);
  b.R('top', 'dead', 1000);
  const t = text(totalsPanel(ctx(), reduceCircuit(b.circuit), null));
  assert.match(t, /R2 carries no current/);
  assert.match(t, /R_T 1\.00 kΩ/);
});

test('internal resistance goes into I_T', () => {
  const b = builder();
  b.V('top', 'gnd', 10, { r: 100 });
  b.R('top', 'gnd', 900);
  const t = text(totalsPanel(ctx({ formulas: true }), reduceCircuit(b.circuit), null));
  assert.match(t, /I_T 10\.0 mA/);
  assert.match(t, /÷ \( R_T \+ r \)|÷ \(R_T \+ r\)/);
});

test('a circuit that isn’t series-parallel says why', () => {
  const b = builder();
  b.V('top', 'gnd', 10);
  b.R('top', 'A', 1000);
  b.R('A', 'gnd', 2000);
  b.R('top', 'B', 3000);
  b.R('B', 'gnd', 4000);
  b.R('A', 'B', 5000);
  const t = text(totalsPanel(ctx(), reduceCircuit(b.circuit), null));
  assert.match(t, /Can’t combine this one/);
  assert.match(t, /isn't series-parallel/);
});
