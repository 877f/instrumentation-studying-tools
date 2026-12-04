/* Board labels never overlap: blocks that would cover another label or a part move, with a leader
   back to their part when they end up away from it. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registry } from './helpers.mjs';
import { createCircuit, addComponent, addWire } from '../../static/circuit/js/core/netlist.js';
import { solve } from '../../static/circuit/js/core/solver.js';
import { textBox, groupLines, placeLabels, overlaps, boxGap, segHitsBox, segsCross } from '../../static/circuit/js/views/labels.js';
import { layoutLabels, indexCircuit, partBox, renderBoard } from '../../static/circuit/js/views/schematic.js';

const box = (x0, y0, x1, y1) => ({ x0, y0, x1, y1 });
const moved = (b, s) => box(b.x0 + s.dx, b.y0 + s.dy, b.x1 + s.dx, b.y1 + s.dy);

test('a text line is sized from its characters and anchored like SVG text', () => {
  const t = { x: 100, y: 50, runs: [{ text: '1.00 kΩ', font: 'val' }] };     // 7 mono characters at 7.5 px
  assert.deepEqual([textBox({ ...t, anchor: 'start' }).x0, textBox({ ...t, anchor: 'start' }).x1], [100, 152.5]);
  assert.equal(textBox({ ...t, anchor: 'middle' }).x0, 100 - 52.5 / 2);
  assert.equal(textBox({ ...t, anchor: 'end' }).x1, 100);
  const b = textBox({ ...t, anchor: 'start' });
  assert.ok(b.y0 < 50 && b.y1 > 50, 'the box spans the baseline');
  assert.ok(textBox({ x: 0, y: 0, anchor: 'start', runs: [{ text: '5 µA', font: 'vals' }] }).y1
    > textBox({ x: 0, y: 0, anchor: 'start', runs: [{ text: '5 mA', font: 'vals' }] }).y1, 'µ hangs below the line, so it gets more room');
  // dx between runs counts
  assert.equal(textBox({ x: 0, y: 0, anchor: 'start', runs: [{ text: 'R1', font: 'name' }, { text: '1 kΩ', font: 'val13', dx: 9 }] }).x1, 14 + 9 + 4 * 7.8);
});

test('lines that touch group into one block; lines on opposite sides of a part stay separate', () => {
  const line = (y, anchor = 'start') => ({ x: 0, y, anchor, runs: [{ text: 'R1 1 kΩ', font: 'vals' }] });
  assert.equal(groupLines([line(-15), line(5), line(23)]).length, 1, 'a vertical part’s stacked name, current and drop');
  const g = groupLines([line(-22, 'middle'), line(26, 'middle'), line(41, 'middle')]);
  assert.equal(g.length, 2, 'name above, current and drop below');
  assert.deepEqual(g.map((x) => x.lines.length).sort(), [1, 2]);
  assert.equal(g.find((x) => x.lines.length === 2).boxes.length, 2, 'each line keeps its own box');
});

test('geometry helpers', () => {
  assert.ok(overlaps(box(0, 0, 10, 10), box(9, 9, 20, 20)));
  assert.ok(!overlaps(box(0, 0, 10, 10), box(12, 0, 20, 10)));
  assert.ok(overlaps(box(0, 0, 10, 10), box(12, 0, 20, 10), 3), 'padding');
  assert.equal(boxGap(box(0, 0, 10, 10), box(13, 14, 20, 20)), 5);
  assert.equal(boxGap(box(0, 0, 10, 10), box(5, 5, 20, 20)), 0);
  assert.ok(segHitsBox([-5, 5, 15, 5], box(0, 0, 10, 10)));
  assert.ok(!segHitsBox([-5, 15, 15, 15], box(0, 0, 10, 10)));
  assert.ok(segHitsBox([2, 2, 3, 3], box(0, 0, 10, 10)), 'inside counts');
  assert.ok(segsCross([0, 0, 10, 10], [0, 10, 10, 0]));
  assert.ok(!segsCross([0, 0, 10, 0], [0, 5, 10, 5]));
});

test('blocks that are already clear stay exactly where they are', () => {
  const blocks = [
    { box: box(0, 0, 40, 12), owner: box(0, 20, 40, 40), part: 'R1' },
    { box: box(100, 0, 140, 12), owner: box(100, 20, 140, 40), part: 'R2' },
  ];
  const obstacles = blocks.map((b) => ({ box: b.owner, part: b.part }));
  assert.deepEqual(placeLabels(blocks, obstacles), [{ dx: 0, dy: 0, leader: null }, { dx: 0, dy: 0, leader: null }]);
});

test('two labels on the same spot: the earlier part keeps it, the later one moves clear', () => {
  const blocks = [
    { box: box(0, 0, 60, 12), owner: box(0, 20, 60, 50), part: 'R1' },
    { box: box(10, 4, 70, 16), owner: box(10, 24, 70, 54), part: 'R2' },
  ];
  const [a, b] = placeLabels(blocks, blocks.map((k) => ({ box: k.owner, part: k.part })));
  assert.deepEqual(a, { dx: 0, dy: 0, leader: null });
  assert.ok(b.dx || b.dy, 'R2’s label moved');
  assert.ok(!overlaps(moved(blocks[1].box, b), blocks[0].box, 3), 'and no longer overlaps');
  for (const k of blocks) assert.ok(!overlaps(moved(blocks[1].box, b), k.owner), 'or sits on a part');
});

test('a label over another part moves; over its own part where it’s normally drawn it stays', () => {
  const own = { box: box(0, 0, 40, 12), owner: box(0, 5, 40, 30), part: 'S1' };     // a switch's name grazes its own outline
  assert.deepEqual(placeLabels([own], [{ box: own.owner, part: 'S1' }])[0], { dx: 0, dy: 0, leader: null });
  const other = { box: box(0, 0, 40, 12), owner: box(0, 40, 40, 60), part: 'R1' };
  const [s] = placeLabels([other], [{ box: other.owner, part: 'R1' }, { box: box(-5, -5, 30, 8), part: 'V1' }]);
  assert.ok(s.dx || s.dy);
  assert.ok(!overlaps(moved(other.box, s), box(-5, -5, 30, 8), 3));
});

test('boxed in on every side, a label goes further out with a leader whose arrow ends on its part', () => {
  // R1 (owner) sits in the middle of a ring of other parts; its label starts on top of one of them
  const owner = box(0, 0, 60, 28);
  const walls = [];
  for (let x = -120; x <= 180; x += 30) for (let y = -90; y <= 120; y += 30) {
    const b = box(x, y, x + 26, y + 26);
    if (!overlaps(b, box(-2, -2, 62, 30))) walls.push({ box: b, part: `X${x},${y}` });
  }
  const block = { box: box(5, -40, 55, -28), owner, part: 'R1' };
  const [s] = placeLabels([block], [{ box: owner, part: 'R1' }, ...walls]);
  const b = moved(block.box, s);
  for (const w of walls) assert.ok(!overlaps(b, w.box), 'clear of every part');
  assert.ok(s.leader, 'a leader back to R1');
  const [x0, y0, x1, y1] = s.leader;
  assert.ok(x0 >= b.x0 - 1e-9 && x0 <= b.x1 + 1e-9 && y0 >= b.y0 - 1e-9 && y0 <= b.y1 + 1e-9, 'starts on the label');
  assert.ok(x1 >= owner.x0 && x1 <= owner.x1 && y1 >= owner.y0 && y1 <= owner.y1, 'ends on R1');
});

/** The bridge from the bench's examples with a fifth resistor across the middle, values on. */
function bridgeWithR5() {
  const c = createCircuit();
  const at = (x, y, rot = 0) => ({ layout: { x, y, rot } });
  addComponent(c, registry, 'vsource', { V: 10, r: 0, ilimit: null }, at(80, 200));
  for (const [x, y, R] of [[240, 140, 1000], [240, 260, 1000], [400, 140, 1000], [400, 260, 1200]]) {
    addComponent(c, registry, 'resistor', { R, Pmax: 0.25 }, at(x, y, 1));
  }
  addComponent(c, registry, 'junction', {}, at(240, 200));
  addComponent(c, registry, 'junction', {}, at(400, 200));
  addComponent(c, registry, 'ground', {}, at(80, 360));
  addComponent(c, registry, 'resistor', { R: 1000, Pmax: 0.25 }, { id: 'R5', ...at(320, 200) });
  const w = (a, b, bend) => addWire(c, a, b, bend ? { layout: { bend } } : {});
  w('V1.p', 'R1.a', 'vh'); w('R1.a', 'R3.a'); w('R1.b', 'J1.j'); w('J1.j', 'R2.a'); w('R3.b', 'J2.j'); w('J2.j', 'R4.a');
  w('R2.b', 'V1.n', 'hv'); w('R4.b', 'R2.b'); w('GND1.g', 'V1.n'); w('J1.j', 'R5.a'); w('R5.b', 'J2.j');
  return c;
}

function boardLabels(c, withValues) {
  const result = solve(c);
  const values = new Map();
  for (const k of c.components) if (k.type === 'resistor') values.set(k.id, { v: result.components[k.id].v, i: result.components[k.id].i });
  const parts = c.components.filter((k) => k.type !== 'junction').map((k) => ({ c: k, o: { vals: withValues ? values.get(k.id) : undefined } }));
  return { result, values, placed: layoutLabels(parts, c, indexCircuit(c), {}) };
}

test('bridge + R5 with values on: no label covers another label or another part', () => {
  const c = bridgeWithR5();
  const { placed } = boardLabels(c, true);
  const lines = [];
  for (const [id, blocks] of placed) for (const b of blocks) for (const t of b.lines) lines.push({ id, b: moved(textBox(t), b) });
  for (let i = 0; i < lines.length; i++) {
    for (let j = i + 1; j < lines.length; j++) {
      if (lines[i].id !== lines[j].id) assert.ok(!overlaps(lines[i].b, lines[j].b), `${lines[i].id} and ${lines[j].id} labels overlap`);
    }
    for (const k of c.components) {
      if (k.type !== 'junction' && k.id !== lines[i].id) assert.ok(!overlaps(lines[i].b, partBox(k)), `${lines[i].id}'s label covers ${k.id}`);
    }
  }
  // R1–R4 were there first and keep their labels where they always were
  for (const id of ['R1', 'R2', 'R3', 'R4', 'V1']) for (const b of placed.get(id)) assert.deepEqual([b.dx, b.dy, b.leader], [0, 0, null], id);
  // R5's current and drop had nowhere nearby to go, so they moved out with a leader
  const r5 = placed.get('R5');
  assert.ok(r5.some((b) => b.leader), 'a leader to R5');
  const lead = r5.find((b) => b.leader).leader;
  const own = partBox(c.components.find((k) => k.id === 'R5'));
  assert.ok(lead[2] >= own.x0 && lead[2] <= own.x1 && lead[3] >= own.y0 && lead[3] <= own.y1, 'the arrow ends on R5');
});

test('without the overlap, nothing moves (the bridge as it ships)', () => {
  const c = bridgeWithR5();
  c.components = c.components.filter((k) => k.id !== 'R5');
  c.wires = c.wires.filter((w) => !w.a.startsWith('R5') && !w.b.startsWith('R5'));
  for (const v of [false, true]) {
    for (const [id, blocks] of boardLabels(c, v).placed) for (const b of blocks) assert.deepEqual([b.dx, b.dy, b.leader], [0, 0, null], `${id} (values ${v})`);
  }
});

test('the board SVG draws the moved block offset with a leader and arrow', () => {
  const c = bridgeWithR5();
  const { result, values } = boardLabels(c, true);
  const svg = renderBoard({ circuit: c, result, values, overlay: true });
  assert.match(svg, /<g class="lbl-moved" transform="translate\(-?[\d.]+ -?[\d.]+\)">/);
  assert.match(svg, /<path class="leader-line" d="M[\d. -]+L[\d. -]+"\/><path class="leader-tip"/);
  // the supply's current label is drawn with the supply now (it used to be a separate overlay)
  assert.match(svg, /data-id="V1">[\s\S]*?<text class="amp"[^>]*>↑ [\d.]+ mA<\/text>/);
  // and without values nothing needs to move
  assert.doesNotMatch(renderBoard({ circuit: c, result }), /lbl-moved/);
});
