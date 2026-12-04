/* Wheatstone bridge: found from the wiring, balance, the unknown resistor and the output, by hand. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { builder, close } from './helpers.mjs';
import { findBridge, analyzeBridge, balanceValue, bridgeOutput } from '../../static/circuit/js/core/bridge.js';

// 10 V across two legs: R1 over R2 (midpoint A), R3 over R4 (midpoint B).
function bridge(r1, r2, r3, r4, V = 10) {
  const b = builder();
  b.V('top', 'gnd', V);
  b.R('top', 'A', r1);
  b.R('A', 'gnd', r2);
  b.R('top', 'B', r3);
  b.R('B', 'gnd', r4);
  return b;
}

test('found from the wiring, roles in reading order', () => {
  const b = bridge(1000, 1000, 1000, 1200);
  const f = findBridge(b.circuit);
  assert.deepEqual(f.roles, { R1: 'R1', R2: 'R2', R3: 'R3', R4: 'R4' });
  assert.equal(f.supply, 'V1');
});

test('unbalanced: V_out = 10 × (1/2 − 1.2/2.2) = −0.4545 V, solver agrees', () => {
  const b = bridge(1000, 1000, 1000, 1200);
  const a = analyzeBridge(b.circuit, b.solve());
  close(a.Vs, 10);
  close(a.VA, 5);                         // 10 × 1k / 2k
  close(a.VB, 10 * 1200 / 2200);          // 5.4545 V
  close(a.output, 10 * (0.5 - 1200 / 2200));
  close(a.output, -0.45454545, 1e-7);
  close(a.measured, a.output, 1e-9, 'nothing loads the output');
  assert.equal(a.balanced, false);
  assert.equal(a.loaded, false);
  close(a.ratios.left, 1);
  close(a.ratios.right, 1000 / 1200);
  close(a.balance.R4, 1000, 1e-12, 'R4 = R3 × R2 ÷ R1 = 1k × 1k ÷ 1k');
});

test('balanced: 2k/1k = 4k/2k, output 0 V', () => {
  const b = bridge(2000, 1000, 4000, 2000);
  const a = analyzeBridge(b.circuit, b.solve());
  assert.equal(a.balanced, true);
  close(a.output, 0, 1e-12);
  close(a.measured, 0, 1e-12);
});

test('each unknown at balance, by hand', () => {
  const R = { R1: 1000, R2: 2200, R3: 4700, R4: 10340 };
  close(balanceValue('R4', R), 4700 * 2200 / 1000);     // 10.34 kΩ
  close(balanceValue('R3', R), 1000 * 10340 / 2200);    // 4.7 kΩ
  close(balanceValue('R2', R), 1000 * 10340 / 4700);    // 2.2 kΩ
  close(balanceValue('R1', R), 2200 * 4700 / 10340);    // 1 kΩ
  close(bridgeOutput(12, { R1: 1000, R2: 1000, R3: 1000, R4: 1000 }), 0);
  close(bridgeOutput(5, { R1: 120, R2: 120, R3: 120, R4: 120.24 }), 5 * (0.5 - 120.24 / 240.24));   // a strain gauge's −2.5 mV
});

test('a supply with internal resistance: V_s is the terminal voltage', () => {
  const b = bridge(1000, 1000, 1000, 1200, 9);
  b.circuit.components.find((c) => c.id === 'V1').params.r = 50;
  const a = analyzeBridge(b.circuit, b.solve());
  const rTotal = 1 / (1 / 2000 + 1 / 2200);         // 1047.6 Ω
  close(a.Vs, 9 * rTotal / (rTotal + 50), 1e-9);    // 8.590 V
  close(a.output, a.Vs * (0.5 - 1200 / 2200));
});

test('a detector across the output loads it: measured < open-circuit', () => {
  const b = bridge(1000, 1000, 1000, 1200);
  b.R('A', 'B', 1000);                              // a 1 kΩ galvanometer
  const a = analyzeBridge(b.circuit, b.solve());
  assert.equal(a.loaded, true);
  assert.ok(Math.abs(a.measured) < Math.abs(a.output));
});

test('not a bridge: a divider, or legs with two parts on one side', () => {
  const d = builder();
  d.V('top', 'gnd', 12);
  d.R('top', 'mid', 1000);
  d.R('mid', 'gnd', 2000);
  assert.equal(findBridge(d.circuit), null);
  const p = bridge(1000, 1000, 1000, 1000);
  p.R('top', 'B', 1000);                            // R3 now has a parallel partner
  assert.equal(findBridge(p.circuit), null);
  assert.equal(analyzeBridge(d.circuit, d.solve()), null);
});
