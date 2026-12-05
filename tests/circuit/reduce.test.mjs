/* Series-parallel reduction: combine from the far end like the book, then back out to every part. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { builder, solve } from './helpers.mjs';
import { reduceCircuit, comboText, findInTree } from '../../static/circuit/js/core/reduce.js';

const near = (a, b, rel = 1e-9) => assert.ok(Math.abs(a - b) <= rel * Math.max(1, Math.abs(b)), `${a} ≉ ${b}`);

/** Floyd Fig. 6-28: 24 V, R1 12k, tap A, R2 6.2k, tap B, R3 6.2k (bleeder), RL1 100k at A, RL2 100k at B. */
function fig628() {
  const b = builder();
  b.V('top', 'gnd', 24);
  b.R('top', 'A', 12e3);        // R1
  b.R('A', 'B', 6.2e3);         // R2
  b.R('B', 'gnd', 6.2e3);       // R3, the bleeder
  b.R('A', 'gnd', 100e3);       // R4 = RL1
  b.R('B', 'gnd', 100e3);       // R5 = RL2
  return b.circuit;
}

test('Fig. 6-28 reduces in the book’s order, from the far end', () => {
  const r = reduceCircuit(fig628());
  assert.ok(r.ok, r.message);
  assert.deepEqual(r.steps.map((s) => `${s.alias} = ${comboText(s)}`),
    ['Ra = R3 ∥ R5', 'Rb = R2 + Ra', 'Rc = R4 ∥ Rb', 'R_T = R1 + Rc']);
  const Ra = 1 / (1 / 6.2e3 + 1 / 100e3);
  const Rc = 1 / (1 / 100e3 + 1 / (6.2e3 + Ra));
  near(r.RT, 12e3 + Rc);
  near(r.IT, 24 / (12e3 + Rc));
  // every part's V and I agree with the solver
  const s = solve(fig628());
  for (const [id, leaf] of r.leaves) {
    near(leaf.V, Math.abs(s.components[id].v), 1e-6);
    near(leaf.I, Math.abs(s.components[id].i), 1e-6);
  }
});

test('the bench’s series-parallel example: R3 + R4 first, then ∥ R2, then + R1', () => {
  const b = builder();
  b.V('top', 'gnd', 24);
  b.R('top', 'X', 100);
  b.R('X', 'gnd', 300);
  b.R('X', 'Y', 200);
  b.R('Y', 'gnd', 400);
  const r = reduceCircuit(b.circuit);
  assert.deepEqual(r.steps.map((s) => comboText(s)), ['R3 + R4', 'R2 ∥ Ra', 'R1 + Rb']);
  near(r.RT, 100 + 1 / (1 / 300 + 1 / 600));
  near(r.IT, 24 / 300);
  near(r.leaves.get('R1').V, 8);
  near(r.leaves.get('R2').V, 16);
  near(r.leaves.get('R3').I, 16 / 600);
  // the tree: R2's parent is the parallel step
  assert.equal(findInTree(r.root, 'R2').parent.kind, 'parallel');
  assert.equal(findInTree(r.root, 'R1').parent.alias, 'R_T');
});

test('a bridge with no load is series-parallel; with a load across the middle it isn’t', () => {
  const b = builder();
  b.V('top', 'gnd', 10);
  b.R('top', 'A', 1000); b.R('A', 'gnd', 1000); b.R('top', 'B', 1000); b.R('B', 'gnd', 1200);
  const r = reduceCircuit(b.circuit);
  assert.ok(r.ok);
  assert.deepEqual(r.steps.map((s) => comboText(s)), ['R1 + R2', 'R3 + R4', 'Ra ∥ Rb']);
  near(r.RT, 1 / (1 / 2000 + 1 / 2200));
  b.R('A', 'B', 1000);
  const r2 = reduceCircuit(b.circuit);
  assert.equal(r2.ok, false);
  assert.equal(r2.reason, 'not-series-parallel');
  assert.match(r2.message, /Thevenin/);
});

test('parts that carry no current: shorted by a jumper, or hanging off one end', () => {
  const b = builder();
  b.V('top', 'gnd', 12);
  b.R('top', 'X', 1000);
  b.R('X', 'gnd', 2000);
  b.R('X', 'loose', 470);        // R3: one end goes nowhere
  b.R('X', 'X2', 330);           // R4: jumpered out below
  const c = b.circuit;
  c.wires.push({ id: 'Wj', a: 'X', b: 'X2', cut: false });
  const r = reduceCircuit(c);
  assert.ok(r.ok, r.message);
  near(r.RT, 3000);
  for (const id of ['R3', 'R4']) assert.deepEqual([r.leaves.get(id).V, r.leaves.get(id).I, r.leaves.get(id).idle], [0, 0, true], id);
});

test('three in parallel combine in one step; a supply with internal resistance', () => {
  const b = builder();
  b.V('top', 'gnd', 12, { r: 1 });
  b.R('top', 'X', 99);
  b.R('X', 'gnd', 300); b.R('X', 'gnd', 300); b.R('X', 'gnd', 300);
  const r = reduceCircuit(b.circuit);
  assert.deepEqual(r.steps.map((s) => comboText(s)), ['R2 ∥ R3 ∥ R4', 'R1 + Ra']);
  near(r.RT, 199);
  near(r.IT, 12 / 200);
  const s = solve(b.circuit);
  for (const [id, leaf] of r.leaves) near(leaf.I, Math.abs(s.components[id].i), 1e-6);
});

test('what it refuses', () => {
  const none = builder(); none.R('a', 'b', 100);
  assert.equal(reduceCircuit(none.circuit).reason, 'no-source');
  const two = builder(); two.V('a', 'gnd', 5); two.V('b', 'gnd', 9); two.R('a', 'b', 100);
  assert.equal(reduceCircuit(two.circuit).reason, 'many-sources');
  const open = builder(); open.V('a', 'gnd', 5); open.R('a', 'b', 100);
  assert.equal(reduceCircuit(open.circuit).reason, 'open');
});

test('random ladders agree with the solver', () => {
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let n = 0; n < 200; n++) {
    const b = builder();
    b.V('n0', 'gnd', 1 + Math.round(rnd() * 40));
    const k = 1 + Math.floor(rnd() * 4);
    for (let i = 0; i < k; i++) {
      b.R(`n${i}`, `n${i + 1}`, 100 + Math.round(rnd() * 10000));
      b.R(`n${i + 1}`, 'gnd', 100 + Math.round(rnd() * 10000));
      if (rnd() < 0.3) b.R(`n${i + 1}`, 'gnd', 100 + Math.round(rnd() * 10000));
    }
    const r = reduceCircuit(b.circuit);
    assert.ok(r.ok, r.message);
    const s = solve(b.circuit);
    near(r.IT, Math.abs(s.components.V1.i), 1e-6);
    for (const [id, leaf] of r.leaves) {
      near(leaf.V, Math.abs(s.components[id].v), 1e-6);
      near(leaf.I, Math.abs(s.components[id].i), 1e-6);
    }
  }
});
