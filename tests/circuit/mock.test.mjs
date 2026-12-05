/* The mock final's screens and the weak-spot tally. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { practiceSheet, categoryOf, stepCategory, tallyWeak, topWeak, kindOfCategory, gradeAll } from '../../static/circuit/js/core/practice.js';
import { guidedSteps } from '../../static/circuit/js/core/guided.js';
import { bleederCircuit, bridgeCircuit, seriesParallelCircuit, BOOK_BLEEDER } from '../../static/circuit/js/core/practice-circuits.js';
import { practicePanel, practiceChooser, fmtTime } from '../../static/circuit/js/views/practice.js';

test('each box belongs to a kind of skill, named in words', () => {
  const { circuit, roles } = bleederCircuit(BOOK_BLEEDER);
  const sh = practiceSheet(circuit, { kind: 'bleeder', roles });
  assert.equal(categoryOf('RL1:I', sh, 'bleeder'), 'Bleeder: load currents');
  assert.equal(categoryOf('R3:I', sh, 'bleeder'), 'Bleeder: the bleeder');
  assert.equal(categoryOf('R2:V', sh, 'bleeder'), 'Bleeder: divider voltages');
  assert.equal(categoryOf('V:A', sh, 'bleeder'), 'Bleeder: tap voltages');
  assert.equal(categoryOf('RT', sh, 'bleeder'), 'Bleeder: total resistance');
  const sp = seriesParallelCircuit({ shape: 'ladder', V: 12, R: [100, 300, 200, 400] }).circuit;
  const s2 = practiceSheet(sp, { kind: 'sp' });
  assert.equal(categoryOf('R2:I', s2, 'sp'), 'Series-parallel: parallel branch currents');
  assert.equal(categoryOf('R3:V', s2, 'sp'), 'Series-parallel: series part voltages');
  const br = bridgeCircuit({ V: 12, arms: [1000, 2200, 1500, 1000], load: 4700 }).circuit;
  const s3 = practiceSheet(br, { kind: 'bridge' });
  assert.equal(categoryOf('RL:I', s3, 'bridge'), 'Bridge: the load (Thevenin)');
  assert.equal(categoryOf('Vth', s3, 'bridge'), 'Bridge: Thevenin (V_th and R_th)');
  const g = guidedSteps(br, s3, 'bridge');
  assert.equal(stepCategory(g.steps.find((x) => x.id === 'P12'), s3, 'bridge'), 'Bridge: combining series and parallel');
  assert.equal(stepCategory(g.steps.find((x) => x.id === 'IL'), s3, 'bridge'), 'Bridge: Thevenin (V_th and R_th)');
  assert.equal(kindOfCategory('Bleeder: tap voltages'), 'bleeder');
  assert.equal(kindOfCategory('Bridge: arm currents'), 'bridge');
  assert.equal(kindOfCategory('Your circuits: part currents'), null);
});

test('the tally keeps misses and rights; the worst come first', () => {
  let w = tallyWeak({}, [{ cat: 'A', ok: false }, { cat: 'A', ok: false }, { cat: 'B', ok: true }, { cat: 'C', ok: false }], 1);
  w = tallyWeak(w, [{ cat: 'C', ok: true }, { cat: 'C', ok: true }], 2);
  assert.deepEqual(w.A, { miss: 2, right: 0, last: 1 });
  assert.deepEqual(topWeak(w).map((x) => x.cat), ['A', 'C'], 'B was never missed');
  assert.equal(topWeak(w, 1).length, 1);
});

const base = { entries: {}, marks: {}, shown: false, peek: false, mode: 'table' };

test('mock final: no hints while working, then a score, the weak spots and a review with the worked solution', () => {
  const { circuit, roles } = bleederCircuit(BOOK_BLEEDER);
  const sh = practiceSheet(circuit, { kind: 'bleeder', roles });
  const M = { kinds: ['sp', 'bleeder', 'bridge'], i: 1, results: [], timed: true, t0: Date.now() - 65e3, done: false, review: null };
  const working = practicePanel(sh, { ...base, kind: 'bleeder', mock: M });
  assert.match(working, /Mock final · circuit 2 of 3/);
  assert.match(working, /id="ptimer"[^>]*>1:0[5-6]</);
  assert.match(working, /data-act="mock-submit">Submit, next circuit/);
  for (const no of ['practice-check', 'practice-show', 'practice-mode', 'practice-letter', 'practice-peek', 'practice-tap-add']) {
    assert.doesNotMatch(working, new RegExp(`data-act="${no}"`), `${no} is hidden during the mock`);
  }
  assert.match(practicePanel(sh, { ...base, kind: 'bridge', mock: { ...M, i: 2 } }), /Submit, see my score/);

  const marks = gradeAll(sh, { 'R1:V': '12.7', 'R1:I': '2m' });
  const results = [{ kind: 'sp', right: 9, total: 10, misses: ['Series-parallel: total current'] },
    { kind: 'bleeder', right: 1, total: 14, misses: ['Bleeder: load currents', 'Bleeder: the bleeder'], entries: { 'R1:V': '12.7', 'R1:I': '2m' }, marks },
    { kind: 'bridge', right: 12, total: 12, misses: [] }];
  const done = { ...M, i: 2, done: true, ms: 754e3, results };
  const score = practicePanel(sh, { ...base, kind: 'bridge', mock: done });
  assert.match(score, /<b>22 of 36<\/b> right <span>\(61 %\)<\/span> · 12:34/);
  assert.match(score, /data-act="mock-review" data-i="1"/);
  assert.match(score, /What to work on[\s\S]*Bleeder: load currents/);
  const g = guidedSteps(circuit, sh, 'bleeder');
  const review = practicePanel(sh, { ...base, kind: 'bleeder', entries: results[1].entries, marks, shown: true, mock: { ...done, review: 1 } }, g);
  assert.match(review, /review 2 of 3/);
  assert.match(review, /class="pcell right"><input class="pt-in" data-pkey="R1:V"/);
  assert.match(review, /class="pcell wrong"><input class="pt-in" data-pkey="R1:I"/);
  assert.match(review, /<small class="pans">1\.06 mA<\/small>/);
  assert.match(review, /Worked solution[\s\S]*R<sub>a<\/sub> = R3 × RL2/);
  assert.equal(fmtTime(754e3), '12:34');
});

test('the chooser offers the mock final and lists weak spots with a way to practise each', () => {
  const html = practiceChooser({ bookDone: true, boardEmpty: false,
    weak: [{ cat: 'Bleeder: load currents', miss: 3, right: 1, kind: 'bleeder' }, { cat: 'Bridge: the load (Thevenin)', miss: 2, right: 0, kind: 'bridge' }] });
  assert.match(html, /data-act-dlg="mock"/);
  assert.match(html, /id="mockTimed"/);
  assert.match(html, /Bleeder: load currents <small>missed 3, right 1<\/small>/);
  assert.match(html, /data-practice-kind="bridge" data-weak="1" data-load="1"/);
  assert.doesNotMatch(practiceChooser({ bookDone: true, boardEmpty: false }), /Weak spots/);
});
