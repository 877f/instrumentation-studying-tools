/* 6-1 Identifying relationships and 6-4 Voltmeter loading: every statement the tool can ask is judged by the solver,
   the meter cases match hand-worked values, and 6-4 is off by default. */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as id from '../../static/ch6/js/core/gen/identify.js';
import * as vm from '../../static/ch6/js/core/gen/voltmeter.js';
import { topicById, TOPICS } from '../../static/ch6/js/core/topics.js';
import { MOCK_DEFAULTS } from '../../static/ch6/js/core/mock.js';
import { verify } from '../../static/ch6/js/core/verify.js';
import { checkProblem, near3, RUNS } from './helpers.mjs';

const askKey = (p, a, part = 0) => p.asks.find((x) => x.id === a).parts[part].key;

test('6-1: every statement in the table is true or false exactly as written (judged by the solver)', () => {
  for (const shape of id.SHAPES) {
    const all = id.STATEMENTS[shape].map((_, i) => i);
    const p = id.make(1, { shape, VS: 12, R: [1000, 2200, 3300, 4700], chosen: all });
    assert.deepEqual(verify(p), [], `${shape}: ${JSON.stringify(verify(p))}`);
    assert.ok(id.STATEMENTS[shape].some((s) => s[1]) && id.STATEMENTS[shape].some((s) => !s[1]));
  }
});

test('6-1 fixed: R1 1.0k + (2.2k ∥ 3.3k): R2 and R3 in parallel, R_T 2.32 kΩ', () => {
  const p = id.make(1, { shape: 'pair', VS: 24, R: [1000, 2200, 3300, 1000], chosen: [0, 1, 2, 3, 4] });
  checkProblem(p, ' (fixed)');
  const ticks = p.asks[0].parts[0];
  assert.deepEqual(ticks.options.filter((o) => ticks.key.includes(o.id)).map((o) => o.text),
    ['R2 and R3 are in parallel', 'R1 is in series with the R2–R3 pair']);
  near3(askKey(p, 'RT'), 2320, 'RT');
  assert.match(JSON.stringify(p.steps), /✗ False: R1 and R2 are in series\. R1 carries the total current/);
});

test(`6-1: ${RUNS} random problems agree with the solver`, () => {
  const seen = new Set();
  for (let seed = 1; seed <= RUNS; seed++) {
    const p = id.make(seed);
    checkProblem(p);
    const part = p.asks[0].parts[0];
    assert.equal(part.options.length, 5);
    assert.ok(part.key.length >= 1 && part.key.length < 5, 'some true, some false');
    for (const o of part.options) seen.add(`${p.spec.shape}:${o.text}`);
  }
  const total = id.SHAPES.reduce((n, s) => n + id.STATEMENTS[s].length, 0);
  assert.equal(seen.size, total, 'every statement comes up');
});

test('6-4 fixed: a 10 MΩ DMM across R2 of a 1 MΩ / 1 MΩ divider on 10 V reads 4.76 V, not 5.00 V', () => {
  const p = vm.make(1, { meter: 'dmm', VS: 10, R1: 1e6, R2: 1e6, across: 'R2' });
  checkProblem(p, ' (DMM)');
  near3(askKey(p, 'VTRUE'), 5, 'true');
  near3(askKey(p, 'VREAD'), 4.76, 'reading');
  assert.equal(p.asks.length, 2);
});

test('6-4 fixed: a 20 kΩ/V analog meter on the 10 V range is 200 kΩ, and reads 4.00 V across 100k of a 100k / 100k divider', () => {
  const p = vm.make(1, { meter: 'analog', VS: 10, R1: 1e5, R2: 1e5, across: 'R2', S: 20000, range: 10 });
  checkProblem(p, ' (analog)');
  near3(askKey(p, 'RM'), 200000, 'RM');
  near3(askKey(p, 'VREAD'), 4, 'reading');
  assert.ok(p.circuit.components.find((c) => c.id === 'RM').unknown, 'R_M is drawn as ? when the student finds it');
  const q = vm.make(1, { meter: 'analog', VS: 10, R1: 1e5, R2: 1e5, across: 'R1', S: 20000, range: 10 });
  checkProblem(q, ' (analog across R1)');
  near3(askKey(q, 'VREAD'), 4, 'reading across R1 (symmetrical)');
});

test(`6-4: ${RUNS} random problems agree with the solver`, () => {
  const kinds = { dmm: 0, analog: 0 }, across = { R1: 0, R2: 0 };
  for (let seed = 1; seed <= RUNS; seed++) {
    const p = vm.make(seed);
    checkProblem(p);
    kinds[p.spec.meter]++; across[p.spec.across]++;
    assert.ok(askKey(p, 'VREAD') < askKey(p, 'VTRUE') * 0.99, 'the meter always reads visibly low');
  }
  assert.ok(kinds.dmm > RUNS * 0.35 && kinds.analog > RUNS * 0.35 && across.R1 > RUNS * 0.2, JSON.stringify({ kinds, across }));
});

test('6-4 is off by default: not in All mixed, not ticked for a mock final; 6-7 is never offered', () => {
  assert.equal(topicById('6-4').on, false);
  assert.ok(!MOCK_DEFAULTS.topics.includes('6-4'));
  assert.ok(MOCK_DEFAULTS.topics.includes('6-1'));
  assert.equal(topicById('6-7'), undefined);
  assert.deepEqual(TOPICS.map((t) => t.id), ['6-1', '6-2', '6-3', '6-4', '6-5', '6-6', '6-8']);
});
