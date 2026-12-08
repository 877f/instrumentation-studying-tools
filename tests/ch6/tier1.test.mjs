/* 6-6 Thevenin and 6-8 Superposition: the user's hand-checked cases, then hundreds of random problems each,
   every one checked against Circuit Bench's nodal solver plus KCL / KVL. */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as sup from '../../static/ch6/js/core/gen/superposition.js';
import * as th from '../../static/ch6/js/core/gen/thevenin.js';
import { makeProblem } from '../../static/ch6/js/core/topics.js';
import { checkProblem, near3, RUNS } from './helpers.mjs';

const askKey = (p, id, part = 0) => p.asks.find((a) => a.id === id).parts[part].key;

test('6-8 fixed: V1 12 V, V2 6 V, R1 1.0k, R2 2.2k, R3 3.3k', () => {
  const spec = { V1: 12, V2: 6, R1: 1000, R2: 2200, R3: 3300, flip1: false, flip2: false };
  const w = sup.work(spec);
  near3(w.I3, 0.00254, 'I3');
  near3(w.I3 * 3300, 8.38, 'V3');
  near3(w.I1, 0.00362, 'I1');
  near3(w.I2, 0.00108, 'I2');
  for (const target of ['R1', 'R2', 'R3']) {
    const p = sup.make(1, { ...spec, target });
    checkProblem(p, ` (fixed, ${target})`);
  }
  const p3 = sup.make(1, { ...spec, target: 'R3' });
  near3(askKey(p3, 'I3'), 0.00254, 'I3 key');
  assert.equal(askKey(p3, 'I3', 1), '↓');
  near3(askKey(p3, 'V3'), 8.38, 'V3 key');
  assert.equal(askKey(p3, 'V3', 1), 'Top end +');
  const p1 = sup.make(1, { ...spec, target: 'R1' });
  assert.equal(askKey(p1, 'I1', 1), '→', 'I1 flows from V1 toward the center');
  const p2 = sup.make(1, { ...spec, target: 'R2' });
  assert.equal(askKey(p2, 'I2', 1), '→', 'I2 flows from the center into V2');
  assert.equal(askKey(p2, 'V2', 1), 'Left end +');
});

test('6-8 solution says which resistors are in parallel with each source shorted', () => {
  const p = sup.make(1, { V1: 12, V2: 6, R1: 1000, R2: 2200, R3: 3300, target: 'R3' });
  const text = JSON.stringify(p.steps);
  assert.match(text, /Replace V2 with a short.*R2 and R3 are in parallel/);
  assert.match(text, /Replace V1 with a short.*R1 and R3 are in parallel/);
  assert.match(text, /Opposite directions: subtract/);
  assert.match(text, /R1: 5\.17 mA → and 1\.55 mA ← are opposite, so subtract: I_1 = 5\.17 mA − 1\.55 mA = 3\.62 mA →/);
  assert.ok(p.steps[0].figure.circuit.components.find((c) => c.id === 'V2').thShort, 'V2 is drawn shorted in step 1');
});

test('6-8 flipped source: directions follow the polarity', () => {
  const spec = { V1: 12, V2: 6, R1: 1000, R2: 2200, R3: 3300, flip2: true, target: 'R2' };
  const p = sup.make(1, spec);
  checkProblem(p, ' (flipped V2)');
  const w = sup.work(spec);
  assert.ok(w.I2 > 0 && w.I2 > sup.work({ ...spec, flip2: false }).I2, 'with V2 flipped, more current flows toward V2');
});

test(`6-8: ${RUNS} random problems agree with the solver`, () => {
  let flips = 0;
  const targets = new Set();
  for (let seed = 1; seed <= RUNS; seed++) {
    const p = sup.make(seed);
    checkProblem(p);
    flips += p.spec.flip1 || p.spec.flip2 ? 1 : 0;
    targets.add(p.spec.target);
    assert.ok(!sup.degenerate(p.spec));
  }
  assert.ok(flips > RUNS * 0.2 && flips < RUNS * 0.5, `a source is flipped sometimes (${flips} of ${RUNS})`);
  assert.equal(targets.size, 3, 'every resistor gets asked about');
});

test('6-6 fixed: VS 10 V, R1 4.7k, R2 10k, R3 1.0k, RL 2.2k', () => {
  const p = th.make(1, { shape: 'divider', VS: 10, R1: 4700, R2: 10000, R3: 1000, RL: 2200 });
  checkProblem(p, ' (fixed)');
  near3(askKey(p, 'VTH'), 6.8, 'VTH');
  near3(askKey(p, 'RTH'), 4200, 'RTH');
  near3(askKey(p, 'IL'), 0.00106, 'IL');
  near3(askKey(p, 'VL'), 2.34, 'VL');
});

test('6-6 bridge: V_TH size and which side is higher; the solution says to keep V_A and V_B', () => {
  const p = th.make(1, { shape: 'bridge', V: 12, arms: [1000, 2200, 3300, 2700], RL: 4700 });
  checkProblem(p, ' (fixed bridge)');
  assert.equal(askKey(p, 'VTH', 1), 'A is higher');       // V_A 8.25 V, V_B 5.40 V
  assert.match(JSON.stringify(p.steps), /Keep full precision on V_A and V_B before subtracting/);
  const q = th.make(1, { shape: 'bridge', V: 12, arms: [3300, 2700, 1000, 2200], RL: 4700 });
  checkProblem(q, ' (fixed bridge, B higher)');
  assert.equal(askKey(q, 'VTH', 1), 'B is higher');
});

test(`6-6: ${RUNS} random problems agree with the solver`, () => {
  const shapes = { divider: 0, bridge: 0 };
  for (let seed = 1; seed <= RUNS; seed++) {
    const p = th.make(seed);
    checkProblem(p);
    shapes[p.spec.shape]++;
    if (p.spec.shape === 'bridge') assert.ok(th.bridgeFair(p.spec.V, p.spec.arms), 'never a near-balanced bridge');
  }
  assert.ok(shapes.divider > RUNS * 0.35 && shapes.bridge > RUNS * 0.35, `both shapes come up (${JSON.stringify(shapes)})`);
});

test('makeProblem checks before it hands a problem over', () => {
  for (const id of ['6-6', '6-8']) {
    const p = makeProblem(id, 42);
    assert.equal(p.topic, id);
  }
  assert.throws(() => makeProblem('6-7'), /No topic/);
});
