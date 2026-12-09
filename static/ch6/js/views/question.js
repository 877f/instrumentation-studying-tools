/* HTML for one Chapter 6 problem: the schematic, the answer boxes, the marks after grading, and the worked
   solution. Pure functions of the problem and the student's responses, so tests can read them. No formulas
   appear before Check: the task, labels, placeholders and hint are words only. */

import { renderBoard, bounds } from '../../../circuit/js/views/schematic.js';
import { PREFIX_CHOICES, UNIT_NAME, answerText } from '../core/grade.js';

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
/** "R_TH" → R<sub>TH</sub>, "I_1′" → I<sub>1</sub>′ */
export const sub = (s) => esc(s).replace(/_(\w+)/g, '<sub>$1</sub>');

const ARROW_WORD = { '→': 'right', '←': 'left', '↓': 'down', '↑': 'up' };
const MARK = { right: '✓', wrong: '✗', blank: '✗', unreadable: '?' };

/** The circuit as an SVG, drawn by Circuit Bench. values: Map id → { i, v } to show currents and drops. */
export function schematicSVG(circuit, { values, label = 'Circuit diagram', cls = '' } = {}) {
  const b = bounds(circuit);
  const pad = 10;
  const vb = `${b.x0 - pad} ${b.y0 - pad} ${b.x1 - b.x0 + 2 * pad} ${b.y1 - b.y0 + 2 * pad}`;
  return `<svg class="board c6-board ${cls}" viewBox="${vb}" role="img" aria-label="${esc(label)}" preserveAspectRatio="xMidYMid meet">
    ${renderBoard({ circuit, values })}</svg>`;
}

/** Words for the schematic's aria label: every part and its value. */
function describe(circuit) {
  const parts = circuit.components.filter((c) => c.type === 'resistor' || c.type === 'vsource')
    .map((c) => `${c.id} ${c.unknown ? 'unknown' : c.type === 'resistor' ? `${c.params.R} ohms` : `${c.params.V} volts`}`);
  return `Circuit: ${parts.join(', ')}`;
}

function choiceLabel(options) {
  if (options.some((o) => ARROW_WORD[o])) return 'Direction';
  if (options.some((o) => /end \+/.test(o))) return 'Which end is +';
  if (options.some((o) => /higher/.test(o))) return 'Which point is higher';
  return 'Pick one';
}

/** One part's input. resp: what was typed or picked; locked after grading. */
function partHTML(ask, part, i, resp, locked) {
  const key = `${esc(ask.id)}-${i}`;
  const dis = locked ? ' disabled' : '';
  if (part.kind === 'num') {
    const r = resp || {};
    const opts = PREFIX_CHOICES[part.unit];
    const pick = r.prefix ?? '';
    return `<div class="ansrow c6-num">
        <input id="c6-${key}" data-ask="${esc(ask.id)}" data-part="${i}" type="text" autocomplete="off" autocapitalize="off"
          autocorrect="off" spellcheck="false" enterkeyhint="next" value="${esc(r.text || '')}"
          placeholder="Size, in ${UNIT_NAME[part.unit]}" aria-label="${esc(ask.label)}: size"${dis}>
        <select class="c6-unit" data-ask="${esc(ask.id)}" data-part="${i}" aria-label="${esc(ask.label)}: unit"${dis}>${opts.map(([p, lab]) =>
          `<option value="${esc(p)}"${p === pick ? ' selected' : ''}>${esc(lab)}</option>`).join('')}</select>
      </div>`;
  }
  if (part.kind === 'choice') {
    const lab = choiceLabel(part.options);
    return `<label class="c6-choice"><span>${esc(lab)}</span>
      <select data-ask="${esc(ask.id)}" data-part="${i}" aria-label="${esc(ask.label)}: ${esc(lab.toLowerCase())}"${dis}>
        <option value="">Pick…</option>${part.options.map((o) => `<option value="${esc(o)}"${resp === o ? ' selected' : ''}>${
          esc(ARROW_WORD[o] ? `${o} ${ARROW_WORD[o]}` : o)}</option>`).join('')}</select></label>`;
  }
  const ticked = new Set(resp || []);
  return `<fieldset class="c6-ticks"><legend class="sr-only">${esc(ask.label)}</legend>${part.options.map((o) => `<label class="c6-tick">
      <input type="checkbox" data-ask="${esc(ask.id)}" data-part="${i}" value="${esc(o.id)}"${ticked.has(o.id) ? ' checked' : ''}${dis}>
      <span>${esc(o.text)}</span></label>`).join('')}</fieldset>`;
}

/** After grading: each part's mark, what it was read as, the right answer, and any note. */
function partResult(part, g) {
  const ok = g.status === 'right';
  const what = part.kind === 'num' ? 'Size' : part.kind === 'choice' ? choiceLabel(part.options) : 'Statements';
  return `<li class="${ok ? 'ok' : 'no'}"><b>${MARK[g.status] || '✗'} ${esc(what)}</b>${
    ok ? (g.readAs ? ` <span class="mono">${esc(g.readAs)}</span>` : '')
      : ` · right answer: <span class="mono">${esc(answerText(part))}</span>${g.readAs && part.kind === 'num' ? ` <small>(you: ${esc(g.readAs)})</small>` : ''}`}${
    g.note ? `<small class="c6-note">${esc(g.note)}</small>` : ''}</li>`;
}

/**
 * The answer boxes. responses: { askId: { partIndex: value } }. graded: { askId: { right, parts } } after Check
 * (or in review), else null. reveal: show the right answers without grading (Show solution).
 */
export function asksHTML(problem, responses = {}, graded = null, reveal = false) {
  return problem.asks.map((a) => {
    const g = graded && graded[a.id];
    const state = g ? (g.right ? 'c6-good' : 'c6-bad') : reveal ? 'c6-rev' : '';
    return `<div class="pfield c6-ask ${state}" data-cell="${esc(a.id)}">
      <label class="c6-ask-label" for="c6-${esc(a.id)}-0">${sub(a.label)}</label>
      ${a.parts.map((p, i) => `<div class="c6-part${g ? (g.parts[i].status === 'right' ? ' c6-ok' : ' c6-no') : ''}">${
        partHTML(a, p, i, (responses[a.id] || {})[i], !!(g || reveal))}</div>`).join('')}
      ${g ? `<ul class="c6-marks">${a.parts.map((p, i) => partResult(p, g.parts[i])).join('')}</ul>`
        : reveal ? `<p class="c6-fix">Answer: <span class="mono">${a.parts.map((p) => esc(answerText(p))).join(' · ')}</span></p>` : ''}
    </div>`;
  }).join('');
}

/** The question: what to find, the circuit, any extra givens. */
export function questionHTML(problem) {
  return `<p class="qtext c6-task">${sub(problem.task)}</p>
    <figure class="c6-fig">${schematicSVG(problem.circuit, { label: describe(problem.circuit) })}</figure>
    ${problem.givens && problem.givens.length ? `<ul class="c6-givens">${problem.givens.map((g) =>
      `<li><span>${sub(g.label)}:</span> <b class="mono">${esc(g.text)}</b></li>`).join('')}</ul>` : ''}`;
}

/** The worked solution: every step, every intermediate value, with the formula and units. */
export function solutionHTML(problem, { open = true } = {}) {
  const line = (l) => (l.eq ? `<p class="c6-eq">${sub(l.eq)}</p>`
    : l.note ? `<p class="c6-check">${sub(l.note)}</p>`
      : l.keep ? `<p class="c6-keep">${sub(l.keep)}</p>` : `<p>${sub(l.t)}</p>`);
  return `<details class="face solution c6-solution"${open ? ' open' : ''}><summary>Worked solution</summary>
    <p class="c6-round">Values are shown to 3 significant figures. The math behind them keeps every digit, and only the final answer is rounded.</p>
    ${problem.steps.map((s) => `<section class="c6-step"><h3>${sub(s.title)}</h3>
      ${s.figure ? `<figure class="c6-fig small">${schematicSVG(s.figure.circuit, { values: s.figure.values, label: s.title })}</figure>` : ''}
      ${s.lines.map(line).join('')}</section>`).join('')}
  </details>`;
}

/** Read the student's responses from the page. */
export function readResponses(root, problem) {
  const out = {};
  for (const a of problem.asks) {
    const r = (out[a.id] = {});
    a.parts.forEach((p, i) => {
      const sel = `[data-ask="${CSS.escape(a.id)}"][data-part="${i}"]`;
      if (p.kind === 'num') {
        r[i] = { text: root.querySelector(`input${sel}`).value.trim(), prefix: root.querySelector(`select${sel}`).value };
      } else if (p.kind === 'choice') {
        r[i] = root.querySelector(`select${sel}`).value;
      } else {
        r[i] = [...root.querySelectorAll(`input${sel}:checked`)].map((x) => x.value);
      }
    });
  }
  return out;
}
