/* Potentiometer: as a voltage divider and as a rheostat, against hand calculations. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { builder, close, codes, registry } from './helpers.mjs';
import { addComponent, addWire } from '../../static/circuit/js/core/netlist.js';
import { measure, initialMeter } from '../../static/circuit/js/meter/meter-model.js';
import { thevenin } from '../../static/circuit/js/core/thevenin.js';
import { END_R } from '../../static/circuit/js/components/pot.js';

const profile = JSON.parse(readFileSync(new URL('../../static/circuit/meters/fluke-87v.json', import.meta.url), 'utf8'));

/** A pot with its a, w and b pins on the named nodes (null leaves a pin unconnected). */
function pot(b, a, w, bb, params) {
  const id = addComponent(b.circuit, registry, 'pot', params);
  for (const [pin, at] of [['a', a], ['w', w], ['b', bb]]) if (at) addWire(b.circuit, `${id}.${pin}`, at);
  if ([a, w, bb].includes('gnd') && !b.circuit.components.some((c) => c.type === 'ground')) {
    const g = addComponent(b.circuit, registry, 'ground');
    addWire(b.circuit, `${g}.g`, 'gnd');
  }
  return id;
}

test('divider: 12 V across 10 kΩ, wiper 30 % from a → 8.4 V at the wiper', () => {
  const b = builder();
  b.V('top', 'gnd', 12);
  pot(b, 'top', 'out', 'gnd', { R: 10000, pos: 0.3 });
  const r = b.solve();
  close(r.voltage('P1.w'), 12 * 7000 / 10000);         // R_wb = 7 kΩ of 10 kΩ
  close(r.components.P1.extra.Raw, 3000);
  close(r.components.P1.extra.Iaw, 12 / 10000);        // 1.2 mA down the whole track
  assert.ok(!codes(r).includes('unconnected'), 'the wiper on its own node is fine');
});

test('rheostat: 470 Ω + half of a 1 kΩ pot (b tied to the wiper) → 12 ÷ 970 Ω', () => {
  const b = builder();
  b.V('top', 'gnd', 12);
  b.R('top', 'x', 470);
  pot(b, 'x', 'gnd', 'gnd', { R: 1000, pos: 0.5 });
  const r = b.solve();
  close(r.components.R1.i, 12 / 970);                  // 12.37 mA
  close(r.components.P1.extra.Iaw, 12 / 970);
  close(r.components.P1.extra.Iwb, 0, 1e-12, 'b is tied to w: no current in that piece');
});

test('rheostat with the third pin left open: no "isn’t connected" warning', () => {
  const b = builder();
  b.V('top', 'gnd', 12);
  b.R('top', 'x', 470);
  pot(b, 'x', 'gnd', null, { R: 1000, pos: 0.25 });
  const r = b.solve();
  close(r.components.R1.i, 12 / (470 + 250));
  assert.ok(!codes(r).includes('unconnected'));
});

test('the ends of the track: 0 % and 100 %', () => {
  for (const [pos, raw] of [[0, END_R], [1, 1000]]) {
    const b = builder();
    b.V('top', 'gnd', 12);
    b.R('top', 'x', 470);
    pot(b, 'x', 'gnd', 'gnd', { R: 1000, pos });
    close(b.solve().components.R1.i, 12 / (470 + raw), 1e-9, `pos ${pos}`);
  }
});

test('pin currents obey KCL and power adds up', () => {
  const b = builder();
  b.V('top', 'gnd', 10);
  pot(b, 'top', 'out', 'gnd', { R: 5000, pos: 0.4 });
  b.R('out', 'gnd', 2000);                              // a load on the wiper
  const r = b.solve();
  const p = r.components.P1.pins;
  close(p.a.i + p.w.i + p.b.i, 0, 1e-12);
  const e = r.components.P1.extra;
  close(r.components.P1.p, e.Iaw ** 2 * e.Raw + e.Iwb ** 2 * e.Rwb, 1e-9);
  // by hand: R_aw 2k on top, R_wb 3k || 2k = 1.2k below → wiper at 10 × 1.2k ÷ 3.2k = 3.75 V
  close(r.voltage('P1.w'), 3.75);
});

test('overpower: a 1 kΩ, ½ W pot turned near the end with 12 V across', () => {
  const b = builder();
  b.V('top', 'gnd', 12);
  pot(b, 'top', 'gnd', 'gnd', { R: 1000, pos: 0.01, Pmax: 0.5 });
  const r = b.solve();
  assert.ok(codes(r).includes('overpower'));            // 1.2 A through 10 Ω of track; limit √(0.5 ÷ 1000) = 22.4 mA
});

test('the meter: ohms a–b on a lone pot reads the whole track; a–w reads its piece', () => {
  const b = builder();
  pot(b, 'p', 'q', 'r', { R: 10000, pos: 0.3 });
  const m = (probes) => measure(b.circuit, profile, { ...initialMeter(), dial: 'ohm', red: 'VOhm', probes: { red: probes[0], black: probes[1] } });
  close(m(['P1.a', 'P1.b']).display.value, 10000, 1e-6);
  close(m(['P1.a', 'P1.w']).display.value, 3000, 1e-6);
});

test('Thevenin at the wiper of a divider: 8.4 V behind 3k || 7k', () => {
  const b = builder();
  b.V('top', 'gnd', 12);
  pot(b, 'top', 'out', 'gnd', { R: 10000, pos: 0.3 });
  const t = thevenin(b.circuit, 'P1.w', 'V1.n');
  close(t.Vth, 8.4);
  close(t.Rth, 3000 * 7000 / 10000, 1e-9);              // 2.1 kΩ
});

test('how it is used: divider, rheostat with b tied, rheostat with an open end', async () => {
  const { potUse } = await import('../../static/circuit/js/core/pots.js');
  const d = builder();
  d.V('top', 'gnd', 12);
  pot(d, 'top', 'out', 'gnd', { R: 10000, pos: 0.3 });
  d.R('out', 'gnd', 1e6);
  const u = potUse(d.circuit, d.solve());
  assert.equal(u.mode, 'divider');
  close(u.formula, 8.4);
  assert.equal(u.loaded, true, 'the 1 MΩ on the wiper draws a little');
  const t = builder();
  t.V('top', 'gnd', 12);
  t.R('top', 'x', 470);
  pot(t, 'x', 'gnd', 'gnd', { R: 1000, pos: 0.5 });
  const r = potUse(t.circuit, t.solve());
  assert.deepEqual([r.mode, r.end, r.tied], ['rheostat', 'a', true]);
  close(r.Reff, 500);
  close(r.I, 12 / 970);
  const o = builder();
  o.V('top', 'gnd', 12);
  o.R('top', 'x', 470);
  pot(o, null, 'x', 'gnd', { R: 1000, pos: 0.2 });
  const q = potUse(o.circuit, o.solve());
  assert.deepEqual([q.mode, q.end, q.tied], ['rheostat', 'b', false]);
  close(q.Reff, 800);                                   // w to b is the other 80 %
});

test('both ends wired, wiper open: still a divider, flagged wiperOpen; the current doesn’t follow the wiper', async () => {
  const { potUse } = await import('../../static/circuit/js/core/pots.js');
  const I = [0.1, 0.9].map((pos) => {
    const b = builder();
    b.V('top', 'gnd', 12);
    b.R('top', 'x', 1000);
    pot(b, 'x', null, 'gnd', { R: 2000, pos });
    const u = potUse(b.circuit, b.solve());
    assert.equal(u.mode, 'divider');
    assert.equal(u.wiperOpen, true);
    return b.solve().components.R1.i;
  });
  close(I[0], 12 / 3000);
  close(I[1], I[0]);
  const d = builder();                                  // a 1 MΩ on the wiper: not open
  d.V('top', 'gnd', 12);
  pot(d, 'top', 'out', 'gnd', { R: 10000, pos: 0.3 });
  d.R('out', 'gnd', 1e6);
  assert.equal(potUse(d.circuit, d.solve()).wiperOpen, false);
});
