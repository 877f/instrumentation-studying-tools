/* Fuses: they carry their rating, blow past it, open the circuit, and read full voltage when blown. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { builder, close, codes, registry } from './helpers.mjs';
import { addComponent, addWire } from '../../static/circuit/js/core/netlist.js';
import { solve } from '../../static/circuit/js/core/solver.js';
import { settleTrips, findTrips } from '../../static/circuit/js/core/trips.js';
import { measure, initialMeter } from '../../static/circuit/js/meter/meter-model.js';
import { coldR, fuseVerdict } from '../../static/circuit/js/components/fuse.js';

const profile = JSON.parse(readFileSync(new URL('../../static/circuit/meters/fluke-87v.json', import.meta.url), 'utf8'));

function fuse(b, a, bb, rating = 1) {
  const id = addComponent(b.circuit, registry, 'fuse', { rating });
  addWire(b.circuit, `${id}.a`, a);
  addWire(b.circuit, `${id}.b`, bb);
  return id;
}

// 12 V through a 1 A fuse into 24 Ω || 48 Ω: 0.5 + 0.25 = 0.75 A (plus the fuse's 0.1 Ω).
function lamps() {
  const b = builder();
  b.V('top', 'gnd', 12);
  fuse(b, 'top', 'x', 1);
  b.R('x', 'gnd', 24);
  b.R('x', 'gnd', 48);
  return b;
}

test('normal load: 750 mA through a 1 A fuse, SAFE', () => {
  const b = lamps();
  const r = b.solve();
  close(coldR(1), 0.1);
  close(r.components.F1.i, 12 / (16 + 0.1), 1e-12);         // 24 || 48 = 16 Ω
  close(r.components.F1.i, 0.75, 0.01);
  assert.equal(r.components.F1.extra.verdict.tier, 'safe');
  assert.deepEqual(findTrips(b.circuit, r), []);
});

test('a short across the load: it blows, the circuit opens, and V across it is the full 12 V', () => {
  const b = lamps();
  b.S('x', 'gnd', true);                                       // the fault
  const s = settleTrips(b.circuit, (c) => solve(c));
  assert.equal(s.trips.length, 1);
  assert.equal(s.trips[0].verb, 'blew');
  assert.match(s.trips[0].reason, /over its 1\.00 A rating/);
  const r = s.result;
  assert.equal(r.components.F1.extra.blown, true);
  assert.ok(Math.abs(r.components.F1.i) < 1e-7, 'open');
  close(Math.abs(r.components.F1.v), 12, 1e-6);
  assert.ok(codes(r).includes('fuse-open'));
  // and the meter says so: DC volts across the blown fuse
  const m = measure(b.circuit, profile, { ...initialMeter(), dial: 'dcv', red: 'VOhm', probes: { red: 'F1.a', black: 'F1.b' } });
  assert.equal(m.display.text, '12.00');
});

test('the worst trip goes first: a 100 mA fuse blows before the 1 A fuse feeding it', () => {
  const b = builder();
  b.V('top', 'gnd', 12);
  fuse(b, 'top', 'x', 1);
  fuse(b, 'x', 'y', 0.1);
  b.R('y', 'gnd', 24);                                          // 0.5 A: 5× the small fuse, ½ the big one
  const s = settleTrips(b.circuit, (c) => solve(c));
  assert.deepEqual(s.trips.map((t) => t.id), ['F2']);
  assert.ok(!b.circuit.components.find((c) => c.id === 'F1').params.blown);
});

test('a supply in current limit can save the fuse', () => {
  const b = builder();
  b.V('top', 'gnd', 12, { r: 0.01, ilimit: 0.5 });
  fuse(b, 'top', 'x', 1);
  b.S('x', 'gnd', true);                                        // dead short, but the supply holds 0.5 A
  const s = settleTrips(b.circuit, (c) => solve(c));
  assert.deepEqual(s.trips, []);
  close(Math.abs(s.result.components.F1.i), 0.5, 1e-9);
});

test('verdict tiers: safe, near rating over 80 %, blows over 100 %', () => {
  assert.equal(fuseVerdict(0.5, 1).tier, 'safe');
  assert.equal(fuseVerdict(0.85, 1).tier, 'near');
  assert.equal(fuseVerdict(1.2, 1).tier, 'blows');
  assert.equal(fuseVerdict(0, 1, true).tier, 'blown');
});
