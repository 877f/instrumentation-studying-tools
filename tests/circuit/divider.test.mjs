/* Load resistors and the loaded divider with a bleeder, against hand calculations. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { builder, close } from './helpers.mjs';
import { analyzeDivider } from '../../static/circuit/js/core/divider.js';

// 12 V, R1 = 1 kΩ on top, R2 = 2 kΩ bleeder, R3 = 2 kΩ load.
function loaded({ V = 12, r = 0, r1 = 1000, rb = 2000, rl = 2000, bleeder = true } = {}) {
  const b = builder();
  b.V('top', 'gnd', V, { r });
  b.R('top', 'out', r1);
  if (bleeder) b.R('out', 'gnd', rb);
  b.R('out', 'gnd', rl, { load: true });
  return b;
}

test('the classic: unloaded 8 V, loaded 6 V, I_B = I_L = 3 mA, I_T = 6 mA', () => {
  const b = loaded();
  const d = analyzeDivider(b.circuit, b.solve());
  assert.equal(d.kind, 'divider');
  assert.deepEqual([d.top, d.bleeder, d.load], ['R1', 'R2', 'R3']);
  close(d.VoutNL, 8);                 // 12 × 2k ÷ 3k
  close(d.Rp, 1000);                  // 2k || 2k
  close(d.Vout, 6);                   // 12 × 1k ÷ 2k
  close(d.IB, 0.003);                 // 6 V ÷ 2k
  close(d.IL, 0.003);
  close(d.IT, 0.006);
  close(d.IT, d.IB + d.IL);
  close(d.drop, 2);
});

test('what-if loads: none, 10× R_B, R_B, R_B ÷ 10', () => {
  const d = analyzeDivider(loaded().circuit, loaded().solve());
  const vs = d.whatIf.map((w) => w.Vout);
  close(vs[0], 8);                                          // no load
  const rp = (rl) => (2000 * rl) / (2000 + rl);
  close(vs[1], 12 * rp(20000) / (1000 + rp(20000)));       // 7.742 V
  close(vs[2], 6);
  close(vs[3], 12 * rp(200) / (1000 + rp(200)));           // 1.846 V
  close(vs[1], 7.741935, 1e-6);
  close(vs[3], 1.846154, 1e-6);
});

test('a 9 V battery with 1.5 Ω inside: terminal voltage sags with the load', () => {
  const b = loaded({ V: 9, r: 1.5 });
  const d = analyzeDivider(b.circuit, b.solve());
  // loaded: 1k + 1k + 1.5 Ω → I = 9 ÷ 2001.5 = 4.4966 mA, V_out = 1k × I
  close(d.IT, 9 / 2001.5, 1e-9);
  close(d.Vout, 1000 * 9 / 2001.5, 1e-9);
  close(d.Vs, 9 - 1.5 * 9 / 2001.5, 1e-9);
  // unloaded: 1k + 2k + 1.5 Ω → V_out = 9 × 2k ÷ 3001.5
  close(d.VoutNL, 9 * 2000 / 3001.5, 1e-9);
});

test('no bleeder: series kind', () => {
  const b = loaded({ bleeder: false, rl: 1000 });
  const d = analyzeDivider(b.circuit, b.solve());
  assert.equal(d.kind, 'series');
  close(d.Vout, 6);
  close(d.IL, 0.006);
  close(d.IB, 0);
  close(d.VoutNL, 12, 1e-9, 'no current, so no drop across R1');
});

test('a load somewhere else is just V, I and P', () => {
  const b = builder();
  b.V('top', 'gnd', 12);
  b.R('top', 'a', 1000, { load: true });   // the load is the top resistor
  b.R('a', 'gnd', 2000);
  const d = analyzeDivider(b.circuit, b.solve());
  assert.equal(d.kind, 'load');
  close(d.VL, 4);
  close(d.IL, 0.004);
  close(d.PL, 0.016);
});

test('nothing marked as the load: no panel', () => {
  const b = loaded();
  b.circuit.components.find((c) => c.id === 'R3').params.load = false;
  assert.equal(analyzeDivider(b.circuit, b.solve()), null);
});
