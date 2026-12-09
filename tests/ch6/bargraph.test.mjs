/* The Chapter 6 LED bar graph: what it reads from the mock history, and how it lights. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { progressFrom, readout, barHTML, panelHTML, zoneOf } from '../../static/ch6/js/views/bargraph.js';

const H = [
  { pct: 78, byTopic: { '6-2': { right: 7, total: 8 }, '6-8': { right: 4, total: 8 } } },
  { pct: 50, byTopic: { '6-5': { right: 1, total: 3 }, '6-2': { right: 0, total: 4 } } },
];
const topics = [{ id: '6-2', title: 'Series-parallel analysis' }, { id: '6-5', title: 'Wheatstone bridge' }, { id: '6-6', title: 'Thevenin' }, { id: '6-8', title: 'Superposition' }];

test('overall is the last mock; each subchapter comes from the most recent mock that had it', () => {
  const p = progressFrom(H, topics.map((t) => t.id));
  assert.equal(p.overall, 78);
  assert.equal(p.mocks, 2);
  assert.deepEqual(p.byTopic, { '6-2': 88, '6-5': 33, '6-6': null, '6-8': 50 });
  assert.deepEqual(progressFrom([], ['6-2']), { overall: null, mocks: 0, byTopic: { '6-2': null } });
  assert.deepEqual(progressFrom(null, []).overall, null);
});

test('zones: red below 60, amber 60 to 79, green 80 and up', () => {
  assert.equal(zoneOf(59.9), 'r');
  assert.equal(zoneOf(60), 'a');
  assert.equal(zoneOf(79.9), 'a');
  assert.equal(zoneOf(80), 'g');
});

test('segments light up to the value, and stay dark with no data', () => {
  const lit = (h) => (h.match(/ on"/g) || []).length;
  assert.equal(lit(barHTML(78, 40)), 31);
  assert.equal(lit(barHTML(100, 20)), 20);
  assert.equal(lit(barHTML(0, 20)), 0);
  assert.equal(lit(barHTML(null, 20)), 0);
  assert.equal((barHTML(50, 40).match(/<i /g) || []).length, 40);
  assert.equal(readout(78), '078');
  assert.equal(readout(100), '100');
  assert.equal(readout(null), '---');
});

test('the panel: readout, one row per subchapter, accessible meters', () => {
  const html = panelHTML(H, topics);
  assert.match(html, /aria-valuenow="78"[^>]*>078<small>%/);
  assert.equal((html.match(/class="c6-row-id"/g) || []).length, 4);
  assert.match(html, /6-6 Thevenin: no mock data yet/);
  assert.match(html, /2 MOCKS/);
  const empty = panelHTML([], topics);
  assert.match(empty, />---<small>%/);
  assert.match(empty, /NO DATA/);
});
