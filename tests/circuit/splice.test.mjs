/* Dropping a part onto a wire joins it: spliced in series, teed in, or linked to a pin under it. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { close, registry } from './helpers.mjs';
import { createCircuit, addComponent, addWire } from '../../static/circuit/js/core/netlist.js';
import { solve } from '../../static/circuit/js/core/solver.js';
import { touches, joinPart } from '../../static/circuit/js/core/splice.js';
import { indexCircuit } from '../../static/circuit/js/views/schematic.js';

const at = (x, y, rot = 0) => ({ layout: { x, y, rot } });

/** 10 V supply; its + runs along a wire at y = 0 from J1 (x 0) to J2 (x 200), then R9 (1 kΩ) back to −. */
function board() {
  const c = createCircuit();
  addComponent(c, registry, 'vsource', { V: 10, r: 0, ilimit: null }, at(-100, 40));
  addComponent(c, registry, 'junction', {}, at(0, 0));
  addComponent(c, registry, 'junction', {}, at(200, 0));
  addComponent(c, registry, 'resistor', { R: 1000 }, { id: 'R9', ...at(240, 40, 1) });
  addWire(c, 'V1.p', 'J1.j', { layout: { bend: 'vh' } });
  addWire(c, 'J1.j', 'J2.j');                          // W2: the wire a part gets dropped on
  addWire(c, 'J2.j', 'R9.a', { layout: { bend: 'hv' } });
  addWire(c, 'R9.b', 'V1.n', { layout: { bend: 'vh' } });
  return c;
}

test('both pins on the wire: spliced in series, and current now flows through it', () => {
  const c = board();
  const id = addComponent(c, registry, 'resistor', { R: 1000 }, at(100, 0));   // pins at x 60 and x 140
  assert.equal(solve(c).components[id].i, 0, 'lying on the wire, it carries nothing');
  const done = joinPart(c, id);
  assert.deepEqual(done.map((d) => d.kind), ['splice']);
  const r = solve(c);
  close(r.components[id].i, 10 / 2000, 1e-12);          // in series with R9: 10 V ÷ 2 kΩ
  // the wire between the pins is gone; the two halves follow the old path
  const ix = indexCircuit(c);
  const routes = c.wires.filter((w) => w.a === `${id}.b` || w.b === `${id}.a`).map((w) => ix.route(w));
  assert.deepEqual(routes.flat().map((p) => p[1]), [0, 0, 0, 0], 'both halves stay on y = 0');
});

test('a part whose bottom pin also lands on the return wire tees into both', () => {
  const c = board();
  const id = addComponent(c, registry, 'resistor', { R: 1000 }, at(100, 40, 1));    // pins at (100, 0) and (100, 80)
  assert.deepEqual(joinPart(c, id).map((d) => d.kind), ['tee', 'tee']);
  close(solve(c).components[id].i, 0.01, 1e-12, 'straight across the supply: 10 V ÷ 1 kΩ');
});

test('one pin on the wire: teed in, the wire still runs through', () => {
  const c = board();
  const id = addComponent(c, registry, 'resistor', { R: 1000 }, at(100, -40, 3));  // pin a at (100, 0), b up at (100, −80)
  const done = joinPart(c, id);
  assert.deepEqual(done.map((d) => d.kind), ['tee']);
  addWire(c, `${id}.b`, 'V1.n');                         // its other end back to the supply's −
  const r = solve(c);
  close(r.components[id].i, 0.01, 1e-12, 'its top end is on the 10 V wire: 10 V ÷ 1 kΩ');
  close(r.components.R9.i, 0.01, 1e-12, 'and R9 still gets fed through the tee');
});

test('a pin dropped on another pin is linked to it', () => {
  const c = board();
  const id = addComponent(c, registry, 'resistor', { R: 1000 }, at(240, 120, 1));   // pin a lands on R9.b (240, 80)
  const t = touches(c, id);
  assert.deepEqual(t.map((x) => [x.pin, x.kind, x.to]), [['a', 'pin', 'R9.b']]);
  joinPart(c, id);
  assert.ok(c.wires.some((w) => w.a === `${id}.a` && w.b === 'R9.b'));
});

test('nothing under it, or already wired: nothing changes', () => {
  const c = board();
  const id = addComponent(c, registry, 'resistor', { R: 1000 }, at(100, 40));       // pins at y 40: off the wire
  assert.deepEqual(touches(c, id), []);
  const n = c.wires.length;
  assert.deepEqual(joinPart(c, id), []);
  assert.equal(c.wires.length, n);
  assert.deepEqual(touches(c, 'R9'), [], 'R9’s pins are wired already');
});
