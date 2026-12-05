/* The Practice card: the table of every resistor's voltage and current, the totals and the tap voltages,
   with Check, Check my work and Show answers. Pure HTML from the sheet (core/practice.js) and the
   practice state; app.js wires the buttons. */

import { formatEng } from '../core/units.js';

export const KIND_TITLE = { sp: 'Series-parallel', bleeder: 'Loaded divider (bleeder)', bridge: 'Wheatstone bridge', board: 'Your circuit' };

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const sub = (label) => esc(label).replace(/_(\w+)/g, '<sub>$1</sub>');
/** A given value the way the board writes it: "24 V", "12 kΩ", "6.2 kΩ" (no trailing zeros). */
export const given = (v, u) => formatEng(v, u).replace(/(\.\d*?)0+(?=\s)/, '$1').replace(/\.(?=\s)/, '');
const MARK = { right: '✓', close: '≈', wrong: '✗', unit: '✗', unreadable: '?' };

function cell(key, row, P) {
  const m = P.marks[key];
  const state = m ? m.state : '';
  const shown = P.shown ? `<small class="pans">${esc(formatEng(row.value, row.unit))}</small>` : '';
  return `<div class="pcell ${state}"><input class="pt-in" data-pkey="${esc(key)}" value="${esc(P.entries[key] || '')}"
    placeholder="${row.unit === 'Ω' ? 'Ω' : row.unit}" autocomplete="off" spellcheck="false" inputmode="text" aria-label="${esc(row.label)}"
    ${m && m.state !== 'right' ? 'aria-invalid="true"' : ''}>${state ? `<i class="pmark" aria-hidden="true">${MARK[state]}</i>` : ''}${shown}</div>`;
}

function pair(row, P) {
  return `<label class="pt-pair"><span>${sub(row.label)}${row.note ? `<small>${sub(row.note)}</small>` : ''}</span>${cell(row.key, row, P)}</label>`;
}

/**
 * sheet: practiceSheet(); P: { kind, spec, entries, marks, work, shown, peek, hintKey }.
 * Returns the card's inner HTML.
 */
export function practicePanel(sheet, P, guide = null) {
  const head = `<div class="card-head"><span class="label">Practice</span>
      <button class="close" data-act="practice-end" aria-label="End practice" title="End practice">×</button>
      <h2>${esc(KIND_TITLE[P.kind] || 'Practice')}${P.spec && P.spec.book ? ' <span class="ptag">Book example · Fig. 6-28</span>' : ''}</h2></div>`;
  if (!sheet.ok) {
    return `${head}<p class="help">${esc(sheet.message)}</p>
      <div class="row-btns">${P.kind !== 'board' ? '<button class="btn" data-act="practice-new">New circuit</button>' : ''}</div>`;
  }
  const supply = sheet.supply ? `Supply ${esc(given(sheet.supply.V, 'V'))}. ` : '';
  const ask = `${supply}Find every resistor's voltage and current${sheet.nodes.length ? ', and the voltage at each lettered point' : ''}.`;
  const rows = sheet.parts.map((p) => `<tr><th scope="row"><b>${esc(p.id)}</b><small>${esc(given(p.R, 'Ω'))}${p.role ? ` · ${esc(p.role)}` : ''}</small></th>
      <td>${cell(`${p.id}:V`, sheet.answers.get(`${p.id}:V`), P)}</td><td>${cell(`${p.id}:I`, sheet.answers.get(`${p.id}:I`), P)}</td></tr>`).join('');
  const table = `<table class="pt"><thead><tr><th>Part</th><th class="q-v">V across</th><th class="q-i">I through</th></tr></thead><tbody>${rows}</tbody></table>`;
  const totals = sheet.totals.length ? `<div class="pt-group"><h3 class="label">Totals</h3><div class="pt-pairs">${sheet.totals.map((r) => pair(r, P)).join('')}</div></div>` : '';
  const nodes = sheet.nodes.length ? `<div class="pt-group"><h3 class="label">Points, measured to ground</h3><div class="pt-pairs">${sheet.nodes.map((r) => pair(r, P)).join('')}</div></div>` : '';
  const thev = sheet.thev && sheet.thev.length ? `<div class="pt-group"><h3 class="label">Thevenin, seen by the load (${esc(sheet.load)})</h3><div class="pt-pairs">${
    sheet.thev.map((r) => pair(r, P)).join('')}</div></div>` : '';

  const marks = Object.values(P.marks);
  const right = marks.filter((m) => m.state === 'right').length;
  const total = sheet.answers.size;
  let status = '';
  if (marks.length) {
    status = `<p class="pscore"><b>${right} of ${total}</b> right${marks.length < total ? ` · ${total - marks.length} still blank` : ''}${
      right < marks.length ? '. Click a red box for a hint.' : right === total ? '. All done.' : '.'}</p>`;
  }
  const hk = P.hintKey && P.marks[P.hintKey] && P.marks[P.hintKey].state !== 'right' ? P.hintKey : null;
  const hm = hk ? P.marks[hk] : null;
  const hint = hm ? `<div class="phint"><b>${esc(sheet.answers.get(hk) ? sheet.answers.get(hk).label : hk)}</b>${hm.msg ? ` <span>${esc(hm.msg)}</span>` : ''}
      ${hm.hint ? `<p>${esc(hm.hint)}</p>` : ''}</div>` : '';
  const work = P.work ? `<div class="pwork">${P.work.map((w) => `<p class="pw-${w.level}"><span class="lamp ${w.level === 'bad' ? 'stop' : w.level === 'ok' ? 'go' : 'amber'}"></span><span>${sub(w.text)}</span></p>`).join('')}</div>` : '';
  const sp = sheet.reduce && !sheet.reduce.ok && sheet.reduce.reason === 'not-series-parallel'
    ? '<p class="help small">This one isn\'t series-parallel (a load across the middle of a bridge). Find the load\'s current with Thevenin first, then work back.</p>' : '';
  const peek = P.peek
    ? '<p class="help small pcover">The meter and Show values are uncovered. <button class="link" data-act="practice-cover">Cover them again</button></p>'
    : '<p class="help small pcover">The meter, Show values and part details are covered so they don\'t give the answers away. <button class="link" data-act="practice-peek">Let me measure</button></p>';

  if (P.mock) return mockPanel(sheet, P, guide, { ask, body: `${sp}${table}${totals}${nodes}${thev}`, work, status });
  const modes = `<div class="seg pmodes" role="group" aria-label="How to practice">${[['table', 'Table'], ['guided', 'Step by step']].map(([m, t]) =>
    `<button class="${(P.mode || 'table') === m ? 'on' : ''}" data-act="practice-mode" data-mode="${m}" aria-pressed="${(P.mode || 'table') === m}">${t}</button>`).join('')}</div>`;
  if (P.mode === 'guided') {
    return `${head}<p class="help">${ask}</p>${modes}${shapeControls(P)}${guidedView(guide, P)}
      <div class="row-btns pbtns">${P.kind !== 'board' ? '<button class="btn" data-act="practice-new">New circuit</button>' : ''}</div>${peek}`;
  }
  const letter = `<p class="help small pletter">${P.lettering
    ? '<b>Click a junction dot on the board</b> to letter it; click a lettered one to clear it. <button class="link" data-act="practice-letter">Done</button>'
    : `<button class="link" data-act="practice-letter">Letter a point</button> (A, B, …) to be asked its voltage to ground.`}</p>`;
  return `${head}<p class="help">${ask}</p>${modes}${shapeControls(P)}${sp}${table}${totals}${nodes}${thev}${letter}${status}${hint}${work}
    <div class="row-btns pbtns">
      <button class="btn primary" data-act="practice-check">Check</button>
      <button class="btn" data-act="practice-work" title="Tests your numbers against each other (Ohm's law, currents in and out, loops) without using the answers">Check my work</button>
      ${P.shown ? '<button class="btn" data-act="practice-hide">Hide answers</button>' : '<button class="btn" data-act="practice-show">Show answers</button>'}
      ${P.kind !== 'board' ? '<button class="btn" data-act="practice-new">New circuit</button>' : ''}
    </div>${peek}`;
}

export const fmtTime = (ms) => { const t = Math.max(0, Math.round(ms / 1000)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };

/** The mock final: three circuits, no hints, then a score, the weak spots it showed, and worked solutions. */
function mockPanel(sheet, P, guide, { ask, body, work, status }) {
  const M = P.mock;
  const n = M.kinds.length;
  const end = '<button class="close" data-act="practice-end" aria-label="End practice" title="End practice">×</button>';
  const timer = M.timed && !M.done ? `<span class="ptimer" id="ptimer" aria-label="Time so far">${fmtTime(Date.now() - M.t0)}</span>` : '';
  if (M.done && M.review === null) {
    const right = M.results.reduce((t, r) => t + r.right, 0), total = M.results.reduce((t, r) => t + r.total, 0);
    const misses = {};
    for (const r of M.results) for (const c of r.misses) misses[c] = (misses[c] || 0) + 1;
    const worst = Object.entries(misses).sort((a, b) => b[1] - a[1]).slice(0, 5);
    return `<div class="card-head"><span class="label">Mock final</span>${end}<h2>Your score</h2></div>
      <p class="pbig"><b>${right} of ${total}</b> right <span>(${Math.round(right / Math.max(1, total) * 100)} %)</span>${M.timed ? ` · ${fmtTime(M.ms)}` : ''}</p>
      <ol class="presults">${M.results.map((r, i) => `<li><span><b>${esc(KIND_TITLE[r.kind])}</b> ${r.right} of ${r.total}</span>
        <button class="btn" data-act="mock-review" data-i="${i}">Review</button></li>`).join('')}</ol>
      ${worst.length ? `<div class="pt-group"><h3 class="label">What to work on</h3><ul class="pweak">${worst.map(([c, k]) =>
        `<li>${sub(c)} <small>${k} box${k > 1 ? "es" : ""} missed</small></li>`).join('')}</ul><p class="help small">These are added to your Weak spots in the Practice menu.</p></div>`
        : '<p class="help">Nothing missed. Nice work.</p>'}
      <div class="row-btns"><button class="btn primary" data-act="mock-start" data-timed="${M.timed ? 1 : 0}">New mock final</button>
        <button class="btn" data-act="practice-end">Done</button></div>`;
  }
  if (M.done) {
    const steps = guide && guide.ok ? `<div class="pt-group"><h3 class="label">Worked solution</h3><ol class="pworked">${
      guide.steps.map((s) => `<li>${sub(s.show)}</li>`).join('')}</ol></div>` : '';
    return `<div class="card-head"><span class="label">Mock final · review ${M.review + 1} of ${n}</span>${end}<h2>${esc(KIND_TITLE[P.kind])}</h2></div>
      <p class="help">Your answers, marked, with the right answer under each box.</p>${body}${status}${steps}
      <div class="row-btns"><button class="btn primary" data-act="mock-score">Back to my score</button></div>
      <p class="help small pcover">${P.peek ? 'The meter is uncovered. <button class="link" data-act="practice-cover">Cover it again</button>'
        : 'Want to check it on the meter? <button class="link" data-act="practice-peek">Let me measure</button>'}</p>`;
  }
  return `<div class="card-head"><span class="label">Mock final · circuit ${M.i + 1} of ${n}</span>${timer}${end}<h2>${esc(KIND_TITLE[P.kind])}</h2></div>
    <p class="help">${ask} No hints and no marks until you submit.</p>${body}${work}
    <div class="row-btns pbtns">
      <button class="btn primary" data-act="mock-submit">${M.i + 1 < n ? 'Submit, next circuit' : 'Submit, see my score'}</button>
      <button class="btn" data-act="practice-work" title="Tests your numbers against each other without using the answers">Check my work</button>
    </div><p class="help small pcover">The meter and values stay covered during the mock final.</p>`;
}

/** Step by step: progress, the last few steps done (with their working), and the current question. */
function guidedView(g, P) {
  if (!g || !g.ok) return `<p class="help pguide-no">${esc(g ? g.message : 'Nothing to step through yet.')}</p>`;
  const G = P.guide || {};
  const at = Math.min(G.at || 0, g.steps.length);
  const n = g.steps.length;
  const done = g.steps.slice(0, at);
  const howOf = (s) => (G.done && G.done[s.id]) || 'right';
  const earlier = done.length > 3 ? `<li class="pmore">${done.length - 3} earlier step${done.length - 3 > 1 ? 's' : ''} done</li>` : '';
  const doneHTML = done.length ? `<ol class="pdone">${earlier}${done.slice(-3).map((s) => `<li class="${howOf(s)}"><span class="pdot" aria-hidden="true">${
    howOf(s) === 'shown' ? '•' : '✓'}</span><span>${sub(s.show)}</span></li>`).join('')}</ol>` : '';
  const bar = `<div class="pprog"><b>${at < n ? `Step ${at + 1} of ${n}` : `All ${n} steps`}</b><span class="pbar"><i style="width:${Math.round(at / n * 100)}%"></i></span></div>`;
  if (at >= n) {
    const first = done.filter((s) => howOf(s) === 'first').length;
    return `${bar}${doneHTML}<div class="pfinish"><b>Done: every voltage and current is in the table.</b>
      <p>${first} of ${n} right the first time.</p><button class="btn primary" data-act="practice-mode" data-mode="table">See the table</button></div>`;
  }
  const s = g.steps[at];
  const C = G.cur || {};
  const solved = C.state === 'right' || C.state === 'shown';
  return `${bar}${doneHTML}<div class="pstep">
    <p class="pask">${sub(s.ask)}</p>
    <div class="pcell ${C.state === 'shown' ? '' : C.state || ''}"><input class="pt-in" data-gstep value="${esc(C.draft || '')}" placeholder="${s.unit}"
      autocomplete="off" spellcheck="false" inputmode="text" aria-label="Your answer" ${solved ? 'readonly' : ''}>${
      C.state && C.state !== 'shown' ? `<i class="pmark" aria-hidden="true">${MARK[C.state]}</i>` : ''}</div>
    ${C.msg ? `<p class="pmsg">${esc(C.msg)}</p>` : ''}
    ${C.hint && !solved ? `<p class="phint2"><b>Hint</b> ${esc(s.hint)}</p>` : ''}
    ${solved ? `<p class="pshow">${sub(s.show)}</p>` : ''}
    <div class="row-btns">${solved ? '<button class="btn primary" data-act="guide-next">Next step</button>'
      : `<button class="btn primary" data-act="guide-check">Check</button>${C.hint ? '' : '<button class="btn" data-act="guide-hint">Hint</button>'}
        <button class="btn" data-act="guide-show">Show me</button>`}</div></div>`;
}

/** Change the dealt circuit's shape: the divider's taps and loads, the bridge's load. */
function shapeControls(P) {
  const sp = P.spec;
  if (P.kind === 'bleeder' && sp && sp.chain) {
    const n = sp.chain.length - 1;
    const taps = [...'ABCDEFGH'].slice(0, n);
    const loads = taps.map((t, i) => {
      const on = !(sp.off && sp.off[i]);
      return `<button class="chip ${on ? 'on' : ''}" data-act="practice-load" data-i="${i}" aria-pressed="${on}" title="${on ? 'Take' : 'Put'} the load on ${t} ${on ? 'off' : 'back'}">Load on ${t}</button>`;
    }).join('');
    return `<div class="pshape"><span class="label">Shape</span>
      <button class="chip" data-act="practice-tap-add" ${n >= 7 ? 'disabled' : ''}>+ Add a tap</button>
      <button class="chip" data-act="practice-tap-remove" ${n <= 1 ? 'disabled' : ''}>− Remove a tap</button>${loads}</div>`;
  }
  if (P.kind === 'bridge' && sp && sp.arms) {
    return `<div class="pshape"><span class="label">Shape</span>${sp.load
      ? '<button class="chip on" data-act="practice-bridge-load" aria-pressed="true" title="Take the load out">Load across A–B</button>'
      : '<button class="chip" data-act="practice-bridge-load" aria-pressed="false">Add a load across A–B</button>'}</div>`;
  }
  return '';
}

/** The bridge's question before it's dealt. */
export function bridgeLoadQuestion() {
  return `<form method="dialog" class="pdlg">
    <div class="card-head"><span class="label">Wheatstone bridge</span><h2>Add a load resistor across the middle?</h2></div>
    <p class="help">A load from A to B draws current through the middle, so it's no longer two plain dividers. You'd find R<sub>th</sub> with
      the load taken out (Thevenin), then the load's current, then everything else.</p>
    <div class="pchoices">
      <button class="pchoice" data-practice-kind="bridge" data-load="0"><b>No, just the bridge</b><span>Four arms, V<sub>A</sub>, V<sub>B</sub> and the output.</span></button>
      <button class="pchoice" data-practice-kind="bridge" data-load="1"><b>Yes, add a load</b><span>Adds V<sub>th</sub>, R<sub>th</sub> and the load's current.</span></button>
    </div>
    <div class="row-btns"><button class="btn" value="cancel">Cancel</button></div>
  </form>`;
}

/** The chooser shown by the Practice button. */
export function practiceChooser({ bookDone, boardEmpty, weak = [] }) {
  const opt = (kind, title, desc, disabled = false) => `<button class="pchoice" data-practice-kind="${kind}" ${disabled ? 'disabled' : ''}>
    <b>${esc(title)}</b><span>${esc(desc)}</span></button>`;
  return `<form method="dialog" class="pdlg">
    <div class="card-head"><span class="label">Practice for the final</span><h2>Find every resistor's voltage and current</h2></div>
    <p class="help">All the resistances are given. The meter and values are covered while you work; Check marks your table.</p>
    <div class="pmock"><button class="pchoice" data-act-dlg="mock"><b>Mock final</b><span>One of each: series-parallel, bleeder, bridge.
      No hints; a score and worked solutions at the end.</span></button>
      <label class="ptime"><input type="checkbox" id="mockTimed"> Time me</label></div>
    ${weak.length ? `<div class="pt-group"><h3 class="label">Weak spots</h3><ul class="pweak">${weak.map((w) => `<li><span>${sub(w.cat)} <small>missed ${w.miss}, right ${w.right}</small></span>${
      w.kind ? `<button class="btn" data-practice-kind="${w.kind}" data-weak="1"${w.kind === 'bridge' ? ` data-load="${/Thevenin|load/.test(w.cat) ? 1 : 0}"` : ''}>Practice this</button>` : ''}</li>`).join('')}</ul>
      <button class="link small" data-act-dlg="weak-reset">Clear weak spots</button></div>` : ''}
    <div class="pchoices">
      ${opt('sp', 'Series-parallel', 'A new circuit with 4 or 5 resistors.')}
      ${opt('bleeder', 'Loaded divider (bleeder)', bookDone ? 'Two taps, a bleeder and a load on each tap, with new values.' : "Starts with your book's example (Fig. 6-28).")}
      ${opt('bridge', 'Wheatstone bridge', 'Four arms, the voltage at A and B, and the output.')}
      ${opt('board', 'The circuit on the board', boardEmpty ? 'Draw or load a circuit first.' : 'Whatever you have built, as it is.', boardEmpty)}
    </div>
    <div class="row-btns"><button class="btn" value="cancel">Cancel</button></div>
  </form>`;
}
