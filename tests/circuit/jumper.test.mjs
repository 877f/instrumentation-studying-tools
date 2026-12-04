/* Jumpers (and the classic jumper-across-a-part mistake) and the resistor color code. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { builder, close, codes, registry } from './helpers.mjs';
import { addComponent, addWire } from '../../static/circuit/js/core/netlist.js';
import { decode, encode } from '../../static/circuit/js/core/colorcode.js';

function jumper(b, a, bb) {
  const id = addComponent(b.circuit, registry, 'jumper', {});
  addWire(b.circuit, `${id}.a`, a);
  addWire(b.circuit, `${id}.b`, bb);
  return id;
}

test('a jumper is 0 Ω: it joins two points like a wire', () => {
  const b = builder();
  b.V('top', 'gnd', 12);
  b.R('top', 'x', 1000);
  jumper(b, 'x', 'y');
  b.R('y', 'gnd', 2000);
  const r = b.solve();
  close(r.components.R1.i, 12 / 3000);
  close(r.components.JP1.i, 12 / 3000, 1e-9, 'the wiring-flow pass gives it the loop current');
  assert.ok(!codes(r).includes('jumpered-out'));
});

test('the classic mistake: a jumper across R2 in 1k + 2k + 3k on 12 V → 3 mA, not 2 mA', () => {
  const b = builder();
  b.V('top', 'gnd', 12);
  b.R('top', 'x', 1000);
  b.R('x', 'y', 2000);
  b.R('y', 'gnd', 3000);
  jumper(b, 'x', 'y');
  const r = b.solve();
  close(r.components.R1.i, 12 / 4000);                       // 3 mA: R2 is out of the circuit
  close(r.components.R2.i, 0, 1e-15);
  close(r.components.R2.v, 0, 1e-15);
  const w = r.issues.find((i) => i.code === 'jumpered-out');
  assert.ok(w);
  assert.match(w.message, /R2 is jumpered out: JP1 connects both of its ends/);
});

test('a plain wire across a part is left alone (existing behaviour)', () => {
  const b = builder();
  b.V('top', 'gnd', 12);
  b.R('top', 'x', 1000);
  b.R('x', 'y', 2000);
  b.R('y', 'gnd', 3000);
  b.wire('x', 'y');
  assert.ok(!codes(b.solve()).includes('jumpered-out'));
});

test('a jumper across the supply is called a short', () => {
  const b = builder();
  b.V('top', 'gnd', 12, { r: 0.5 });
  b.R('top', 'gnd', 1000);
  jumper(b, 'top', 'gnd');
  assert.match(b.solve().issues.find((i) => i.code === 'jumpered-out').message, /short circuit on the supply/);
});

test('color code: decode 4 and 5 bands, by hand', () => {
  assert.deepEqual(decode(['yellow', 'violet', 'red', 'gold']), { R: 4700, tol: 5, min: 4465, max: 4935 });
  assert.equal(decode(['brown', 'black', 'orange', 'gold']).R, 10000);
  assert.equal(decode(['red', 'red', 'brown', 'gold']).R, 220);
  close(decode(['red', 'red', 'brown', 'gold']).max, 231);
  assert.equal(decode(['brown', 'black', 'black', 'red', 'brown']).R, 10000);
  assert.equal(decode(['orange', 'orange', 'white', 'brown', 'brown']).R, 3390);
  assert.equal(decode(['green', 'blue', 'gold', 'gold']).R, 5.6);
  assert.equal(decode(['brown', 'black', 'red']).tol, 20);
  assert.match(decode(['black', 'red', 'red', 'gold']).error, /never black/);
});

test('color code: encode, and back again', () => {
  assert.deepEqual(encode(4700).bands, ['yellow', 'violet', 'red', 'gold']);
  assert.deepEqual(encode(10000, 5).bands, ['brown', 'black', 'black', 'red', 'brown']);
  assert.deepEqual(encode(5.6).bands, ['green', 'blue', 'gold', 'gold']);
  assert.deepEqual(encode(0.47).bands, ['yellow', 'violet', 'silver', 'gold']);
  const e = encode(4750);
  assert.deepEqual([e.R, e.exact], [4800, false], '4750 needs 3 digits: a 4-band code rounds it');
  assert.equal(encode(4750, 5).exact, true);
  for (const R of [1, 10, 47, 100, 220, 1000, 4700, 68000, 1e6, 2.2e6]) assert.equal(decode(encode(R).bands).R, R, `round trip ${R}`);
});

test('3 significant figures round an exact half up, like the study guide', async () => {
  const { formatEng } = await import('../../static/circuit/js/core/units.js');
  assert.equal(formatEng(4465, 'Ω'), '4.47 kΩ');
  assert.equal(formatEng(0.0012345, 'A', 4), '1.235 mA');
  assert.equal(formatEng(-4.465, 'V'), '-4.47 V');
  assert.equal(formatEng(4.4649, 'V'), '4.46 V');
  assert.equal(formatEng(999.96, 'Ω'), '1.00 kΩ');
});
