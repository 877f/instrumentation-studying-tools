/* Tool panels under the meter: the Wheatstone bridge now; the divider, Thevenin and others later.
   Pure HTML builders; app.js owns the state and the clicks.

   Two top-bar toggles shape every panel:
     "Let me guess first"  computed answers show "?" with a box, Check and Show me. A guess is right
                           within 1 %. The answer stays revealed until the numbers change (the key
                           includes the value), the way a Req block locks again when you edit it.
     "Show formulas"       once an answer is showing, the formula behind it with this circuit's numbers.
   Hints after a wrong guess are words only, never a formula. */

import { formatEng, parseEng } from '../core/units.js';

export const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const f3 = (x, unit) => formatEng(x, unit, 3);
const r4 = (x) => Number(x.toPrecision(4)).toString();
const Q = { V: 'q-v', A: 'q-i', 'Ω': 'q-r', W: 'q-p' };

/** Formula lines: each line a list of strings and { q: 'v'|'i'|'r'|'p', t }. "_x" becomes a subscript. */
export function eqHTML(lines) {
  const s = (t) => esc(t).replace(/_(\w+)/g, '<sub>$1</sub>');
  return `<div class="eq">${lines.map((l) => `<div>${l.map((x) => (typeof x === 'string' ? s(x)
    : `<span class="q-${x.q}">${s(x.t)}</span>`)).join('')}</div>`).join('')}</div>`;
}
const tv = (q, x, unit) => ({ q, t: f3(x, unit) });

/** Grade a typed guess against the right value: 1 %, with a words-only reason when it's wrong. */
export function gradeAnswer(raw, want, hint) {
  const g = parseEng(String(raw || '').replace(/[−–]/g, '-').trim());
  if (g === null) return { ok: false, msg: 'Type a number, like 4.7k, -455m or 0.25. Units are optional.' };
  const tol = 0.01 * Math.abs(want) + 1e-9;
  if (Math.abs(g - want) <= tol) return { ok: true };
  if (want !== 0 && Math.abs(g + want) <= tol) return { ok: false, msg: 'Right size, wrong sign. Check which side you subtracted from which.' };
  if (want !== 0 && g !== 0 && g / want > 0) {
    const k = Math.round(Math.log10(g / want));
    if (k && Math.abs(g / want / 10 ** k - 1) <= 0.01) {
      return { ok: false, msg: `The digits are right but it's off by a factor of ${10 ** Math.abs(k)}. Check the prefix (k, m, µ).` };
    }
    if (Math.abs(g / want - 1) <= 0.05) return { ok: false, msg: 'Close, but outside 1 %. Keep full digits until the last step.' };
  }
  return { ok: false, msg: hint || 'Not yet. Try again, or press Show me.' };
}

/**
 * One computed answer. ctx: { guessFirst, formulas, guesses, drafts, answers (Map, filled here) }.
 * Returns { html, open } where open is true when the value is showing (so formulas may follow).
 */
export function answerRow(ctx, name, label, value, unit, hint) {
  const key = `${name}|${value.toPrecision(6)}`;
  ctx.answers.set(key, { value, hint });
  const st = ctx.guesses[key];
  const lab = `<span class="alabel">${label}</span>`;
  if (!ctx.guessFirst || (st && st.how !== 'wrong')) {
    const tag = st && st.how === 'checked' ? '<span class="okmark">✓ you got it</span>' : st && st.how === 'shown' ? '<span class="tag">shown</span>' : '';
    return { open: true, html: `<div class="arow">${lab}<b class="aval ${Q[unit] || ''}">${esc(f3(value, unit))}</b>${tag}</div>` };
  }
  return { open: false, html: `<div class="arow guess">${lab}<b class="aval q">?</b>
    <div class="ains"><input class="gin" data-guess-key="${esc(key)}" value="${esc(ctx.drafts[key] || '')}" placeholder="Your answer (${esc(unit)})"
      autocomplete="off" spellcheck="false" autocapitalize="off" aria-label="${esc(label.replace(/<[^>]+>/g, ''))}">
      <button class="btn primary" data-act="guess-check" data-key="${esc(key)}">Check</button>
      <button class="link" data-act="guess-show" data-key="${esc(key)}">Show me</button></div>
    ${st && st.how === 'wrong' ? `<p class="gmsg">${esc(st.msg)}</p>` : ''}</div>` };
}

/* ------------------------------------------------------------------ Wheatstone bridge */

const ROLE_SPOT = { R1: 'top left', R2: 'bottom left', R3: 'top right', R4: 'bottom right' };
const show = (id) => String(id).replace(/\//g, ' › ');

/** a: analyzeBridge() output. unknown: 'R1'…'R4', the resistor to solve for at balance. */
export function bridgePanel(ctx, a, unknown = 'R4') {
  if (!a) return '';
  const { R, roles } = a;
  const cell = (role) => `<div class="bcell"><span>${role}${roles[role] !== role ? ` <small>(${esc(show(roles[role]))})</small>` : ''}</span>
    <b class="q-r">${esc(f3(R[role], 'Ω'))}</b><small>${ROLE_SPOT[role]}</small></div>`;
  let h = `<div class="card-head"><span class="label">Wheatstone bridge</span><span class="model">across ${esc(show(a.supply))}</span></div>
    <p class="help small">Left leg R1 over R2 meet at A; right leg R3 over R4 meet at B. The output is the voltage from A to B.</p>
    <div class="bgrid">${cell('R1')}${cell('R3')}${cell('R2')}${cell('R4')}</div>
    <div class="brat"><span>R1 ÷ R2 = <b>${r4(a.ratios.left)}</b></span><span>R3 ÷ R4 = <b>${r4(a.ratios.right)}</b></span></div>
    <div class="verdict ${a.balanced ? 'go' : 'amber'}"><span class="lamp ${a.balanced ? 'go' : 'amber'}"></span><div><b>${a.balanced ? 'Balanced' : 'Not balanced'}</b>
      <p>${a.balanced ? 'The two ratios match, so A and B sit at the same voltage and the output is 0 V.'
    : 'The ratios differ, so A and B sit at different voltages and the output isn’t 0 V.'}</p></div></div>`;

  const out = answerRow(ctx, 'bridge-out', 'Output V<sub>A</sub> − V<sub>B</sub>', a.output, 'V',
    'Work out A and B as two voltage dividers from the bottom rail, then subtract B from A.');
  h += `<h3 class="eq-h">Output</h3>${out.html}`;
  if (out.open && ctx.formulas) {
    h += eqHTML([
      [{ q: 'v', t: 'V_out' }, ' = ', { q: 'v', t: 'V_s' }, ' × (R2 ÷ (R1 + R2) − R4 ÷ (R3 + R4))'],
      ['  = ', tv('v', a.Vs, 'V'), ` × (${r4(R.R2 / (R.R1 + R.R2))} − ${r4(R.R4 / (R.R3 + R.R4))})`],
      ['  = ', tv('v', a.output, 'V')],
    ]);
  }
  if (out.open && a.loaded) {
    h += `<p class="help small">Something connected from A to B is loading the output: right now A − B is ${esc(f3(a.measured, 'V'))}.
      The formula gives the open-circuit value.</p>`;
  }
  h += '<p class="help small">Check it with the meter: DC volts, red probe on A, black probe on B.</p>';

  const opts = ['R1', 'R2', 'R3', 'R4'].map((r) => `<option value="${r}" ${r === unknown ? 'selected' : ''}>${r}${roles[r] !== r ? ` (${esc(show(roles[r]))})` : ''}</option>`).join('');
  h += `<h3 class="eq-h">Solve for an unknown at balance</h3>
    <label class="field inline"><span>Unknown resistor</span><select data-bridge-unknown aria-label="Unknown resistor">${opts}</select></label>`;
  const want = a.balance[unknown];
  const bal = answerRow(ctx, `bridge-bal-${unknown}`, `${unknown} for balance`, want, 'Ω',
    'At balance the left ratio equals the right ratio. Solve that for the one you don’t know.');
  h += bal.html;
  if (bal.open && ctx.formulas) {
    const rhs = { R1: ['R2', 'R3', 'R4'], R2: ['R1', 'R4', 'R3'], R3: ['R1', 'R4', 'R2'], R4: ['R3', 'R2', 'R1'] }[unknown];
    h += eqHTML([
      [unknown, ' = ', rhs[0], ' × ', rhs[1], ' ÷ ', rhs[2]],
      ['  = ', tv('r', R[rhs[0]], 'Ω'), ' × ', tv('r', R[rhs[1]], 'Ω'), ' ÷ ', tv('r', R[rhs[2]], 'Ω')],
      ['  = ', tv('r', want, 'Ω')],
    ]);
  }
  if (bal.open && !a.balanced && a.settable && a.settable[unknown]) {
    h += `<div class="row-btns"><button class="btn" data-act="bridge-set" data-id="${esc(roles[unknown])}" data-value="${want}">
      Set ${esc(show(roles[unknown]))} to ${esc(f3(want, 'Ω'))}</button></div>`;
  }
  return h;
}
