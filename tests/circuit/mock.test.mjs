/* The weak-spot tally, and the Practice chooser's link to the mock final (now in Chapter 6 Final Prep). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { practiceSheet, categoryOf, stepCategory, tallyWeak, topWeak, kindOfCategory, gradeAll } from '../../static/circuit/js/core/practice.js';
import { guidedSteps } from '../../static/circuit/js/core/guided.js';
import { bleederCircuit, bridgeCircuit, seriesParallelCircuit, BOOK_BLEEDER } from '../../static/circuit/js/core/practice-circuits.js';
import { practicePanel, practiceChooser } from '../../static/circuit/js/views/practice.js';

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

test('the chooser links to the mock final in Chapter 6 Final Prep and lists weak spots with a way to practise each', () => {
  const html = practiceChooser({ bookDone: true, boardEmpty: false,
    weak: [{ cat: 'Bleeder: load currents', miss: 3, right: 1, kind: 'bleeder' }, { cat: 'Bridge: the load (Thevenin)', miss: 2, right: 0, kind: 'bridge' }] });
  assert.match(html, /<a class="pchoice" href="\/resources#\/ch6"><b>Mock final<\/b>/);
  assert.doesNotMatch(html, /data-act-dlg="mock"|id="mockTimed"|data-act="mock-/, 'the bench has no mock final of its own');
  assert.match(html, /Bleeder: load currents <small>missed 3, right 1<\/small>/);
  assert.match(html, /data-practice-kind="bridge" data-weak="1" data-load="1"/);
  assert.doesNotMatch(practiceChooser({ bookDone: true, boardEmpty: false }), /Weak spots/);
});

test('a practice panel never shows the old mock final, even with a mock left over from an old save', () => {
  const { circuit, roles } = bleederCircuit(BOOK_BLEEDER);
  const sh = practiceSheet(circuit, { kind: 'bleeder', roles });
  const html = practicePanel(sh, { entries: {}, marks: {}, shown: false, peek: false, mode: 'table', kind: 'bleeder',
    mock: { kinds: ['sp'], i: 0, results: [], timed: true, t0: 0, done: false, review: null } });
  assert.doesNotMatch(html, /Mock final|data-act="mock-/);
  assert.match(html, /data-act="practice-check"/, 'the normal table with Check');
});
