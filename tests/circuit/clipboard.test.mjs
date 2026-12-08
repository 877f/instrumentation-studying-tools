/* Copy and paste one part: the copy keeps its values, gets a name unique across every level, and a
   pasted Req block brings its whole inside (renamed) with it. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { close, registry } from './helpers.mjs';
import { createCircuit, addComponent, addWire, emptyInner } from '../../static/circuit/js/core/netlist.js';
import { solve } from '../../static/circuit/js/core/solver.js';
import { equivalentR, isSolved, scopeAt } from '../../static/circuit/js/core/blocks.js';
import { copyPart, pastePart } from '../../static/circuit/js/core/clipboard.js';

const at = (x, y, rot = 0) => ({ x, y, rot });

/** 10 V across R1 (1 kΩ) in series with Req1 (R2 ∥ R3, 2.2 kΩ each), and a spare R4. */
function board() {
  const c = createCircuit();
  addComponent(c, registry, 'vsource', { V: 10, r: 0, ilimit: null }, { layout: at(0, 0) });
  addComponent(c, registry, 'resistor', { R: 1000, Pmax: 0.5 }, { id: 'R1', layout: at(100, 0, 1) });
  const inner = emptyInner();
  for (const id of ['R2', 'R3']) {
    addComponent(inner, registry, 'resistor', { R: 2200 }, { id, layout: at(180, 120) });
    addWire(inner, 'A.j', `${id}.a`);
    addWire(inner, `${id}.b`, 'B.j');
  }
  addComponent(c, registry, 'reqblock', {}, { id: 'Req1', inner, check: { R: 1100 }, layout: at(200, 0) });
  addComponent(c, registry, 'resistor', { R: 470 }, { id: 'R4', layout: at(300, 100) });
  addWire(c, 'V1.p', 'R1.a');
  addWire(c, 'R1.b', 'Req1.a');
  addWire(c, 'Req1.b', 'V1.n');
  return c;
}

test('a copied resistor keeps its values and rotation, gets the next free name, and lands unwired', () => {
  const c = board();
  const clip = copyPart(c, 'R1');
  const id = pastePart(c, c, clip, at(400, 200, 1));
  assert.equal(id, 'R5');
  const p = c.components.find((x) => x.id === id);
  assert.deepEqual(p.params, { R: 1000, Pmax: 0.5 });
  assert.deepEqual(p.layout, { x: 400, y: 200, rot: 1 });
  assert.ok(!c.wires.some((w) => w.a.startsWith('R5.') || w.b.startsWith('R5.')));
  close(solve(c).components.R1.i, 10 / 2100);          // the original circuit is untouched
});

test('the copy is detached: changing it leaves the original alone', () => {
  const c = board();
  const clip = copyPart(c, 'R1');
  const id = pastePart(c, c, clip, at(0, 300));
  c.components.find((x) => x.id === id).params.R = 47;
  assert.equal(c.components.find((x) => x.id === 'R1').params.R, 1000);
  assert.equal(clip.params.R, 1000, 'the clipboard still holds what was copied, for the next paste');
});

test('cut and paste gives the part its own name back', () => {
  const c = board();
  const clip = copyPart(c, 'R1');
  c.components = c.components.filter((x) => x.id !== 'R1');
  assert.equal(pastePart(c, c, clip, at(0, 0)), 'R1');
  assert.equal(pastePart(c, c, clip, at(0, 0)), 'R5', 'pasting again makes a new one');
});

test('a pasted Req block brings its inside, renamed so every name is unique across levels', () => {
  const c = board();
  const id = pastePart(c, c, copyPart(c, 'Req1'), at(200, 200));
  assert.equal(id, 'Req2');
  const all = [];
  (function walk(s) { for (const x of s.components) { all.push(x.id); if (x.inner) walk(x.inner); } })(c);
  const named = all.filter((x) => /^R/.test(x));
  assert.equal(new Set(named).size, named.length, `no name twice: ${named}`);
  const inner = scopeAt(c, ['Req2']);
  const rs = inner.components.filter((x) => x.type === 'resistor').map((x) => x.id);
  assert.deepEqual(rs, ['R5', 'R6']);
  // the inside's wires follow the new names, so it's the same circuit
  for (const r of rs) {
    assert.ok(inner.wires.some((w) => w.a === 'A.j' && w.b === `${r}.a`));
    assert.ok(inner.wires.some((w) => w.a === `${r}.b` && w.b === 'B.j'));
  }
  close(equivalentR(inner).R, 1100);
  const block = c.components.find((x) => x.id === 'Req2');
  assert.ok(isSolved(block), 'same inside, same Req: a checked block stays checked');
  // the original's inside is unchanged
  assert.deepEqual(scopeAt(c, ['Req1']).components.filter((x) => x.type === 'resistor').map((x) => x.id), ['R2', 'R3']);
});

test('a block inside a block is renamed too, at any depth', () => {
  const c = board();
  const outer = c.components.find((x) => x.id === 'Req1');
  const nested = emptyInner();
  addComponent(nested, registry, 'resistor', { R: 100 }, { id: 'R7' });
  addWire(nested, 'A.j', 'R7.a');
  addWire(nested, 'R7.b', 'B.j');
  addComponent(outer.inner, registry, 'reqblock', {}, { id: 'Req3', inner: nested });
  assert.equal(pastePart(c, c, copyPart(c, 'Req1'), at(0, 400)), 'Req2');
  const deep = scopeAt(c, ['Req2', 'Req4']);
  assert.ok(deep, 'the nested copy is Req4, inside Req2');
  const r = deep.components.find((x) => x.type === 'resistor');
  assert.equal(r.id, 'R8', 'R2 and R3 became R5 and R6; R7 is taken');
  assert.ok(deep.wires.some((w) => w.a === 'A.j' && w.b === 'R8.a'));
  close(equivalentR(scopeAt(c, ['Req2'])).R, equivalentR(scopeAt(c, ['Req1'])).R);
});

test('a resistor pasted inside a block gets a name unique across the whole circuit', () => {
  const c = board();
  const inner = scopeAt(c, ['Req1']);
  const id = pastePart(c, inner, copyPart(c, 'R1'), at(180, 200));
  assert.equal(id, 'R5');
  assert.ok(inner.components.some((x) => x.id === 'R5'));
});

test('a supply gets a name unique on its own board', () => {
  const c = board();
  assert.equal(pastePart(c, c, copyPart(c, 'V1'), at(-100, 0)), 'V2');
});

test('the load mark stays with the original: one load per circuit', () => {
  const c = board();
  c.components.find((x) => x.id === 'R4').params.load = true;
  const clip = copyPart(c, 'R4');
  assert.equal(clip.params.load, undefined);
  assert.equal(c.components.find((x) => x.id === 'R4').params.load, true);
});

test('ports and junctions are not copied', () => {
  const c = board();
  assert.equal(copyPart(scopeAt(c, ['Req1']), 'A').error, 'port');
  addComponent(c, registry, 'junction', {}, { id: 'J1', layout: at(0, 0) });
  assert.equal(copyPart(c, 'J1').error, 'junction');
  assert.equal(copyPart(c, 'nope').error, 'missing');
});
