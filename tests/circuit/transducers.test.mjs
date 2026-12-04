/* RTDs and strain gauges: resistance from the input, by hand, and a strain gauge in a quarter bridge. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { builder, close, registry } from './helpers.mjs';
import { addComponent, addWire } from '../../static/circuit/js/core/netlist.js';
import { analyzeBridge } from '../../static/circuit/js/core/bridge.js';
import { rtdR, gaugeR } from '../../static/circuit/js/components/transducers.js';

function part(b, type, a, bb, params) {
  const id = addComponent(b.circuit, registry, type, params);
  addWire(b.circuit, `${id}.a`, a);
  addWire(b.circuit, `${id}.b`, bb);
  return id;
}

test('Pt100: 100 Ω at 0 °C, 109.6 Ω at 25 °C, 138.5 Ω at 100 °C, 80.75 Ω at −50 °C', () => {
  const p = { R0: 100, alpha: 0.00385 };
  close(rtdR({ ...p, T: 0 }), 100);
  close(rtdR({ ...p, T: 25 }), 109.625);
  close(rtdR({ ...p, T: 100 }), 138.5);
  close(rtdR({ ...p, T: -50 }), 80.75);
});

test('strain gauge: 120 Ω, GF 2, +1000 µε → 120.24 Ω; −500 µε → 119.88 Ω', () => {
  close(gaugeR({ R0: 120, GF: 2, ue: 1000 }), 120.24);
  close(gaugeR({ R0: 120, GF: 2, ue: -500 }), 119.88);
});

test('the solver and the meter see the RTD’s resistance: 5 V across it at 25 °C', () => {
  const b = builder();
  b.V('top', 'gnd', 5);
  part(b, 'rtd', 'top', 'gnd', { R0: 100, alpha: 0.00385, T: 25 });
  const r = b.solve();
  close(r.components.RTD1.i, 5 / 109.625);
  close(r.components.RTD1.extra.R, 109.625);
});

test('quarter bridge: 10 V, three 120 Ω arms and a gauge at +1000 µε → −4.995 mV (≈ −V × GF × ε ÷ 4)', () => {
  const b = builder();
  b.V('top', 'gnd', 10);
  b.R('top', 'A', 120);
  b.R('A', 'gnd', 120);
  b.R('top', 'B', 120);
  part(b, 'gauge', 'B', 'gnd', { R0: 120, GF: 2, ue: 1000 });
  const a = analyzeBridge(b.circuit, b.solve());
  assert.deepEqual(a.roles, { R1: 'R1', R2: 'R2', R3: 'R3', R4: 'SG1' });
  close(a.output, 10 * (0.5 - 120.24 / 240.24));          // −4.995 mV exactly
  close(a.output, -10 * 2 * 1000e-6 / 4, 2e-3);            // the quarter-bridge estimate, −5 mV, within 0.2 %
  close(a.measured, a.output, 1e-9);
  assert.equal(a.settable.R4, false, 'the gauge is the sensor: the bridge panel won’t "set" it');
  close(a.balance.R4, 120, 1e-12, 'it balances at zero strain');
});

test('an RTD in a 100 Ω bridge balances at 0 °C', () => {
  const b = builder();
  b.V('top', 'gnd', 5);
  b.R('top', 'A', 100);
  b.R('A', 'gnd', 100);
  b.R('top', 'B', 100);
  part(b, 'rtd', 'B', 'gnd', { R0: 100, alpha: 0.00385, T: 0 });
  const a = analyzeBridge(b.circuit, b.solve());
  assert.equal(a.balanced, true);
  close(a.output, 0, 1e-12);
});

test('a gauge at +500 µε (a 0.1 % change) is NOT balanced', () => {
  const b = builder();
  b.V('top', 'gnd', 10);
  b.R('top', 'A', 120);
  b.R('A', 'gnd', 120);
  b.R('top', 'B', 120);
  part(b, 'gauge', 'B', 'gnd', { R0: 120, GF: 2, ue: 500 });
  const a = analyzeBridge(b.circuit, b.solve());
  assert.equal(a.balanced, false);
  close(a.output, 10 * (0.5 - 120.12 / 240.12));            // −2.498 mV
});
