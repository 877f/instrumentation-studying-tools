/* Chapter 6 Final Prep: the screens. Part of Learning Resources (static/index.html, app.js), loaded as a module
   before app.js so its routes are in place for the first render. It uses app.js's page helpers (app, $, rail,
   verdictHTML, lamp, go, scrollToEl) and instruments.js (animateInstruments) at call time only.
   Routes: #/ch6 (#/ch6/mock jumps to the mock final setup) · #/ch6-practice/<topic or all> · #/ch6-mock/<question> · #/ch6-results
   Formulas appear only in worked solutions (after Check, and on the results screen), never on a question. */

import { TOPICS, topicById, topicTitle, makeProblem } from './core/topics.js';
import { gradeAsk } from './core/grade.js';
import { planMock, scoreMock, retryTopics, addHistory, cleanConfig, clock, MOCK_DEFAULTS, MAX_QUESTIONS } from './core/mock.js';
import { esc, sub, questionHTML, asksHTML, solutionHTML, readResponses } from './views/question.js';
import { panelHTML } from './views/bargraph.js';

const KEY = { mock: 'inn.ch6.mock.v1', history: 'inn.ch6.mocks.v1', setup: 'inn.ch6.mockSetup.v1' };
const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* private mode: nothing saved */ } },
};

const S = {
  practice: null,        // { pick: topic id or 'all', problem, responses, graded, revealed }
  tally: { right: 0, total: 0 },
  mock: store.get(KEY.mock),          // the mock in progress or just finished: { config, items: [{ topic, seed }], responses, deadline, done, auto }
  problems: null,                     // the mock's problems, rebuilt from their seeds
};
const onTopics = () => TOPICS.filter((t) => t.on).map((t) => t.id);
const history = () => { const h = store.get(KEY.history); return Array.isArray(h) ? h : []; };

/* ------------------------------------------------------------ the feature panel at the top of Learning Resources */

/** Full width and bigger than the other cards: what it is, two ways in, and the LED bar graph of your mock results. */
function feature() {
  const live = S.mock && !S.mock.done;
  return `<section class="c6-feature" aria-labelledby="c6FeatTitle">
    <div class="c6-feature-text">
      <div class="label">Final prep · Floyd chapter 6</div>
      <h2 class="c6-feature-title" id="c6FeatTitle"><a href="#/ch6">Chapter 6 Final Prep</a></h2>
      <p class="c6-feature-lede">Series-parallel circuits, Thevenin, superposition, loaded dividers and bridges. Fresh problems with full worked solutions, and a timed mock final.</p>
      <div class="c6-feature-go">
        ${live ? `<a class="btn primary" href="#/ch6-mock/${S.mock.idx || 0}">Resume your mock final</a>` : '<a class="btn primary" href="#/ch6">Practice problems</a>'}
        <a class="btn" href="#/ch6/mock">${live ? 'New mock final' : 'Mock final'}</a>
      </div>
    </div>
    <a class="bezel c6-feature-inst" href="#/ch6" aria-label="Open Chapter 6 Final Prep">${panelHTML(history(), TOPICS.filter((t) => t.on))}</a>
  </section>`;
}

/* ------------------------------------------------------------ home */

function homeView(arg) {
  const setup = cleanConfig(store.get(KEY.setup) || MOCK_DEFAULTS);
  const h = history();
  const live = S.mock && !S.mock.done;
  const topicBtn = (t) => `<button class="face level c6-topic" data-pick="${esc(t.id)}">
      <span class="bubble" aria-hidden="true"><b>${esc(t.id.split('-')[0])}</b><i>${esc(t.id.split('-')[1])}</i></span>
      <span class="lvl-body"><span class="lvl-title">${esc(t.id)} · ${esc(t.title)}</span>
        <span class="lvl-desc">${sub(t.blurb)}</span>${t.on ? '' : '<span class="lvl-stat">Off by default · not in All mixed</span>'}</span>
      <span class="chev" aria-hidden="true"></span></button>`;
  app.innerHTML = `${rail('#/', 'Learning Resources')}
    <header class="page-head"><div class="label">Final prep · Floyd chapter 6</div><h1>Chapter 6 Final Prep</h1>
      <p class="lede">Series-parallel circuits. Every problem is new, checked against the circuit simulator, and comes with a full worked solution.</p></header>
    <div class="mod-grid">
      <div class="bezel c6-side-inst">${panelHTML(h, TOPICS.filter((t) => t.on))}</div>
      <div>
        ${live ? `<div class="resume">${lamp('amber', 'blink')}<div class="resume-text"><b>Mock final in progress</b>
          <span>${S.mock.items.length} questions${S.mock.deadline ? ` · ${clock(S.mock.deadline - Date.now())} left` : ' · no timer'}</span></div>
          <div class="row"><button class="link" id="c6Drop">Discard</button><a class="btn primary" href="#/ch6-mock/${S.mock.idx || 0}">Resume</a></div></div>` : ''}
        <h2 class="label c6-h">Problem generator</h2>
        <div class="levels">
          <button class="face level c6-topic" data-pick="all"><span class="bubble" aria-hidden="true"><b>ALL</b><i>6</i></span>
            <span class="lvl-body"><span class="lvl-title">All mixed</span><span class="lvl-desc">A random topic each time.</span></span>
            <span class="chev" aria-hidden="true"></span></button>
          ${TOPICS.filter((t) => t.on).map(topicBtn).join('')}
          ${TOPICS.filter((t) => !t.on).map(topicBtn).join('')}
        </div>
        <h2 class="label c6-h" id="c6MockHead">Mock final</h2>
        <form class="face form c6-setup" id="c6Setup">
          <div class="field"><label class="label" for="c6Count">Questions</label>
            <div class="setting"><input id="c6Count" type="number" inputmode="numeric" min="1" max="${MAX_QUESTIONS}" value="${setup.count}"><span>1 to ${MAX_QUESTIONS}</span></div></div>
          <div class="field"><label class="toggle"><input type="checkbox" id="c6Timed"${setup.timed ? ' checked' : ''}><span class="switch"></span>Time limit</label>
            <div class="setting spaced" id="c6MinBox"${setup.timed ? '' : ' hidden'}><input id="c6Min" type="number" inputmode="numeric" min="1" max="240" value="${setup.minutes}"
              aria-label="Time limit in minutes"><span>minutes</span></div></div>
          <fieldset class="field"><legend class="label">Topics</legend>
            <div class="c6-topics">${TOPICS.map((t) => `<label class="c6-tick"><input type="checkbox" name="c6t" value="${esc(t.id)}"${
              setup.topics.includes(t.id) ? ' checked' : ''}><span>${esc(t.id)} ${esc(t.title)}${t.on ? '' : ' <small>(off by default)</small>'}</span></label>`).join('')}</div></fieldset>
          <div id="err" class="alert bad" hidden></div>
          <button class="btn primary block start" type="submit">${live ? 'Start a new mock final' : 'Start the mock final'}</button>
          <p class="help small">No hints or checking until you submit. 6-2, 6-3, 6-6 and 6-8 come up twice as often as the others.</p>
        </form>
        ${h.length ? `<h2 class="label c6-h">Past mock finals</h2><ol class="face c6-history">${h.map((e) => `<li>
          <span class="c6-hpct mono">${e.pct}%</span><span><b>${esc(new Date(e.when).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }))}</b>
          ${e.right} of ${e.total} answers · ${e.count} question${e.count === 1 ? '' : 's'} · ${e.minutes ? `${e.minutes} min` : 'no timer'}${e.auto ? ' · time ran out' : ''}
          <small>${Object.entries(e.byTopic).map(([id, s]) => `${esc(id)} ${s.right}/${s.total}`).join(' · ')}</small></span></li>`).join('')}</ol>` : ''}
        <p class="fine">${canSave ? 'Mock final scores are saved in this browser (the last 20).' : "This browser isn't saving scores (private mode?)."}</p>
      </div>
    </div>`;
  app.querySelectorAll('[data-pick]').forEach((b) => { b.onclick = () => startPractice(b.dataset.pick); });
  $('c6Timed').onchange = (e) => { $('c6MinBox').hidden = !e.target.checked; };
  if ($('c6Drop')) $('c6Drop').onclick = () => { if (confirm('Discard the mock final in progress?')) { setMock(null); homeView(); } };
  $('c6Setup').onsubmit = (e) => {
    e.preventDefault();
    const topics = [...app.querySelectorAll('input[name=c6t]:checked')].map((x) => x.value);
    if (!topics.length) return showErr('Tick at least one topic.');
    if (live && !confirm('Start over? The mock final in progress will be discarded.')) return;
    startMock(cleanConfig({ count: $('c6Count').value, timed: $('c6Timed').checked, minutes: $('c6Min').value, topics }));
  };
  animateInstruments(app);
  if (arg === 'mock') $('c6MockHead').scrollIntoView({ block: 'start' });
}

/* ------------------------------------------------------------ problem generator */

function startPractice(pick) {
  S.practice = { pick, problem: null };
  nextProblem();
  go(`#/ch6-practice/${pick}`);
}

function nextProblem() {
  const P = S.practice;
  const pool = P.pick === 'all' ? onTopics() : [P.pick];
  let id = pool[Math.floor(Math.random() * pool.length)];
  if (P.pick === 'all' && pool.length > 1 && P.problem && id === P.problem.topic) id = pool[(pool.indexOf(id) + 1) % pool.length];
  Object.assign(P, { problem: makeProblem(id), responses: {}, graded: null, revealed: false });
}

function practiceView(arg) {
  const pick = arg === 'all' || topicById(arg) ? arg : null;
  if (!pick) return go('#/ch6', true);
  if (!S.practice || S.practice.pick !== pick) { S.practice = { pick }; nextProblem(); }
  const P = S.practice, p = P.problem;
  const done = !!(P.graded || P.revealed);
  app.innerHTML = `<div class="quiz c6-quiz">
    <div class="quizbar"><a class="icon-btn" href="#/ch6" aria-label="Back to Chapter 6 Final Prep" title="Back">✕</a>
      <span class="c6-mode">${pick === 'all' ? 'All mixed' : esc(topicTitle(pick))}</span>
      <span class="qcount">${S.tally.total ? `${S.tally.right}/${S.tally.total}` : ''}</span></div>
    <article class="face qcard">
      <div class="label">${esc(topicTitle(p.topic))}</div>
      ${questionHTML(p)}
      <form id="c6Form" autocomplete="off" novalidate>
        <div id="c6Asks">${asksHTML(p, P.responses, P.graded, P.revealed && !P.graded)}</div>
        ${done ? '' : `<p class="formats">Answer to 3 significant figures. Type a prefix (4.7k, 2.5m, 3.3u, 10M) or pick the unit.</p>
          <button class="btn primary block start" id="checkBtn" type="submit">Check</button>`}
      </form>
      <div id="err" class="alert bad" hidden></div>
      ${done ? '' : `<div class="links"><button class="link" id="hintBtn" type="button">Hint</button>
        <button class="link" id="giveBtn" type="button">Show solution</button></div>
        <div id="hint" class="hint" hidden><b>Hint:</b> ${sub(p.hint)}</div>`}
    </article>
    <div id="fb" aria-live="polite">${done ? feedbackHTML(p, P) : ''}</div>
  </div>`;
  bindAnswerKeys();
  if (done) { $('nextBtn').onclick = () => { nextProblem(); practiceView(pick); window.scrollTo(0, 0); }; return; }
  $('c6Form').onsubmit = (e) => { e.preventDefault(); practiceCheck(); };
  $('hintBtn').onclick = () => { $('hint').hidden = !$('hint').hidden; };
  $('giveBtn').onclick = () => {
    P.responses = readResponses(app, p);
    P.revealed = true;
    S.tally.total += 1;
    practiceView(pick);
    scrollToEl($('fb'));
  };
  if (window.matchMedia('(hover: hover)').matches) { const f = app.querySelector('#c6Form input, #c6Form select'); if (f) f.focus({ preventScroll: true }); }
}

function practiceCheck() {
  const P = S.practice, p = P.problem;
  const responses = readResponses(app, p);
  const empty = [];
  for (const a of p.asks) a.parts.forEach((part, i) => {
    const r = responses[a.id][i];
    if ((part.kind === 'num' && !r.text) || (part.kind === 'choice' && !r)) empty.push(a.label);
  });
  app.querySelectorAll('.c6-ask').forEach((el) => el.classList.remove('miss'));
  if (empty.length) {
    [...new Set(empty)].forEach((l) => { const a = p.asks.find((x) => x.label === l); app.querySelector(`[data-cell="${CSS.escape(a.id)}"]`).classList.add('miss'); });
    return showErr(`Fill in every box first. Still empty: ${[...new Set(empty)].map((l) => l.replace(/_/g, '')).join(', ')}.`);
  }
  const graded = Object.fromEntries(p.asks.map((a) => [a.id, gradeAsk(a, responses[a.id])]));
  const unread = p.asks.filter((a) => graded[a.id].parts.some((g) => g.status === 'unreadable'));
  if (unread.length) {
    unread.forEach((a) => app.querySelector(`[data-cell="${CSS.escape(a.id)}"]`).classList.add('miss'));
    return showErr(`Couldn’t read: ${unread.map((a) => a.label.replace(/_/g, '')).join(', ')}. Type a number, like 6.19 or 4.7k.`);
  }
  Object.assign(P, { responses, graded });
  const n = Object.values(graded).filter((g) => g.right).length;
  S.tally.right += n === p.asks.length ? 1 : 0;
  S.tally.total += 1;
  practiceView(P.pick);
  scrollToEl($('fb'));
}

function feedbackHTML(p, P) {
  let head;
  if (P.graded) {
    const n = Object.values(P.graded).filter((g) => g.right).length;
    const all = n === p.asks.length;
    head = verdictHTML(all ? 'ok' : 'no', all ? 'Correct' : 'Not quite', `${n} of ${p.asks.length} right`,
      all ? '' : '<div class="v-you">The right answers are under each box. The worked solution is below.</div>', !all);
  } else head = verdictHTML('neutral', 'Solution', 'Worked step by step below', '', false);
  return `${head}${solutionHTML(p)}<button class="btn primary block next" id="nextBtn">Next problem</button>`;
}

/** Enter moves down the boxes; typing a prefix moves the unit dropdown to match. */
function bindAnswerKeys() {
  const fields = [...app.querySelectorAll('#c6Form input[type=text], #c6Form select')];
  fields.forEach((el, i) => el.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || el.tagName === 'SELECT') return;
    if (i < fields.length - 1) { e.preventDefault(); fields[i + 1].focus(); }
  }));
  app.querySelectorAll('#c6Form input[type=text]').forEach((inp) => inp.addEventListener('input', () => {
    const m = /([pnuµμmkKMG])\s*(?:ohms?|Ω|ω|volts?|v|amps?|a)?\s*$/i.exec(inp.value.trim());
    const sel = app.querySelector(`select.c6-unit[data-ask="${CSS.escape(inp.dataset.ask)}"][data-part="${inp.dataset.part}"]`);
    if (!m || !sel || !/\d/.test(inp.value)) return;
    const p = { K: 'k', u: 'µ', 'μ': 'µ' }[m[1]] || m[1];
    if ([...sel.options].some((o) => o.value === p)) sel.value = p;
  }));
}

/* ------------------------------------------------------------ mock final */

function setMock(m) {
  S.mock = m;
  S.problems = null;
  if (m) store.set(KEY.mock, m); else { try { localStorage.removeItem(KEY.mock); } catch (e) { /* nothing saved */ } }
}
function saveMock() { if (S.mock) store.set(KEY.mock, S.mock); }
function mockProblems() {
  if (!S.problems) S.problems = S.mock.items.map((it) => makeProblem(it.topic, it.seed));
  return S.problems;
}

function startMock(config) {
  store.set(KEY.setup, config);
  const topics = planMock(config);
  const problems = topics.map((id) => makeProblem(id));
  setMock({ config, items: problems.map((p) => ({ topic: p.topic, seed: p.seed })), responses: [], idx: 0,
    started: Date.now(), deadline: config.timed ? Date.now() + config.minutes * 60000 : null, done: false, auto: false });
  S.problems = problems;
  go('#/ch6-mock/0');
}

function mockView(arg) {
  const M = S.mock;
  if (!M) return go('#/ch6', true);
  if (M.done) return go('#/ch6-results', true);
  if (M.deadline && Date.now() >= M.deadline) return finishMock(true);
  const problems = mockProblems();
  const n = problems.length;
  const i = Math.max(0, Math.min(n - 1, parseInt(arg, 10) || 0));
  M.idx = i; saveMock();
  const p = problems[i];
  const answered = (k) => { const r = M.responses[k] || {}; return problems[k].asks.some((a) => Object.values(r[a.id] || {}).some((v) => (v && v.text) || (typeof v === 'string' && v) || (Array.isArray(v) && v.length))); };
  app.innerHTML = `<div class="quiz c6-quiz c6-mock">
    <div class="quizbar"><button class="icon-btn" id="c6Quit" aria-label="Leave the mock final" title="Leave">✕</button>
      <nav class="c6-strip" aria-label="Questions">${problems.map((q, k) => `<a href="#/ch6-mock/${k}" class="${k === i ? 'on' : ''} ${answered(k) ? 'done' : ''}"
        aria-label="Question ${k + 1}${answered(k) ? ', answered' : ''}"${k === i ? ' aria-current="step"' : ''}>${k + 1}</a>`).join('')}</nav>
      <span class="timer" id="c6Timer" aria-label="Time left">${M.deadline ? clock(M.deadline - Date.now()) : ''}</span></div>
    <article class="face qcard">
      <div class="label">Question ${i + 1} of ${n} · ${esc(topicTitle(p.topic))}</div>
      ${questionHTML(p)}
      <form id="c6Form" autocomplete="off" novalidate><div id="c6Asks">${asksHTML(p, M.responses[i] || {})}</div>
        <p class="formats">Answer to 3 significant figures. Type a prefix (4.7k, 2.5m, 3.3u, 10M) or pick the unit.</p></form>
      <div class="c6-nav">
        ${i > 0 ? `<a class="btn" href="#/ch6-mock/${i - 1}">Previous</a>` : '<span></span>'}
        ${i < n - 1 ? `<a class="btn primary" href="#/ch6-mock/${i + 1}">Next question</a>` : '<button class="btn primary" id="c6Submit">Submit the mock final</button>'}
      </div>
      ${i < n - 1 ? '<p class="center"><button class="link" id="c6SubmitEarly" type="button">Submit now</button></p>' : ''}
    </article>
    <p class="fine">No hints or checking until you submit. Your answers are saved as you go, so a reload won’t lose them.</p>
  </div>`;
  const keep = () => { M.responses[i] = readResponses(app, p); saveMock(); };
  $('c6Form').addEventListener('input', keep);
  $('c6Form').addEventListener('change', keep);
  $('c6Form').onsubmit = (e) => e.preventDefault();
  bindAnswerKeys();
  const submit = () => {
    keep();
    const blanks = problems.filter((_, k) => !answered(k)).length;
    if (confirm(blanks ? `Submit now? ${blanks} question${blanks === 1 ? ' has' : 's have'} no answers yet.` : 'Submit the mock final?')) finishMock(false);
  };
  if ($('c6Submit')) $('c6Submit').onclick = submit;
  if ($('c6SubmitEarly')) $('c6SubmitEarly').onclick = submit;
  $('c6Quit').onclick = () => { keep(); go('#/ch6'); };
  app.querySelectorAll('.c6-strip a, .c6-nav a').forEach((a) => a.addEventListener('click', keep));
  tick();
}

function finishMock(auto) {
  const M = S.mock;
  if (!M || M.done) return;
  const score = scoreMock(mockProblems(), M.responses);
  Object.assign(M, { done: true, auto, finished: Date.now() });
  saveMock();
  store.set(KEY.history, addHistory(history(), score, M.config, new Date().toISOString(), auto));
  go('#/ch6-results', true);
}

/* One timer for the whole page: updates the countdown and submits when it reaches 0, wherever you are. */
function tick() {
  const M = S.mock;
  if (!M || M.done || !M.deadline) return;
  const left = M.deadline - Date.now();
  const t = document.getElementById('c6Timer');
  if (t) { t.textContent = clock(left); t.classList.toggle('low', left < 5 * 60000); }
  if (left <= 0) {
    if (location.hash.startsWith('#/ch6-mock')) { const p = mockProblems()[M.idx]; if (p && document.getElementById('c6Form')) M.responses[M.idx] = readResponses(app, p); }
    finishMock(true);
  }
}
setInterval(tick, 1000);

function resultsView() {
  const M = S.mock;
  if (!M || !M.done) return go('#/ch6', true);
  const problems = mockProblems();
  const sc = scoreMock(problems, M.responses);
  const retry = retryTopics(sc.byTopic);
  app.innerHTML = `${rail('#/ch6', 'Chapter 6 Final Prep')}
    <header class="page-head"><div class="label">Mock final · results</div>
      <div class="score"><div><div class="big">${sc.pct}%</div>
        <div class="sub">${sc.right} of ${sc.total} answers right · ${sc.full} of ${problems.length} questions fully right${M.auto ? ' · submitted when time ran out' : ''}</div></div>
      <table class="tb c6-bytopic"><thead><tr><th scope="col">SUBCHAPTER</th><th scope="col" class="num">RIGHT</th><th scope="col" class="num">SCORE</th></tr></thead>
        <tbody>${Object.entries(sc.byTopic).sort(([a], [b]) => a.localeCompare(b)).map(([id, s]) => `<tr><th scope="row">${esc(topicTitle(id))}</th>
          <td class="num">${s.right} of ${s.total}</td><td class="num">${Math.round((100 * s.right) / s.total)}%</td></tr>`).join('')}</tbody></table></div></header>
    <div class="stack c6-after">
      ${retry.length ? `<button class="btn primary block" id="c6Retry">Retry missed topics <small>(${retry.map(esc).join(', ')})</small></button>` : ''}
      <a class="btn block" href="#/ch6">New mock final</a>
    </div>
    <h2 class="label c6-h">Review every question</h2>
    ${problems.map((p, k) => { const q = sc.questions[k]; return `<details class="face c6-review ${q.right === q.total ? 'ok' : 'no'}"${q.right === q.total ? '' : ' open'}>
      <summary><span>${q.right === q.total ? '✓' : '✗'} Question ${k + 1} · ${esc(topicTitle(p.topic))}</span><small>${q.right} of ${q.total} right</small></summary>
      <div class="c6-review-body">${questionHTML(p)}<div class="c6-review-asks">${asksHTML(p, M.responses[k] || {}, q.graded)}</div>${solutionHTML(p, { open: q.right < q.total })}</div>
    </details>`; }).join('')}`;
  if ($('c6Retry')) $('c6Retry').onclick = () => startMock(cleanConfig({ ...M.config, topics: retry }));
}

window.CH6_ROUTES = {
  ch6: (arg) => homeView(arg),
  'ch6-practice': (arg) => practiceView(arg),
  'ch6-mock': (arg) => mockView(arg),
  'ch6-results': () => resultsView(),
};
window.CH6_FEATURE = feature;
