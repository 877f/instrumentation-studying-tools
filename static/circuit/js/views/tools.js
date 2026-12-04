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

/* ------------------------------------------------------------------ loaded divider and bleeder */

/** a: analyzeDivider() output. */
export function dividerPanel(ctx, a) {
  if (!a) return '';
  const id = (x) => esc(show(x));
  const head = `<div class="card-head"><span class="label">${a.kind === 'divider' ? 'Loaded divider' : 'Load'}</span>
    <span class="model">load: ${id(a.load)}</span></div>`;
  if (a.kind === 'load') {
    return `${head}<p class="help small">${id(a.load)} is marked as the load. The divider panel needs it across the bottom of a divider:
      supply + → one resistor → the load (and any bleeder across it) → supply −.</p>
      <div class="arow"><span class="alabel">Across the load</span><b class="aval q-v">${esc(f3(a.VL, 'V'))}</b></div>
      <div class="arow"><span class="alabel">Through the load</span><b class="aval q-i">${esc(f3(a.IL, 'A'))}</b></div>
      <div class="arow"><span class="alabel">Load power</span><b class="aval q-p">${esc(f3(a.PL, 'W'))}</b></div>`;
  }
  const div = a.kind === 'divider';
  let h = `${head}<p class="help small">${id(a.top)} on top${div ? `, ${id(a.bleeder)} the bleeder` : ''}, ${id(a.load)} the load${div ? ' in parallel with the bleeder' : ''}.</p>`;
  const F = ctx.formulas;
  const row = (name, label, value, unit, hint, lines) => {
    const r = answerRow(ctx, name, label, value, unit, hint);
    return { ...r, html: r.html + (r.open && F && lines ? eqHTML(lines) : '') };
  };
  const vs = (x) => tv('v', x, 'V'), rr = (x) => tv('r', x, 'Ω'), ii = (x) => tv('i', x, 'A');

  const nl = a.VoutNL === null ? null : row('div-vnl', 'V<sub>out</sub> with no load', a.VoutNL, 'V',
    div ? 'Take the load away and it’s a plain two-resistor divider.' : 'With no load connected, no current flows through the top resistor.',
    div ? [[{ q: 'v', t: 'V_out' }, ' = ', { q: 'v', t: 'V_s' }, ' × R_B ÷ (R1 + R_B)'],
      ['  = ', vs(a.VsNL), ' × ', rr(a.RB), ' ÷ (', rr(a.R1), ' + ', rr(a.RB), ')'], ['  = ', vs(a.VoutNL)]]
      : [[{ q: 'v', t: 'V_out' }, ' = ', { q: 'v', t: 'V_s' }, '  (no current, so no drop across ', a.top, ')'], ['  = ', vs(a.VoutNL)]]);
  const ld = row('div-vl', 'V<sub>out</sub> with the load', a.Vout, 'V',
    div ? 'Combine the bleeder and the load in parallel first. Then it’s a divider again.' : 'The top resistor and the load are in series: a divider.',
    div ? [['R_B || R_L = (R_B × R_L) ÷ (R_B + R_L) = ', rr(a.Rp)],
      [{ q: 'v', t: 'V_out' }, ' = ', { q: 'v', t: 'V_s' }, ' × (R_B || R_L) ÷ (R1 + R_B || R_L)'],
      ['  = ', vs(a.Vs), ' × ', rr(a.Rp), ' ÷ (', rr(a.R1), ' + ', rr(a.Rp), ') = ', vs(a.Vout)]]
      : [[{ q: 'v', t: 'V_out' }, ' = ', { q: 'v', t: 'V_s' }, ' × R_L ÷ (R1 + R_L)'],
        ['  = ', vs(a.Vs), ' × ', rr(a.RL), ' ÷ (', rr(a.R1), ' + ', rr(a.RL), ') = ', vs(a.Vout)]]);
  h += `<h3 class="eq-h">Output voltage</h3>${nl ? nl.html : ''}${ld.html}`;
  if (nl && nl.open && ld.open && a.drop !== null) {
    const pct = a.VoutNL ? (100 * a.drop) / a.VoutNL : 0;
    h += `<p class="help small">Connecting ${id(a.load)} pulls V<sub>out</sub> down by ${esc(f3(a.drop, 'V'))} (${pct.toFixed(1)} %).</p>`;
  }

  h += '<h3 class="eq-h">Currents</h3>';
  if (div) {
    h += row('div-ib', 'Bleeder current I<sub>B</sub>', a.IB, 'A', 'The bleeder has the output voltage across it. Ohm’s law.',
      [[{ q: 'i', t: 'I_B' }, ' = ', { q: 'v', t: 'V_out' }, ' ÷ R_B = ', vs(a.Vout), ' ÷ ', rr(a.RB), ' = ', ii(a.IB)]]).html;
  }
  h += row('div-il', 'Load current I<sub>L</sub>', a.IL, 'A', 'The load has the output voltage across it too. Ohm’s law.',
    [[{ q: 'i', t: 'I_L' }, ' = ', { q: 'v', t: 'V_out' }, ' ÷ R_L = ', vs(a.Vout), ' ÷ ', rr(a.RL), ' = ', ii(a.IL)]]).html;
  h += row('div-it', `Total current I<sub>T</sub> <small>(through ${id(a.top)})</small>`, a.IT, 'A',
    div ? 'Everything that flows down the bleeder and the load came through the top resistor.' : 'In series, the load current is the total current.',
    div ? [[{ q: 'i', t: 'I_T' }, ' = ', { q: 'i', t: 'I_B' }, ' + ', { q: 'i', t: 'I_L' }, ' = ', ii(a.IB), ' + ', ii(a.IL), ' = ', ii(a.IT)]]
      : [[{ q: 'i', t: 'I_T' }, ' = ', { q: 'i', t: 'I_L' }, ' = ', ii(a.IT)]]).html;

  if (ld.open) {
    const rows = a.whatIf.filter((w) => w.Vout !== null).map((w) => `<tr${w.RL !== null && Math.abs(w.RL - a.RL) < 1e-9 * a.RL ? ' class="now"' : ''}>
      <td>${w.RL === null ? 'no load' : `<span class="q-r">${esc(f3(w.RL, 'Ω'))}</span>`}</td><td class="q-v">${esc(f3(w.Vout, 'V'))}</td></tr>`).join('');
    h += `<h3 class="eq-h">Other loads</h3><table class="whatif"><thead><tr><th>R<sub>L</sub></th><th>V<sub>out</sub></th></tr></thead><tbody>${rows}</tbody></table>
      <p class="help small">The smaller the load resistance, the more it pulls the output down. Change ${id(a.load)} to try your own.</p>`;
  }
  return h;
}
