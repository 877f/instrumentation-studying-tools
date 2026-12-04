/* Thevenin equivalents against hand calculations, and the equivalent against the full circuit. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { builder, close } from './helpers.mjs';
import { thevenin } from '../../static/circuit/js/core/thevenin.js';

test('24 V, R1 4k, R2 12k, R3 1k, load 2k: V_th 18 V, R_th 4 kΩ, I_L 3 mA', () => {
  const b = builder();
  b.V('top', 'gnd', 24);
  b.R('top', 'x', 4000);
  b.R('x', 'gnd', 12000);
  b.R('x', 'A', 1000);
  b.R('A', 'gnd', 2000, { load: true });
  const t = thevenin(b.circuit, 'R4.a', 'R4.b', { load: 'R4' });
  assert.equal(t.error, undefined);
  close(t.Vth, 18);                         // 24 × 12k ÷ 16k (R3 carries no current with the load out)
  close(t.Rth, 4000, 1e-9);                 // 4k || 12k + 1k = 3k + 1k
  close(t.withLoad.IL, 0.003);              // 18 ÷ (4k + 2k)
  close(t.withLoad.VL, 6);
  close(t.withLoad.IL, Math.abs(t.withLoad.actual.IL), 1e-9, 'the equivalent matches the full circuit');
  assert.deepEqual(t.zeroed, [{ id: 'V1', how: 'short', r: 0 }]);
  assert.deepEqual(t.load, { id: 'R4', R: 2000 });
});

test('the loaded divider: V_th 8 V, R_th 667 Ω, I_L 3 mA', () => {
  const b = builder();
  b.V('top', 'gnd', 12);
  b.R('top', 'out', 1000);
  b.R('out', 'gnd', 2000);
  b.R('out', 'gnd', 2000, { load: true });
  const t = thevenin(b.circuit, 'R3.a', 'R3.b', { load: 'R3' });
  close(t.Vth, 8);
  close(t.Rth, 2000 / 3, 1e-9);             // 1k || 2k
  close(t.withLoad.IL, 0.003);
  close(t.withLoad.VL, 6);
});

test('a battery’s internal resistance stays in R_th', () => {
  const b = builder();
  b.V('top', 'gnd', 9, { r: 1.5 });
  b.R('top', 'A', 100);
  b.R('A', 'gnd', 100);
  const t = thevenin(b.circuit, 'R2.a', 'R2.b');
  close(t.Vth, 9 * 100 / 201.5, 1e-9);
  close(t.Rth, (101.5 * 100) / 201.5, 1e-9);   // 101.5 Ω || 100 Ω = 50.37 Ω
  assert.equal(t.load, null, 'no load marked, nothing removed');
  assert.equal(t.zeroed[0].r, 1.5);
});

test('two supplies into one node: V_th 7.5 V, R_th 500 Ω', () => {
  const b = builder();
  b.V('s1', 'gnd', 10);
  b.V('s2', 'gnd', 5);
  b.R('s1', 'A', 1000);
  b.R('s2', 'A', 1000);
  const t = thevenin(b.circuit, 'R1.b', 'V1.n');
  close(t.Vth, 7.5);                        // (10 + 5) ÷ 2, by superposition
  close(t.Rth, 500, 1e-9);                  // both supplies shorted: 1k || 1k
  assert.deepEqual(t.zeroed.map((z) => z.how), ['short', 'short']);
});

test('a current source opens: 2 mA into 1 kΩ gives V_th 2 V, R_th 1 kΩ', () => {
  const b = builder();
  b.I('A', 'gnd', 0.002);
  b.R('A', 'gnd', 1000);
  const t = thevenin(b.circuit, 'R1.a', 'R1.b');
  close(t.Vth, 2);
  close(t.Rth, 1000, 1e-9);
  assert.equal(t.zeroed[0].how, 'open');
});

test('a bridge seen from its midpoints, with a 1 kΩ detector as the load', () => {
  const b = builder();
  b.V('top', 'gnd', 10);
  b.R('top', 'A', 1000);
  b.R('A', 'gnd', 1000);
  b.R('top', 'B', 1000);
  b.R('B', 'gnd', 1200);
  b.R('A', 'B', 1000, { load: true });
  const t = thevenin(b.circuit, 'R5.a', 'R5.b', { load: 'R5' });
  close(t.Vth, 10 * (0.5 - 1200 / 2200), 1e-9);            // −0.4545 V
  close(t.Rth, 500 + (1000 * 1200) / 2200, 1e-9);          // 1k || 1k + 1k || 1.2k = 1045.5 Ω
  close(t.withLoad.IL, t.withLoad.actual.IL, 1e-9, 'detector current matches the full circuit');
});

test('refusals: same node, no supply, separate pieces', () => {
  const b = builder();
  b.V('top', 'gnd', 12);
  b.R('top', 'gnd', 1000);
  assert.match(thevenin(b.circuit, 'R1.a', 'V1.p').error, /same point/);
  const n = builder();
  n.R('a', 'b', 1000);
  assert.match(thevenin(n.circuit, 'R1.a', 'R1.b').error, /no supply/);
  const f = builder();
  f.V('top', 'gnd', 12);
  f.R('top', 'gnd', 1000);
  f.R('p', 'q', 1000);                      // a resistor on its own, floating
  assert.match(thevenin(f.circuit, 'R1.a', 'R2.a').error, /separate pieces/);
});
