/* LEDs: forward voltage, polarity, burning out, and the series-resistor calculator, by hand. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { builder, close, codes, registry } from './helpers.mjs';
import { addComponent, addWire } from '../../static/circuit/js/core/netlist.js';
import { solve } from '../../static/circuit/js/core/solver.js';
import { settleTrips, findTrips } from '../../static/circuit/js/core/trips.js';
import { thevenin } from '../../static/circuit/js/core/thevenin.js';
import { ledResistor, nextStandard } from '../../static/circuit/js/core/ledcalc.js';
import { R_ON, VF } from '../../static/circuit/js/components/led.js';

function led(b, a, k, params = {}) {
  const id = addComponent(b.circuit, registry, 'led', params);
  addWire(b.circuit, `${id}.a`, a);
  addWire(b.circuit, `${id}.k`, k);
  if ([a, k].includes('gnd') && !b.circuit.components.some((c) => c.type === 'ground')) {
    const g = addComponent(b.circuit, registry, 'ground');
    addWire(b.circuit, `${g}.g`, 'gnd');
  }
  return id;
}

test('9 V, 470 Ω, red LED: I = (9 − 2) ÷ 470 = 14.9 mA, and it drops about 2 V', () => {
  const b = builder();
  b.V('top', 'gnd', 9);
  b.R('top', 'x', 470);
  led(b, 'x', 'gnd');
  const r = b.solve();
  close(r.components.LED1.i, 7 / (470 + R_ON), 1e-12);
  close(r.components.LED1.i, 7 / 470, 3e-4, 'the 0.1 Ω inside is lost in 3 figures');
  close(r.components.LED1.v, 2 + R_ON * r.components.LED1.i, 1e-9);
  assert.equal(r.components.LED1.extra.lit, true);
  assert.deepEqual(findTrips(b.circuit, r), [], '14.9 mA is under 20 mA: no trouble');
  assert.ok(!codes(r).includes('led-over'));
});

test('each color has its forward voltage: blue on 3 V stays dark', () => {
  const b = builder();
  b.V('top', 'gnd', 3);
  b.R('top', 'x', 100);
  led(b, 'x', 'gnd', { color: 'blue', Vf: VF.blue });
  const r = b.solve();
  assert.equal(r.components.LED1.extra.on, false);
  assert.ok(Math.abs(r.components.LED1.i) < 1e-8, 'below 3.2 V it barely conducts');
  close(r.components.LED1.v, 3, 1e-6);
});

test('backwards in a 3 V circuit: dark, 3 V across it, no damage', () => {
  const b = builder();
  b.V('top', 'gnd', 3);
  b.R('top', 'x', 100);
  led(b, 'gnd', 'x');                     // cathode toward the supply
  const r = b.solve();
  close(r.components.LED1.v, -3, 1e-6);
  assert.deepEqual(findTrips(b.circuit, r), []);
});

test('backwards on 9 V: past its 5 V reverse rating, it burns out', () => {
  const b = builder();
  b.V('top', 'gnd', 9);
  b.R('top', 'x', 470);
  led(b, 'gnd', 'x');
  const s = settleTrips(b.circuit, (c) => solve(c));
  assert.equal(s.trips.length, 1);
  assert.equal(s.trips[0].set.burned, 'reversed');
  assert.match(s.trips[0].reason, /9\.00 V across it backwards/);
  assert.equal(b.circuit.components.find((c) => c.id === 'LED1').params.burned, 'reversed');
  assert.ok(codes(s.result).includes('led-burned'));
});

test('no resistor on a 9 V battery: amps flow, it burns out, then nothing flows', () => {
  const b = builder();
  b.V('top', 'gnd', 9, { r: 1.5 });
  led(b, 'top', 'gnd');
  const r0 = b.solve();
  close(r0.components.LED1.i, 7 / (1.5 + R_ON), 1e-9);          // 4.375 A
  const s = settleTrips(b.circuit, (c) => solve(c));
  assert.equal(s.trips[0].set.burned, 'overdriven');
  assert.ok(Math.abs(s.result.components.LED1.i) < 1e-6, 'burned: open');
});

test('over its rating but under the maximum: warned, not burned', () => {
  const b = builder();
  b.V('top', 'gnd', 9);
  b.R('top', 'x', 280);                   // 7 ÷ 280 = 25 mA: over 20, under 30
  led(b, 'x', 'gnd');
  const r = b.solve();
  close(r.components.LED1.i, 0.025, 1e-3);
  assert.ok(codes(r).includes('led-over'));
  assert.deepEqual(findTrips(b.circuit, r), []);
});

test('Thevenin refuses a circuit with an LED in it', () => {
  const b = builder();
  b.V('top', 'gnd', 9);
  b.R('top', 'x', 470);
  led(b, 'x', 'gnd');
  assert.match(thevenin(b.circuit, 'R1.b', 'V1.n').error, /linear/);
});

test('series resistor calculator, by hand', () => {
  const a = ledResistor(9, 2, 0.02);                  // 7 V ÷ 20 mA
  close(a.R, 350);
  assert.equal(a.Rstd, 390);                          // next E12 value up
  close(a.Istd, 7 / 390);                             // 17.9 mA
  close(a.P, (7 / 390) ** 2 * 390);                   // 126 mW
  assert.equal(a.rating, 0.5, '2 × 126 mW is over ¼ W');
  const b = ledResistor(5, 2, 0.02);                  // 150 Ω exactly
  assert.equal(b.Rstd, 150);
  close(b.P, 0.06);
  assert.equal(b.rating, 0.125);
  const c = ledResistor(12, 3.2, 0.015);              // 8.8 V ÷ 15 mA = 586.7 Ω → 680 Ω
  close(c.R, 8.8 / 0.015);
  assert.equal(c.Rstd, 680);
  assert.match(ledResistor(3, 3.2, 0.02).error, /above the LED/);
  assert.equal(nextStandard(1000), 1000);
  assert.equal(nextStandard(1001), 1200);
  assert.equal(nextStandard(8.3), 10);
});
