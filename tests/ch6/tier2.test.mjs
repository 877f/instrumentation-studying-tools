/* 6-2 Series-parallel, 6-3 Loaded dividers, 6-5 Wheatstone bridge: the user's hand-checked cases, then hundreds of
   random problems each, every one checked against Circuit Bench's nodal solver plus KCL / KVL. */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as sp from '../../static/ch6/js/core/gen/seriesparallel.js';
import * as bl from '../../static/ch6/js/core/gen/bleeder.js';
import * as br from '../../static/ch6/js/core/gen/bridge.js';
import { checkProblem, near3, RUNS } from './helpers.mjs';
import { round3 } from '../../static/ch6/js/core/num.js';

const askKey = (p, id, part = 0) => p.asks.find((a) => a.id === id).parts[part].key;

test('6-2 fixed: VS 24 V, R1 1.0k in series with 2.2k ∥ 3.3k', () => {
  const spec = { variant: 'analysis', shape: 'pair', VS: 24, R: [1000, 2200, 3300, 1000], drop: 'R1', branch: 'R2' };
  const a = sp.analyse(spec);
  near3(a.IT, 0.0103, 'IT');
  near3(a.I.R2, 0.00621, 'I2');
  near3(a.I.R3, 0.00414, 'I3');
  const p = sp.make(1, spec);
  checkProblem(p, ' (fixed)');
  near3(askKey(p, 'IT'), 0.0103, 'IT key');
  near3(askKey(p, 'I2'), 0.00621, 'I2 key');
  near3(askKey(p, 'RT'), 2320, 'RT key');
  assert.match(JSON.stringify(p.steps), /R2 and R3 are in parallel/);
});

test('6-2 missing resistor: each kind, worked from the given exactly as shown', () => {
  const base = { shape: 'pair', VS: 24, R: [1000, 2200, 3300, 1000], drop: 'R1', branch: 'R2' };
  const kinds = { 'series-IT': 'R1', 'parallel-IT': 'R3', 'parallel-branchI': 'R3', 'series-branchV': 'R1' };
  for (const [variant, unknown] of Object.entries(kinds)) {
    const p = sp.make(1, { ...base, variant });
    checkProblem(p, ` (${variant})`);
    assert.equal(p.asks.length, 1);
    assert.equal(p.asks[0].id, unknown);
    assert.ok(Math.abs(askKey(p, unknown) / base.R[Number(unknown.slice(1)) - 1] - 1) < 0.02, `${variant}: near the drawn value`);
    assert.ok(p.circuit.components.find((c) => c.id === unknown).unknown, `${unknown} is drawn as ?`);
    assert.equal(p.givens.length, 1);
  }
  // series unknown from I_T: 24 V ÷ 10.3 mA (as shown) = 2.330 kΩ, minus 1.32 kΩ
  const p = sp.make(1, { ...base, variant: 'series-IT' });
  assert.equal(p.givens[0].text, '10.3 mA');
  near3(askKey(p, 'R1'), 1010, 'R1 from the rounded I_T');
  // sandwich: series unknown with R4 on the way back
  checkProblem(sp.make(2, { ...base, shape: 'sandwich', variant: 'series-IT' }), ' (sandwich series-IT)');
});

test(`6-2: ${RUNS} random problems agree with the solver`, () => {
  const seen = new Set();
  for (let seed = 1; seed <= RUNS; seed++) {
    const p = sp.make(seed);
    checkProblem(p);
    seen.add(p.spec.variant === 'analysis' ? `analysis:${p.spec.shape}` : p.spec.variant);
  }
  for (const k of ['analysis:pair', 'analysis:sandwich', 'analysis:ladder', 'analysis:pairs', 'series-IT', 'parallel-IT', 'parallel-branchI', 'series-branchV']) {
    assert.ok(seen.has(k), `${k} comes up`);
  }
});

test('6-3 fixed: VS 12 V, R1 4.7k, R2 10k, RL 10k', () => {
  const p = bl.make(1, { VS: 12, chain: [4700, 10000], loads: [10000] });
  checkProblem(p, ' (fixed)');
  near3(askKey(p, 'VNL'), 8.16, 'unloaded');
  near3(askKey(p, 'VOUT'), 6.19, 'loaded');
  near3(askKey(p, 'IB'), 0.000619, 'bleeder');
  near3(askKey(p, 'IT'), 0.00124, 'IT');
});

test('6-3 two taps: Floyd Fig. 6-28 (24 V, 12k, 6.2k, 6.2k, loads 100k and 100k)', () => {
  const p = bl.make(1, { VS: 24, chain: [12000, 6200, 6200], loads: [100000, 100000] });
  checkProblem(p, ' (Fig. 6-28)');
  assert.equal(p.asks.length, 6);
  assert.match(JSON.stringify(p.steps), /R3 \(the bleeder\) and R_L2 both run from B to ground, so they are in parallel/);
});

test(`6-3: ${RUNS} random problems agree with the solver`, () => {
  const taps = { 1: 0, 2: 0 };
  for (let seed = 1; seed <= RUNS; seed++) {
    const p = bl.make(seed);
    checkProblem(p);
    taps[p.spec.chain.length - 1]++;
    if (p.spec.chain.length === 2) assert.ok(askKey(p, 'VOUT') < askKey(p, 'VNL'), 'a load always pulls the output down');
  }
  assert.ok(taps[1] > RUNS * 0.55 && taps[2] > RUNS * 0.2, JSON.stringify(taps));
});

test('6-5 balanced: the unknown arm, for each arm', () => {
  for (const unknown of ['R1', 'R2', 'R3', 'R4']) {
    const p = br.make(1, { kind: 'balanced', V: 12, arms: [1000, 2200, 4700, 3300], unknown });
    checkProblem(p, ` (balanced ${unknown})`);
  }
  const p = br.make(1, { kind: 'balanced', V: 12, arms: [1000, 2200, 4700, 3300], unknown: 'R4' });
  near3(askKey(p, 'R4'), 10300, 'R4 = 2.2k × 4.7k ÷ 1k');
});

test('6-5 unbalanced: V_A, V_B, output size and which side is higher; full precision before subtracting', () => {
  const p = br.make(1, { kind: 'unbalanced', V: 12, arms: [1000, 2200, 3300, 2700] });
  checkProblem(p, ' (fixed unbalanced)');
  near3(askKey(p, 'VA'), 8.25, 'VA');
  near3(askKey(p, 'VB'), 5.4, 'VB');
  assert.equal(askKey(p, 'VOUT', 1), 'A is higher');
  assert.match(JSON.stringify(p.steps), /Keep full precision on V_A and V_B before subtracting/);
  // a case where rounding V_A and V_B first changes the answer: the key comes from full precision
  const VA = (12 * 2200) / 3200, VB = (12 * 2700) / 6000;
  assert.equal(round3(askKey(p, 'VOUT')), round3(VA - VB));
});

test(`6-5: ${RUNS} random problems agree with the solver`, () => {
  const kinds = { balanced: 0, unbalanced: 0 };
  for (let seed = 1; seed <= RUNS; seed++) {
    const p = br.make(seed);
    checkProblem(p);
    kinds[p.spec.kind]++;
  }
  assert.ok(kinds.balanced > RUNS * 0.35 && kinds.unbalanced > RUNS * 0.35, JSON.stringify(kinds));
});
