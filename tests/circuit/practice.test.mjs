/* Practice for the final: the table, the marking, "Check my work", and the circuits it deals out. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { practiceSheet, gradeCell, checkWork, hintFor, gradeAll, unitOf } from '../../static/circuit/js/core/practice.js';
import { bleederCircuit, bridgeCircuit, BOOK_BLEEDER, randomSpec, practiceCircuit, SP_SHAPE_NAMES, seriesParallelCircuit, addTap, removeTap, toggleLoad }
  from '../../static/circuit/js/core/practice-circuits.js';
import { reduceCircuit, comboText } from '../../static/circuit/js/core/reduce.js';
import { partBox } from '../../static/circuit/js/views/schematic.js';
import { overlaps } from '../../static/circuit/js/views/labels.js';
import { formatEng } from '../../static/circuit/js/core/units.js';

const near = (a, b, rel = 1e-6) => assert.ok(Math.abs(a - b) <= rel * Math.max(1e-12, Math.abs(b)), `${a} ≉ ${b}`);

/* Fig. 6-28 by hand */
const Ra = 1 / (1 / 6.2e3 + 1 / 100e3);
const Rc = 1 / (1 / 100e3 + 1 / (6.2e3 + Ra));
const RT = 12e3 + Rc, IT = 24 / RT;
const VA = 24 - IT * 12e3, IRL1 = VA / 100e3, I2 = IT - IRL1, VB = VA - I2 * 6.2e3;
const HAND = { 'R1:V': IT * 12e3, 'R1:I': IT, 'R2:V': I2 * 6.2e3, 'R2:I': I2, 'R3:V': VB, 'R3:I': VB / 6.2e3,
  'RL1:V': VA, 'RL1:I': IRL1, 'RL2:V': VB, 'RL2:I': VB / 100e3, RT, IT, 'V:A': VA, 'V:B': VB };

test('the book’s loaded divider (Fig. 6-28): the table and every answer', () => {
  const { circuit, roles } = bleederCircuit(BOOK_BLEEDER);
  const sh = practiceSheet(circuit, { kind: 'bleeder', roles });
  assert.ok(sh.ok, sh.message);
  assert.deepEqual(sh.parts.map((p) => `${p.id}${p.role ? ` ${p.role}` : ''}`), ['R1', 'R2', 'R3 bleeder', 'RL1 load', 'RL2 load']);
  assert.deepEqual(sh.totals.map((r) => r.key), ['RT', 'IT']);
  assert.deepEqual(sh.nodes.map((r) => r.label), ['V_A', 'V_B']);
  assert.deepEqual([...sh.answers.keys()].sort(), Object.keys(HAND).sort());
  for (const [k, v] of Object.entries(HAND)) near(sh.answers.get(k).value, v);
  // the book's rounded answers
  assert.equal(formatEng(VA, 'V'), '11.3 V');
  assert.equal(formatEng(VB, 'V'), '5.50 V');
  assert.equal(formatEng(IT, 'A'), '1.06 mA');
  assert.equal(formatEng(VB / 6.2e3, 'A'), '887 µA');       // the bleeder current
  // it reduces in the book's order
  assert.deepEqual(reduceCircuit(circuit).steps.map(comboText), ['R3 ∥ RL2', 'R2 + Ra', 'RL1 ∥ Rb', 'R1 + Rc']);
});

test('marking one answer', () => {
  const row = { unit: 'A', value: 0.00105520 };
  assert.equal(gradeCell('', row).state, 'empty');
  assert.equal(gradeCell('1.06 mA', row).state, 'right');
  assert.equal(gradeCell('1.0552m', row).state, 'right');
  assert.equal(gradeCell('0.001055', row).state, 'right');
  assert.equal(gradeCell('1.08 mA', row).state, 'close');
  assert.match(gradeCell('1.06 A', row).msg, /prefix/);
  assert.equal(gradeCell('1.06 mV', row).state, 'unit');
  assert.match(gradeCell('1.06 mV', row).msg, /volts.*amps/);
  assert.equal(gradeCell('lots', row).state, 'unreadable');
  assert.equal(gradeCell('2 mA', row).state, 'wrong');
  assert.equal(gradeCell('-1.06m', row).state, 'right', 'a magnitude: the sign of a current through a part doesn’t matter');
  const out = { unit: 'V', value: -1.2, signed: true, note: 'V_A − V_B' };
  assert.equal(gradeCell('-1.2', out).state, 'right');
  assert.match(gradeCell('1.2', out).msg, /wrong sign.*V_A − V_B/);
  assert.equal(gradeCell('0', { unit: 'A', value: 1e-17 }).state, 'right', 'no current');
  assert.equal(unitOf('4.7 kΩ'), 'Ω'); assert.equal(unitOf('3 mA'), 'A'); assert.equal(unitOf('12 volts'), 'V'); assert.equal(unitOf('12m'), null);
});

test('hints are words only and point at the right relationship', () => {
  const { circuit, roles } = bleederCircuit(BOOK_BLEEDER);
  const sh = practiceSheet(circuit, { kind: 'bleeder', roles });
  assert.match(hintFor('R1:I', sh), /total current/);
  assert.match(hintFor('R2:I', sh), /R2 is in series with R3 ∥ RL2/);
  assert.match(hintFor('R3:V', sh), /across the same two points as RL2/);
  assert.match(hintFor('RL1:V', sh), /across the same two points as R2 \+ \(R3 ∥ RL2\)/);
  for (const k of sh.answers.keys()) assert.doesNotMatch(hintFor(k, sh), /[=×÷]/, `${k}: no formula symbols`);
});

const entries = (sh, f = (k, v) => formatEng(v, sh.answers.get(k).unit, 4)) => Object.fromEntries([...sh.answers].map(([k, r]) => [k, f(k, r.value)]));

test('check my work: right numbers agree; a slip shows up as Ohm, KCL or KVL without giving answers', () => {
  const { circuit, roles } = bleederCircuit(BOOK_BLEEDER);
  const sh = practiceSheet(circuit, { kind: 'bleeder', roles });
  const good = entries(sh);
  const ok = checkWork(sh, good);
  assert.equal(ok.length, 1);
  assert.equal(ok[0].level, 'ok');
  assert.match(ok[0].text, /Ohm's law on 5 parts.*currents at 4 points.*loops/);

  // R2's voltage wrong (its current right): Ohm's law on R2 and a KVL loop through R2 both complain
  const v = checkWork(sh, { ...good, 'R2:V': '7.1' });
  assert.ok(v.some((m) => /^R2: your voltage and current give/.test(m.text)));
  assert.ok(v.some((m) => /loop through .*R2|R2.*across the same two points/.test(m.text)));
  // RL1's current wrong (and its V to match): KCL at A
  const i = checkWork(sh, { ...good, 'RL1:I': '0.2m', 'RL1:V': '20' });
  assert.ok(i.some((m) => /^At point A: .* flows in \(R1\) but .* flows out \(R2 \+ RL1\)/.test(m.text)), JSON.stringify(i));
  // R3 and RL2 are in parallel: mismatched voltages are named that way
  const p = checkWork(sh, { 'R3:V': '5.5', 'RL2:V': '4.4' });
  assert.ok(p.some((m) => /R3 and RL2 are across the same two points/.test(m.text) || /RL2 and R3 are across/.test(m.text)), JSON.stringify(p));
  // nothing typed
  assert.equal(checkWork(sh, {})[0].level, 'none');
  // messages never contain the true answers
  for (const m of [...v, ...i]) for (const [k, r] of sh.answers) {
    if (good[k] !== undefined && !['R2:V', 'RL1:I', 'RL1:V'].includes(k)) continue;
    assert.ok(!m.text.includes(formatEng(r.value, r.unit)), `${m.text} gives away ${k}`);
  }
});

test('check my work never flags right answers rounded to 3 figures, as shown or as worked on paper', () => {
  // 15 V − 13.5 V (R1) is 1.50 V, but R2 is 1.47 V: both right to 3 figures, so the loop has to allow for it
  const ladder = practiceSheet(seriesParallelCircuit({ shape: 'ladder', V: 15, R: [3900, 470, 3900, 470] }).circuit, { kind: 'sp' });
  assert.equal(checkWork(ladder, entries(ladder, (k, v) => formatEng(v, ladder.answers.get(k).unit))).at(-1).level, 'ok');
  // a slip in a small drop is still caught: R2 at 1.30 V and 2.77 mA (Ohm's law agrees, the loop doesn't)
  const slip = checkWork(ladder, { 'R1:V': '13.5', 'R2:V': '1.30', 'R2:I': '2.77m' });
  assert.ok(slip.some((m) => m.level === 'bad' && /loop through/.test(m.text)), JSON.stringify(slip));

  let seed = 29;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const r3 = (x) => Number(x.toPrecision(3));
  for (const kind of ['sp', 'bleeder', 'bridge']) {
    for (let n = 0; n < 60; n++) {
      const spec = randomSpec(kind, rnd, { taps: 1 + (n % 3), load: n % 2 === 1 });
      const sh = practiceSheet(practiceCircuit(kind, spec).circuit, { kind });
      const shown = checkWork(sh, entries(sh, (k, v) => formatEng(v, sh.answers.get(k).unit)));
      assert.equal(shown.at(-1).level, 'ok', `${kind} ${JSON.stringify(spec)}: ${shown[0].text}`);
      if (!sh.reduce.ok) continue;
      // the book's way with 3 figures at every step: R_T, I_T, then back out through the reduction
      const Rr = (e) => (e.kind === 'leaf' ? e.R : r3(e.kind === 'series' ? e.kids.reduce((s, k) => s + Rr(k), 0) : 1 / e.kids.reduce((s, k) => s + 1 / Rr(k), 0)));
      const paper = { RT: Rr(sh.reduce.root) };
      paper.IT = r3(sh.reduce.source.V / paper.RT);
      const walk = (e, V, I) => {
        if (e.kind === 'leaf') { paper[`${e.id}:V`] = V; paper[`${e.id}:I`] = I; return; }
        for (const k of e.kids) (e.kind === 'series' ? walk(k, r3(I * Rr(k)), I) : walk(k, V, r3(V / Rr(k))));
      };
      walk(sh.reduce.root, sh.reduce.source.V, paper.IT);
      const worked = checkWork(sh, Object.fromEntries(Object.entries(paper).map(([k, v]) => [k, String(v)])));
      assert.equal(worked.at(-1).level, 'ok', `${kind} ${JSON.stringify(spec)} on paper: ${worked[0].text}`);
    }
  }
});

test('the bridge: V_A, V_B and V_out with its sign', () => {
  const { circuit } = bridgeCircuit({ V: 10, arms: [1000, 1000, 1000, 1200] });
  const sh = practiceSheet(circuit, { kind: 'bridge' });
  assert.deepEqual(sh.nodes.map((r) => r.label), ['V_A', 'V_B', 'V_out']);
  near(sh.answers.get('V:A').value, 5);
  near(sh.answers.get('V:B').value, 10 * 1200 / 2200);
  near(sh.answers.get('Vout').value, 5 - 10 * 1200 / 2200);
  assert.equal(gradeCell('-0.4545', sh.answers.get('Vout')).state, 'right');
  assert.equal(checkWork(sh, entries(sh)).at(-1).level, 'ok');
  // with a load across the middle it isn't series-parallel, but the table still works from the solver
  const loaded = practiceSheet(bridgeCircuit({ V: 10, arms: [1000, 1000, 1000, 1200], load: 4700 }).circuit, { kind: 'bridge' });
  assert.ok(loaded.ok);
  assert.equal(loaded.reduce.ok, false);
  assert.ok(loaded.answers.has('RL:I'));
  assert.equal(checkWork(loaded, entries(loaded)).at(-1).level, 'ok');
  assert.match(hintFor('RL:I', loaded), /Thevenin voltage, divided by the Thevenin resistance plus the load/);
});

test('the table follows the board: add a branch and it gets rows', () => {
  const { circuit, roles } = bleederCircuit(BOOK_BLEEDER);
  const before = practiceSheet(circuit, { roles }).answers.size;
  // a third load straight across the supply
  circuit.components.push({ id: 'R9', type: 'resistor', params: { R: 47e3, Pmax: 0.25 }, layout: { x: 800, y: 300, rot: 1 } });
  circuit.wires.push({ id: 'Wx1', a: 'R9.a', b: 'R1.a', cut: false }, { id: 'Wx2', a: 'R9.b', b: 'GND1.g', cut: false });
  const after = practiceSheet(circuit, { roles });
  assert.equal(after.answers.size, before + 2);
  near(after.answers.get('R9:V').value, 24);
});

test('what it refuses', () => {
  const { circuit } = bridgeCircuit({ V: 10, arms: [1000, 1000, 1000, 1000] });
  assert.equal(practiceSheet({ version: 1, components: [], wires: [] }).ok, false);
  const noSupply = { ...circuit, components: circuit.components.filter((c) => c.type !== 'vsource') };
  assert.match(practiceSheet(noSupply).message, /supply|connect|nothing/i);
});

test('every circuit it deals out solves, reduces where it should, and its parts don’t sit on each other', () => {
  let seed = 11;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const shapes = new Set();
  for (const kind of ['sp', 'bleeder', 'bridge']) {
    for (let n = 0; n < 60; n++) {
      const spec = randomSpec(kind, rnd);
      if (kind === 'sp') shapes.add(spec.shape);
      const { circuit, roles } = practiceCircuit(kind, spec);
      const sh = practiceSheet(circuit, { kind, roles });
      assert.ok(sh.ok, `${kind}: ${sh.message}`);
      assert.ok(sh.reduce.ok, `${kind} ${spec.shape || ''}: ${sh.reduce.message}`);
      near(sh.reduce.RT, sh.answers.get('RT').value);
      for (const [id, leaf] of sh.reduce.leaves) {
        near(leaf.V, sh.answers.get(`${id}:V`).value, 1e-6);
        near(leaf.I, sh.answers.get(`${id}:I`).value, 1e-6);
      }
      assert.equal(checkWork(sh, entries(sh)).at(-1).level, 'ok', `${kind} ${JSON.stringify(spec)}`);
      const boxes = circuit.components.filter((c) => c.type !== 'junction').map((c) => [c.id, partBox(c)]);
      for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
        assert.ok(!overlaps(boxes[i][1], boxes[j][1]), `${kind}: ${boxes[i][0]} sits on ${boxes[j][0]}`);
      }
    }
  }
  assert.equal(shapes.size, SP_SHAPE_NAMES.length, 'every series-parallel shape comes up');
  // each shape's reduction reads like the book
  const order = Object.fromEntries(SP_SHAPE_NAMES.map((shape) => [shape,
    reduceCircuit(seriesParallelCircuit({ shape, V: 12, R: [100, 200, 300, 400, 500] }).circuit).steps.map(comboText)]));
  assert.deepEqual(order, {
    ladder: ['R3 + R4', 'R2 ∥ Ra', 'R1 + Rb'],
    sandwich: ['R2 ∥ R3', 'Ra + R4', 'R1 + Rb'],
    triple: ['R2 ∥ R3 ∥ R4', 'R1 + Ra'],
    pairs: ['R1 ∥ R2', 'R3 ∥ R4', 'Ra + Rb'],
    ladder5: ['R4 ∥ R5', 'R3 + Ra', 'R2 ∥ Rb', 'R1 + Rc'],
  });
});

test('gradeAll marks every typed cell and adds a hint to the wrong ones', () => {
  const { circuit, roles } = bleederCircuit(BOOK_BLEEDER);
  const sh = practiceSheet(circuit, { kind: 'bleeder', roles });
  const marks = gradeAll(sh, { 'R1:I': '1.06m', 'R2:I': '1.06m', 'V:A': '' });
  assert.deepEqual(Object.keys(marks).sort(), ['R1:I', 'R2:I']);
  assert.equal(marks['R1:I'].state, 'right');
  assert.equal(marks['R2:I'].state, 'wrong');
  assert.match(marks['R2:I'].hint, /in series with R3 ∥ RL2/);
});

test('the card: one row per resistor, marks, shown answers, and the chooser', async () => {
  const { practicePanel, practiceChooser, given } = await import('../../static/circuit/js/views/practice.js');
  const { circuit, roles } = bleederCircuit(BOOK_BLEEDER);
  const sh = practiceSheet(circuit, { kind: 'bleeder', roles });
  const P = { kind: 'bleeder', spec: { ...BOOK_BLEEDER, book: true }, entries: { 'R1:I': '1.06m', 'R2:I': '1.06m' }, marks: {}, work: null, shown: false, peek: false };
  P.marks = gradeAll(sh, P.entries);
  P.hintKey = 'R2:I';
  const html = practicePanel(sh, P);
  assert.equal((html.match(/<tr><th scope="row">/g) || []).length, 5);
  assert.match(html, /Book example · Fig\. 6-28/);
  assert.match(html, /Supply 24 V\./);
  assert.match(html, /<b>R3<\/b><small>6\.2 kΩ · bleeder<\/small>/);
  assert.match(html, /class="pcell right"><input class="pt-in" data-pkey="R1:I" value="1\.06m"/);
  assert.match(html, /class="pcell wrong">/);
  assert.match(html, /<b>1 of 14<\/b> right · 12 still blank/);
  assert.match(html, /class="phint"><b>I of R2<\/b>[\s\S]*in series with R3 ∥ RL2/);
  assert.match(html, /V<sub>A<\/sub>/);
  assert.doesNotMatch(html, /class="pans"/, 'answers stay hidden until Show answers');
  assert.match(practicePanel(sh, { ...P, shown: true }), /<small class="pans">1\.06 mA<\/small>/);
  assert.match(practicePanel(sh, P), /data-act="practice-peek">Let me measure/);
  const ch = practiceChooser({ bookDone: false, boardEmpty: true });
  assert.match(ch, /Fig\. 6-28/);
  assert.match(ch, /data-practice-kind="board" disabled/);
  assert.equal(given(24, 'V'), '24 V');
  assert.equal(given(6200, 'Ω'), '6.2 kΩ');
  assert.equal(given(0.00105, 'A'), '1.05 mA');
});

test('lettered points are drawn on the board and other labels keep clear of them', async () => {
  const { renderBoard, nameBox, layoutLabels, indexCircuit } = await import('../../static/circuit/js/views/schematic.js');
  const { circuit } = bleederCircuit(BOOK_BLEEDER);
  const svg = renderBoard({ circuit });
  assert.match(svg, /<text class="node-name" x="272" y="211" text-anchor="end">A<\/text>/);
  assert.match(svg, /<text class="node-name"[^>]*>B<\/text>/);
  const b = nameBox(280, 220, 'A');
  assert.ok(b.x1 < 280 && b.y1 < 220, 'up and to the left of the dot');
  const parts = circuit.components.filter((c) => c.type !== 'junction').map((c) => ({ c, o: { vals: { v: 12.345, i: 0.0012345 } } }));
  const placed = layoutLabels(parts, circuit, indexCircuit(circuit), {});
  const { textBox } = await import('../../static/circuit/js/views/labels.js');
  for (const [id, blocks] of placed) for (const k of blocks) for (const t of k.lines) {
    const tb = textBox(t), m = { x0: tb.x0 + k.dx, y0: tb.y0 + k.dy, x1: tb.x1 + k.dx, y1: tb.y1 + k.dy };
    for (const j of circuit.components.filter((c) => c.params.name)) {
      assert.ok(!overlaps(m, nameBox(j.layout.x, j.layout.y, j.params.name)), `${id}'s label covers point ${j.params.name}`);
    }
  }
});

test('a bridge with a load: V_th and R_th with the load taken out, and the load current', () => {
  const [R1, R2, R3, R4, RL, V] = [1000, 2200, 1500, 1000, 4700, 12];
  const { circuit, roles } = bridgeCircuit({ V, arms: [R1, R2, R3, R4], load: RL });
  assert.deepEqual(roles, { RL: 'load' });
  const sh = practiceSheet(circuit, { kind: 'bridge' });
  assert.equal(sh.load, 'RL');
  const Vth = V * (R2 / (R1 + R2) - R4 / (R3 + R4));
  const Rth = (R1 * R2) / (R1 + R2) + (R3 * R4) / (R3 + R4);
  assert.deepEqual(sh.thev.map((r) => r.label), ['V_th', 'R_th']);
  near(sh.answers.get('Vth').value, Vth);
  near(sh.answers.get('Rth').value, Rth);
  near(sh.answers.get('RL:I').value, Math.abs(Vth) / (Rth + RL));
  // with the load in, V_A drops by I_L × (R1 ∥ R2) from its open value, and V_B rises by I_L × (R3 ∥ R4)
  const IL = Vth / (Rth + RL);
  near(sh.answers.get('V:A').value, V * R2 / (R1 + R2) - IL * (R1 * R2) / (R1 + R2));
  near(sh.answers.get('V:B').value, V * R4 / (R3 + R4) + IL * (R3 * R4) / (R3 + R4));
  assert.match(hintFor('Rth', sh), /short the supply/);
  assert.equal(practiceSheet(bridgeCircuit({ V, arms: [R1, R2, R3, R4] }).circuit, { kind: 'bridge' }).thev.length, 0, 'no load, no Thevenin rows');
});

test('a bridge worked with V_A and V_B rounded to 3 figures is marked right', () => {
  // V_A 2.647 V and V_B 2.711 V round to 2.65 and 2.71: −0.06 V for a −63.8 mV answer
  const plain = practiceSheet(bridgeCircuit({ V: 15, arms: [5600, 1200, 6800, 1500] }).circuit, { kind: 'bridge' });
  const out = plain.answers.get('Vout');
  assert.equal(gradeCell('-0.06', out).state, 'right');
  assert.equal(gradeCell('-63.8m', out).state, 'right');
  assert.equal(gradeCell('0.06', out).state, 'wrong', 'the sign still counts');
  assert.match(gradeCell('0.0638', out).msg, /wrong sign/);
  assert.equal(gradeCell('2.65', out).state, 'wrong', 'V_A alone is not V_out');
  assert.equal(gradeCell('-0.1', out).state, 'wrong', 'more than rounding can explain');
  // with a load: open V_A 5.388 V and V_B 5.455 V round to 5.39 and 5.45, so V_th −0.06 V for −66.8 mV,
  // and the load current and voltage carry the same rounding
  const loaded = practiceSheet(bridgeCircuit({ V: 12, arms: [2700, 2200, 1200, 1000], load: 10e3 }).circuit, { kind: 'bridge' });
  assert.equal(gradeCell('-0.06', loaded.answers.get('Vth')).state, 'right');
  assert.equal(gradeCell('5.1µ', loaded.answers.get('RL:I')).state, 'right');        // 0.06 ÷ (1.76 kΩ + 10 kΩ)
  assert.equal(gradeCell('51m', loaded.answers.get('RL:V')).state, 'right');
  // only the boxes reached by subtracting close numbers get the allowance
  assert.ok(!plain.answers.get('V:A').slack && !plain.answers.get('R2:V').slack, 'V_A comes straight from the divider rule');
  assert.ok(!loaded.answers.get('Rth').slack, 'R_th has nothing subtracted');
  const sp = practiceSheet(seriesParallelCircuit({ shape: 'ladder', V: 15, R: [3900, 470, 3900, 470] }).circuit, { kind: 'sp' });
  assert.ok([...sp.answers.values()].every((r) => !r.slack), 'series-parallel answers have no allowance');

  // every box, worked the way Step by step teaches it with 3 figures at each step
  let seed = 41;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const r3 = (x) => Number(x.toPrecision(3));
  for (let n = 0; n < 200; n++) {
    const spec = randomSpec('bridge', rnd, { load: n % 2 === 1 });
    const sh = practiceSheet(bridgeCircuit(spec).circuit, { kind: 'bridge' });
    const [R1, R2, R3, R4] = spec.arms, V = spec.V;
    const VA0 = r3(V * R2 / (R1 + R2)), VB0 = r3(V * R4 / (R3 + R4));
    const p = {};
    if (!spec.load) Object.assign(p, { 'V:A': VA0, 'V:B': VB0, Vout: r3(VA0 - VB0) });
    else {
      p.Vth = r3(VA0 - VB0);
      const P12 = r3(R1 * R2 / (R1 + R2)), P34 = r3(R3 * R4 / (R3 + R4));
      p.Rth = r3(P12 + P34);
      const IL = r3(Math.abs(p.Vth) / (p.Rth + spec.load)), s = Math.sign(p.Vth);
      Object.assign(p, { 'RL:I': IL, 'RL:V': r3(IL * spec.load), Vout: s * r3(IL * spec.load), 'V:A': r3(VA0 - s * IL * P12), 'V:B': r3(VB0 + s * IL * P34) });
    }
    Object.assign(p, { 'R1:V': r3(V - p['V:A']), 'R2:V': p['V:A'], 'R3:V': r3(V - p['V:B']), 'R4:V': p['V:B'] });
    [R1, R2, R3, R4].forEach((R, i) => { p[`R${i + 1}:I`] = r3(p[`R${i + 1}:V`] / R); });
    p.IT = r3(p['R1:I'] + p['R3:I']);
    p.RT = r3(V / p.IT);
    for (const [key, v] of Object.entries(p)) {
      const g = gradeCell(String(v), sh.answers.get(key));
      assert.equal(g.state, 'right', `${JSON.stringify(spec)} ${key}: ${v} for ${sh.answers.get(key).value}`);
    }
  }
});

test('the divider’s shape: add and remove taps, switch loads off and on', () => {
  let spec = { ...BOOK_BLEEDER, book: true };
  spec = addTap(spec, () => 0.5);
  assert.equal(spec.chain.length, 4);
  assert.equal(spec.chain.at(-1), 6.2e3, 'the bleeder stays at the bottom');
  assert.equal(spec.loads.length, 3);
  assert.equal(spec.book, false);
  let { circuit, roles } = bleederCircuit(spec);
  let sh = practiceSheet(circuit, { kind: 'bleeder', roles });
  assert.deepEqual(sh.nodes.map((r) => r.label), ['V_A', 'V_B', 'V_C']);
  assert.deepEqual(sh.parts.filter((p) => p.role).map((p) => `${p.id} ${p.role}`), ['R4 bleeder', 'RL1 load', 'RL2 load', 'RL3 load']);
  assert.ok(sh.reduce.ok);
  const boxes = circuit.components.filter((c) => c.type !== 'junction').map((c) => [c.id, partBox(c)]);
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) assert.ok(!overlaps(boxes[i][1], boxes[j][1]), `${boxes[i][0]} on ${boxes[j][0]}`);
  // RL2 off: its row goes, B is still a tap
  spec = toggleLoad(spec, 1);
  ({ circuit, roles } = bleederCircuit(spec));
  sh = practiceSheet(circuit, { kind: 'bleeder', roles });
  assert.ok(!sh.answers.has('RL2:I'));
  assert.deepEqual(sh.nodes.map((r) => r.label), ['V_A', 'V_B', 'V_C']);
  assert.ok(toggleLoad(spec, 1).loads[1] > 0 && !toggleLoad(spec, 1).off[1], 'back on with the same value');
  // back to one tap; never fewer
  spec = removeTap(removeTap(spec));
  assert.deepEqual([spec.chain.length, spec.loads.length], [2, 1]);
  assert.equal(removeTap(spec), spec);
  sh = practiceSheet(bleederCircuit(spec).circuit, { kind: 'bleeder' });
  assert.deepEqual(sh.parts.map((p) => `${p.id}${p.role ? ` ${p.role}` : ''}`), ['R1', 'R2 bleeder', 'RL1 load']);
});

test('roles come from the board: the bleeder is found even after an edit', () => {
  const { circuit } = bleederCircuit(BOOK_BLEEDER);
  // no roles passed in at all
  const sh = practiceSheet(circuit, { kind: 'bleeder' });
  assert.deepEqual(sh.parts.filter((p) => p.role).map((p) => `${p.id} ${p.role}`), ['R3 bleeder', 'RL1 load', 'RL2 load']);
  // outside a divider, nothing is called a bleeder
  assert.ok(!practiceSheet(circuit, { kind: 'board' }).parts.some((p) => p.role === 'bleeder'));
});
