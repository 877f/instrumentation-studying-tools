/* Capacitors: open at DC, and the RC panel's τ and charging curve, by hand. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { builder, close, registry } from './helpers.mjs';
import { addComponent, addWire } from '../../static/circuit/js/core/netlist.js';
import { measure, initialMeter } from '../../static/circuit/js/meter/meter-model.js';
import { analyzeRC, charging, discharging } from '../../static/circuit/js/core/rc.js';

const profile = JSON.parse(readFileSync(new URL('../../static/circuit/meters/fluke-87v.json', import.meta.url), 'utf8'));

function cap(b, a, bb, C) {
  const id = addComponent(b.circuit, registry, 'capacitor', { C });
  addWire(b.circuit, `${id}.a`, a);
  addWire(b.circuit, `${id}.b`, bb);
  return id;
}

test('DC steady state: no current, the full 12 V across it', () => {
  const b = builder();
  b.V('top', 'gnd', 12);
  b.R('top', 'x', 10000);
  cap(b, 'x', 'gnd', 100e-6);
  const r = b.solve();
  close(r.components.C1.i, 0, 1e-15);
  close(r.components.C1.v, 12);
  close(r.components.R1.v, 0, 1e-12, 'no current, no drop across the resistor');
  close(r.components.C1.extra.Q, 12 * 100e-6);              // 1.2 mC
  close(r.components.C1.extra.E, 0.5 * 100e-6 * 144);         // 7.2 mJ
});

test('10 kΩ and 100 µF from 12 V: τ = 1 s, 63.2 % after 1 τ', () => {
  const b = builder();
  b.V('top', 'gnd', 12);
  b.R('top', 'x', 10000);
  cap(b, 'x', 'gnd', 100e-6);
  const a = analyzeRC(b.circuit);
  close(a.tau, 1);
  close(a.R, 10000, 1e-9);
  close(a.V, 12);
  close(a.marks[0].v, 12 * (1 - Math.exp(-1)));               // 7.585 V
  close(a.marks[0].pct, 63.212, 1e-4);
  close(a.marks[4].pct, 99.326, 1e-4);
  close(charging(2, 12, 1), 10.3759, 1e-5);
  close(discharging(0.5, 12, 1), 7.27837, 1e-5);
});

test('through a divider: it charges toward 6 V through 10k || 10k, τ = 0.5 s', () => {
  const b = builder();
  b.V('top', 'gnd', 12);
  b.R('top', 'x', 10000);
  b.R('x', 'gnd', 10000);
  cap(b, 'x', 'gnd', 100e-6);
  const a = analyzeRC(b.circuit);
  close(a.V, 6);
  close(a.R, 5000, 1e-9);
  close(a.tau, 0.5, 1e-9);
});

test('the meter: ohms across a lone capacitor reads OL (it ends up open)', () => {
  const b = builder();
  cap(b, 'p', 'q', 100e-6);
  const m = measure(b.circuit, profile, { ...initialMeter(), dial: 'ohm', red: 'VOhm', probes: { red: 'C1.a', black: 'C1.b' } });
  assert.equal(m.display.ol, true);
});

test('straight across a supply: τ = 0, said plainly', () => {
  const b = builder();
  b.V('top', 'gnd', 12);
  cap(b, 'top', 'gnd', 100e-6);
  assert.match(analyzeRC(b.circuit).error, /instantly/);
});
