/* The mock final, as pure functions: which topics a mock asks, scoring, the "retry missed topics" set, and
   the score history. Storage and the timer live in main.js. */

import { TOPICS, topicById } from './topics.js';
import { gradeAsk } from './grade.js';

export const HISTORY_MAX = 20;
export const MAX_QUESTIONS = 30;
export const MOCK_DEFAULTS = Object.freeze({ count: 10, timed: true, minutes: 60, topics: TOPICS.filter((t) => t.on).map((t) => t.id) });

function weightedPick(ids, rnd) {
  const ws = ids.map((id) => topicById(id).weight || 1);
  let x = rnd() * ws.reduce((a, b) => a + b, 0);
  for (let i = 0; i < ids.length; i++) if ((x -= ws[i]) < 0) return ids[i];
  return ids[ids.length - 1];
}

/**
 * The topic of each question. Every chosen topic comes up at least once when there's room; the rest are drawn by
 * weight (6-2, 6-3, 6-6 and 6-8 twice as often as the others). With fewer questions than topics, no topic repeats.
 */
export function planMock({ count, topics }, rnd = Math.random) {
  const ids = [...new Set(topics)].filter((id) => topicById(id));
  if (!ids.length) throw new Error('Pick at least one topic.');
  const n = Math.max(1, Math.min(MAX_QUESTIONS, Math.round(count)));
  let out;
  if (n >= ids.length) {
    out = [...ids];
    while (out.length < n) out.push(weightedPick(ids, rnd));
  } else {
    out = [];
    const left = [...ids];
    while (out.length < n) { const id = weightedPick(left, rnd); out.push(id); left.splice(left.indexOf(id), 1); }
  }
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
}

/** Score a finished mock: each answer box is a point. responses[i] is question i's { askId: { part: value } }. */
export function scoreMock(problems, responses = []) {
  const byTopic = {};
  let right = 0, total = 0, full = 0;
  const questions = problems.map((p, i) => {
    const graded = {};
    let r = 0;
    for (const a of p.asks) {
      graded[a.id] = gradeAsk(a, (responses[i] || {})[a.id] || {});
      r += graded[a.id].right ? 1 : 0;
    }
    const t = (byTopic[p.topic] ||= { right: 0, total: 0 });
    t.right += r; t.total += p.asks.length;
    right += r; total += p.asks.length;
    if (r === p.asks.length) full++;
    return { topic: p.topic, right: r, total: p.asks.length, graded };
  });
  return { right, total, full, pct: total ? Math.round((100 * right) / total) : 0, byTopic, questions };
}

/** Topics with any miss, worst first (lowest share right, then most boxes). */
export function retryTopics(byTopic) {
  return Object.entries(byTopic).filter(([, s]) => s.right < s.total)
    .sort(([, a], [, b]) => a.right / a.total - b.right / b.total || b.total - a.total)
    .map(([id]) => id);
}

/** Add a finished mock to the history, newest first, keeping the last HISTORY_MAX. */
export function addHistory(list, score, config, when = new Date().toISOString(), auto = false) {
  const entry = { when, right: score.right, total: score.total, pct: score.pct, count: config.count,
    minutes: config.timed ? config.minutes : null, auto, byTopic: score.byTopic };
  return [entry, ...(Array.isArray(list) ? list : [])].slice(0, HISTORY_MAX);
}

/** A setup the form can trust: numbers in range, known topics only. */
export function cleanConfig(c = {}) {
  const topics = (Array.isArray(c.topics) ? c.topics : MOCK_DEFAULTS.topics).filter((id) => topicById(id));
  const count = Number.isFinite(+c.count) ? Math.max(1, Math.min(MAX_QUESTIONS, Math.round(+c.count))) : MOCK_DEFAULTS.count;
  const minutes = Number.isFinite(+c.minutes) ? Math.max(1, Math.min(240, Math.round(+c.minutes))) : MOCK_DEFAULTS.minutes;
  return { count, timed: c.timed === undefined ? MOCK_DEFAULTS.timed : !!c.timed, minutes, topics };
}

/** "59:07" */
export function clock(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}` : `${m}:${String(sec).padStart(2, '0')}`;
}
