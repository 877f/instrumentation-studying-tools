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
export function practicePanel(sheet, P) {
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

  const letter = `<p class="help small pletter">${P.lettering
    ? '<b>Click a junction dot on the board</b> to letter it; click a lettered one to clear it. <button class="link" data-act="practice-letter">Done</button>'
    : `<button class="link" data-act="practice-letter">Letter a point</button> (A, B, …) to be asked its voltage to ground.`}</p>`;
  return `${head}<p class="help">${ask}</p>${sp}${table}${totals}${nodes}${letter}${status}${hint}${work}
    <div class="row-btns pbtns">
      <button class="btn primary" data-act="practice-check">Check</button>
      <button class="btn" data-act="practice-work" title="Tests your numbers against each other (Ohm's law, currents in and out, loops) without using the answers">Check my work</button>
      ${P.shown ? '<button class="btn" data-act="practice-hide">Hide answers</button>' : '<button class="btn" data-act="practice-show">Show answers</button>'}
      ${P.kind !== 'board' ? '<button class="btn" data-act="practice-new">New circuit</button>' : ''}
    </div>${peek}`;
}

/** The chooser shown by the Practice button. */
export function practiceChooser({ bookDone, boardEmpty }) {
  const opt = (kind, title, desc, disabled = false) => `<button class="pchoice" data-practice-kind="${kind}" ${disabled ? 'disabled' : ''}>
    <b>${esc(title)}</b><span>${esc(desc)}</span></button>`;
  return `<form method="dialog" class="pdlg">
    <div class="card-head"><span class="label">Practice for the final</span><h2>Find every resistor's voltage and current</h2></div>
    <p class="help">All the resistances are given. The meter and values are covered while you work; Check marks your table.</p>
    <div class="pchoices">
      ${opt('sp', 'Series-parallel', 'A new circuit with 4 or 5 resistors.')}
      ${opt('bleeder', 'Loaded divider (bleeder)', bookDone ? 'Two taps, a bleeder and a load on each tap, with new values.' : "Starts with your book's example (Fig. 6-28).")}
      ${opt('bridge', 'Wheatstone bridge', 'Four arms, the voltage at A and B, and the output.')}
      ${opt('board', 'The circuit on the board', boardEmpty ? 'Draw or load a circuit first.' : 'Whatever you have built, as it is.', boardEmpty)}
    </div>
    <div class="row-btns"><button class="btn" value="cancel">Cancel</button></div>
  </form>`;
}
