/* Guided practice: one step at a time in the book's order, every table answer reached, hints in words. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { practiceSheet } from '../../static/circuit/js/core/practice.js';
import { guidedSteps } from '../../static/circuit/js/core/guided.js';
import { bleederCircuit, bridgeCircuit, BOOK_BLEEDER, randomSpec, practiceCircuit } from '../../static/circuit/js/core/practice-circuits.js';

const near = (a, b, rel = 1e-6) => assert.ok(Math.abs(a - b) <= rel * Math.max(1e-12, Math.abs(b)), `${a} ≉ ${b}`);

function check(circuit, kind, roles) {
  const sheet = practiceSheet(circuit, { kind, roles });
  const g = guidedSteps(circuit, sheet, kind);
  assert.ok(g.ok, g.message);
  const filled = new Set();
  for (const s of g.steps) {
    for (const [k, v] of Object.entries(s.fill)) {
      const row = sheet.answers.get(k);
      assert.ok(row, `${s.id} fills ${k}, which isn't in the table`);
      near(row.signed ? v : Math.abs(v), row.value);
      filled.add(k);
    }
    assert.doesNotMatch(s.hint, /[=×÷]/, `${s.id}: the hint is words only`);
    assert.match(s.show, /=/, `${s.id}: after Check it shows the working`);
    assert.ok(Number.isFinite(s.value));
  }
  assert.deepEqual([...sheet.answers.keys()].filter((k) => !filled.has(k)), [], 'every box in the table is reached');
  assert.equal(new Set(g.steps.map((s) => s.id)).size, g.steps.length, 'step ids are unique');
  return g;
}

test('Fig. 6-28 step by step, in the book’s order', () => {
  const { circuit, roles } = bleederCircuit(BOOK_BLEEDER);
  const g = check(circuit, 'bleeder', roles);
  assert.equal(g.how, 'reduce');
  assert.deepEqual(g.steps.map((s) => s.id),
    ['eq:Ra', 'eq:Rb', 'eq:Rc', 'eq:R_T', 'IT', 'V:R1', 'V:Rc', 'I:RL1', 'I:Rb', 'V:R2', 'V:Ra', 'I:R3', 'I:RL2']);
  const byId = Object.fromEntries(g.steps.map((s) => [s.id, s]));
  assert.match(byId['eq:Ra'].ask, /R3 and RL2 are in parallel/);
  assert.match(byId['eq:Ra'].show, /^R_a = R3 × RL2 ÷ \(R3 \+ RL2\) = 6\.20 kΩ × 100 kΩ ÷ \(6\.20 kΩ \+ 100 kΩ\) = 5\.84 kΩ$/);
  assert.match(byId['eq:R_T'].show, /^R_T = R1 \+ R_c = 12\.0 kΩ \+ 10\.7 kΩ = 22\.7 kΩ$/);
  assert.match(byId['V:Rc'].ask, /that's also V_A, from A to ground/);
  assert.ok('V:A' in byId['V:Rc'].fill);
  assert.match(byId['V:R1'].ask, /same 1\.06 mA as the supply/);
  assert.deepEqual(byId['V:R2'].ids, ['R2']);
  assert.deepEqual(byId['eq:Rc'].ids.sort(), ['R2', 'R3', 'RL1', 'RL2']);
});

test('a bridge with no load reduces; with a load it goes by Thevenin', () => {
  const plain = check(bridgeCircuit({ V: 10, arms: [1000, 2200, 1500, 1000] }).circuit, 'bridge');
  assert.equal(plain.how, 'reduce');
  assert.equal(plain.steps.at(-1).id, 'Vout');
  const loaded = check(bridgeCircuit({ V: 12, arms: [1000, 2200, 1500, 1000], load: 4700 }).circuit, 'bridge');
  assert.equal(loaded.how, 'thevenin');
  assert.deepEqual(loaded.steps.slice(0, 8).map((s) => s.id), ['A0', 'B0', 'Vth', 'P12', 'P34', 'Rth', 'IL', 'VL']);
  assert.match(loaded.steps[0].ask, /Take RL out/);
  // the load's current by hand
  const Vth = 12 * (2200 / 3200 - 1000 / 2500), Rth = 1000 * 2200 / 3200 + 1500 * 1000 / 2500;
  near(loaded.steps.find((s) => s.id === 'IL').value, Math.abs(Vth) / (Rth + 4700));
});

test('every dealt circuit can be done step by step and reaches every box', () => {
  let seed = 3;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (const kind of ['sp', 'bleeder', 'bridge']) {
    for (let n = 0; n < 40; n++) {
      const spec = randomSpec(kind, rnd, { load: kind === 'bridge' && n % 2 === 1, taps: 1 + (n % 3) });
      const { circuit, roles } = practiceCircuit(kind, spec);
      check(circuit, kind, roles);
    }
  }
});

test('a circuit that is neither says so', () => {
  const { circuit } = bridgeCircuit({ V: 10, arms: [1000, 1000, 1000, 1200], load: 1000 });
  const sheet = practiceSheet(circuit, { kind: 'board' });
  const g = guidedSteps(circuit, sheet, 'board');
  assert.equal(g.ok, false);
  assert.match(g.message, /use the table/);
});

test('a group’s voltage is named by its point when it has one', () => {
  const { circuit, roles } = bleederCircuit(BOOK_BLEEDER);
  const g = guidedSteps(circuit, practiceSheet(circuit, { kind: 'bleeder', roles }), 'bleeder');
  const s = Object.fromEntries(g.steps.map((x) => [x.id, x]));
  assert.match(s['V:Rc'].show, /^V_A = I × R_c = 1\.06 mA × 10\.7 kΩ = 11\.3 V$/);
  assert.match(s['V:Ra'].show, /^V_B = I × R_a = /);
  assert.match(s['I:Rb'].show, /^I into R_b = V ÷ R_b = 11\.3 V ÷ 12\.0 kΩ = 942 µA$/);
});

test('the card in step-by-step mode: progress, done steps with working, the question', async () => {
  const { practicePanel } = await import('../../static/circuit/js/views/practice.js');
  const { circuit, roles } = bleederCircuit(BOOK_BLEEDER);
  const sheet = practiceSheet(circuit, { kind: 'bleeder', roles });
  const g = guidedSteps(circuit, sheet, 'bleeder');
  const P = { kind: 'bleeder', mode: 'guided', entries: {}, marks: {}, guide: { at: 2, done: { 'eq:Ra': 'first', 'eq:Rb': 'shown' }, cur: { hint: true } } };
  const html = practicePanel(sheet, P, g);
  assert.match(html, /Step 3 of 13/);
  assert.match(html, /<li class="first">.*R<sub>a<\/sub> = R3 × RL2/);
  assert.match(html, /<li class="shown">/);
  assert.match(html, /<p class="pask">R4|RL1 and R<sub>b<\/sub> are in parallel/);
  assert.match(html, /<b>Hint<\/b> Two in parallel/);
  assert.doesNotMatch(html, /class="pshow"/, 'the working shows only after Check');
  assert.match(practicePanel(sheet, { ...P, guide: { ...P.guide, cur: { state: 'right', draft: '10.7k' } } }, g), /class="pshow">R<sub>c<\/sub> = /);
  assert.match(practicePanel(sheet, { ...P, guide: { at: 13, done: {} } }, g), /Done: every voltage and current is in the table/);
});
