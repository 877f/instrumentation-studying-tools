/* Chapter 6 Final Prep: the mock final's logic, and the question screen's HTML. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { planMock, scoreMock, retryTopics, addHistory, cleanConfig, clock, HISTORY_MAX, MOCK_DEFAULTS } from '../../static/ch6/js/core/mock.js';
import { TOPICS, makeProblem } from '../../static/ch6/js/core/topics.js';
import { rng } from '../../static/ch6/js/core/num.js';
import { answerText } from '../../static/ch6/js/core/grade.js';
import { questionHTML, asksHTML, solutionHTML } from '../../static/ch6/js/views/question.js';
import { noFormula } from './helpers.mjs';

const ids = TOPICS.map((t) => t.id);

test('a mock covers every chosen topic, then draws by weight', () => {
  const rnd = rng(7);
  for (let k = 0; k < 200; k++) {
    const plan = planMock({ count: 10, topics: ids }, rnd);
    assert.equal(plan.length, 10);
    for (const id of ids) assert.ok(plan.includes(id), `${id} appears`);
  }
  const few = planMock({ count: 1, topics: ids }, rnd);
  assert.equal(few.length, 1);
  assert.deepEqual(planMock({ count: 4, topics: ['6-8'] }, rnd), ['6-8', '6-8', '6-8', '6-8']);
  assert.throws(() => planMock({ count: 3, topics: [] }), /at least one topic/);
});

test('weights: the heavy topics come up about twice as often', () => {
  const heavy = TOPICS.filter((t) => t.weight === 2).map((t) => t.id);
  const light = TOPICS.filter((t) => (t.weight || 1) === 1).map((t) => t.id);
  if (!light.length) return;        // with only heavy topics built there's nothing to compare
  const rnd = rng(3), n = {};
  for (let k = 0; k < 3000; k++) for (const id of planMock({ count: 40, topics: [heavy[0], light[0]] }, rnd).slice(2)) n[id] = (n[id] || 0) + 1;
  const ratio = n[heavy[0]] / n[light[0]];
  assert.ok(ratio > 1.8 && ratio < 2.2, `ratio ${ratio}`);
});

test('scoring: each answer box is a point, by subchapter; retry picks the worst topics first', () => {
  const ps = [makeProblem('6-8', 11), makeProblem('6-6', 12), makeProblem('6-6', 13)];
  const all = (p) => Object.fromEntries(p.asks.map((a) => [a.id, Object.fromEntries(a.parts.map((part, i) =>
    [i, part.kind === 'num' ? { text: answerText(part) } : part.key]))]));
  const responses = [all(ps[0]), all(ps[1]), {}];
  const s = scoreMock(ps, responses);
  assert.equal(s.total, ps.reduce((n, p) => n + p.asks.length, 0));
  assert.equal(s.right, ps[0].asks.length + ps[1].asks.length);
  assert.equal(s.full, 2);
  assert.deepEqual(s.byTopic['6-8'], { right: ps[0].asks.length, total: ps[0].asks.length });
  assert.equal(s.byTopic['6-6'].right, ps[1].asks.length);
  assert.deepEqual(retryTopics(s.byTopic), ['6-6']);
  assert.deepEqual(retryTopics({ a: { right: 3, total: 4 }, b: { right: 0, total: 2 }, c: { right: 2, total: 2 } }), ['b', 'a']);
});

test('history keeps the last 20, newest first', () => {
  let h = [];
  for (let k = 0; k < 25; k++) h = addHistory(h, { right: k, total: 30, pct: 0, byTopic: {} }, { count: 10, timed: true, minutes: 60 }, `2026-12-0${k % 9 + 1}`);
  assert.equal(h.length, HISTORY_MAX);
  assert.equal(h[0].right, 24);
  assert.equal(addHistory(null, { right: 1, total: 2, pct: 50, byTopic: {} }, { count: 1, timed: false }).at(0).minutes, null);
});

test('setup values are cleaned; the clock reads mm:ss', () => {
  assert.deepEqual(cleanConfig({ count: '999', timed: true, minutes: '0', topics: ['6-8', '6-7', 'x'] }), { count: 30, timed: true, minutes: 1, topics: ['6-8'] });
  assert.equal(cleanConfig({}).count, MOCK_DEFAULTS.count);
  assert.ok(!cleanConfig({}).topics.includes('6-7'), '6-7 is never offered');
  assert.equal(clock(59 * 60000 + 7000), '59:07');
  assert.equal(clock(0), '0:00');
  assert.equal(clock(-5000), '0:00');
  assert.equal(clock(65 * 60000), '1:05:00');
});

test('question screens have no formulas; the solution does', () => {
  for (const id of ids) {
    for (let seed = 1; seed <= 40; seed++) {
      const p = makeProblem(id, seed);
      const html = questionHTML(p) + asksHTML(p);
      const text = html.replace(/<svg[\s\S]*?<\/svg>/g, '').replace(/<[^>]+>/g, ' ').replace(/&[a-z]+;/g, ' ');
      noFormula(text, `${id} seed ${seed} question screen`);
      assert.ok(!/Worked solution/.test(html), 'no solution before Check');
      assert.match(solutionHTML(p), /=/, 'the worked solution shows formulas');
    }
  }
});

test('after grading, each part shows its own mark and the right answer', () => {
  const p = makeProblem('6-8', 5);
  const graded = Object.fromEntries(p.asks.map((a) => [a.id, { right: false, parts: a.parts.map((_, i) => ({ status: i === 0 ? 'right' : 'wrong', readAs: 'x' })) }]));
  const html = asksHTML(p, {}, graded);
  assert.match(html, /c6-part c6-ok/);
  assert.match(html, /c6-part c6-no/);
  assert.match(html, /right answer:/);
  assert.match(html, /disabled/);
});
