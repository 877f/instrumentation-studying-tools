/* Tool panels under the meter: the Wheatstone bridge now; the divider, Thevenin and others later.
   Pure HTML builders; app.js owns the state and the clicks.

   Two top-bar toggles shape every panel:
     "Let me guess first"  computed answers show "?" with a box, Check and Show me. A guess is right
                           within 1 %. The answer stays revealed until the numbers change (the key
                           includes the value), the way a Req block locks again when you edit it.
     "Show formulas"       once an answer is showing, the formula behind it with this circuit's numbers.
   Hints after a wrong guess are words only, never a formula. */

import { formatEng, parseEng } from '../core/units.js';
import { DIGITS as CC_DIGITS, MULT as CC_MULT, TOL as CC_TOL, SWATCH, decode as ccDecode, encode as ccEncode } from '../core/colorcode.js';

export const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const f3 = (x, unit) => formatEng(x, unit, 3);
const r4 = (x) => Number(x.toPrecision(4)).toString();
const Q = { V: 'q-v', A: 'q-i', 'Ω': 'q-r', W: 'q-p' };

/** Formula lines: each line a list of strings and { q: 'v'|'i'|'r'|'p', t }. "_x" becomes a subscript. */
export function eqHTML(lines) {
  const s = (t) => esc(t).replace(/_(\w+)/g, '<sub>$1</sub>').replace(/\^\(([^)]*)\)/g, '<sup>$1</sup>');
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
    <div class="ains"><input class="gin" data-guess-key="${esc(key)}" value="${esc(ctx.drafts[key] || '')}" placeholder="Answer in ${esc(unit)}"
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
    <b class="q-r">${esc(a.settable && !a.settable[role] ? formatEng(R[role], 'Ω', 5) : f3(R[role], 'Ω'))}</b><small>${ROLE_SPOT[role]}</small></div>`;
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

/* ------------------------------------------------------------------ Thevenin */

/** The Thevenin equivalent drawn small: V_th, R_th, terminals A and B, and the load if there is one. */
function equivSVG(th) {
  const vt = esc(f3(th.Vth, 'V')), rt = esc(Number.isFinite(th.Rth) ? f3(th.Rth, 'Ω') : '∞');
  const zig = (x0, y) => `M${x0} ${y}l5 -8 10 16 10 -16 10 16 10 -16 10 16 5 -8`;
  const vzig = (x, y0) => `M${x} ${y0}l-8 5 16 10 -16 10 16 10 -16 10 16 10 -8 5`;
  const load = th.load;
  return `<svg class="equiv" viewBox="0 0 330 150" role="img" aria-label="Thevenin equivalent: ${vt} in series with ${rt}${load ? `, driving ${esc(load.id)}` : ''}">
    <path class="ln" d="M90 57V25H140"/><path class="ln" d="${zig(140, 25)}"/><path class="ln" d="M200 25H250M90 93V125H250"/>
    <circle class="ln" cx="90" cy="75" r="18"/><path class="ln thin" d="M90 64v8M86 68h8M86 83h8"/>
    <circle class="term" cx="250" cy="25" r="5"/><circle class="term" cx="250" cy="125" r="5"/>
    <text class="tl" x="250" y="12" text-anchor="middle">A</text><text class="tl" x="250" y="145" text-anchor="middle">B</text>
    <text class="vt" x="64" y="72" text-anchor="end">V<tspan class="sub" dy="3">th</tspan></text>
    <text class="vv" x="64" y="92" text-anchor="end">${vt}</text>
    <text class="rt" x="170" y="12" text-anchor="middle">R<tspan class="sub" dy="3">th</tspan><tspan dy="-3" dx="4">${rt}</tspan></text>
    ${load ? `<path class="ln" d="M255 25H300V45M300 105V125H255"/><path class="ln" d="${vzig(300, 45)}"/>
      <text class="rt" x="288" y="70" text-anchor="end">R<tspan class="sub" dy="3">L</tspan></text>
      <text class="rv" x="288" y="88" text-anchor="end">${esc(f3(load.R, 'Ω'))}</text>` : ''}
  </svg>`;
}

/**
 * input: { can: { load, probes }, mode: 'load'|'probes'|null, th, aName, bName }.
 * step: the step shown on the board (1–5) or null.
 */
export function theveninPanel(ctx, input, step) {
  const { can, mode, th } = input;
  let h = `<div class="card-head"><span class="label">Thevenin equivalent</span>
    <button class="close" data-act="th-close" aria-label="Close Thevenin" title="Close">×</button></div>`;
  const opts = [['load', can.load ? `Across the load (${esc(show(input.loadId))})` : 'Across the load (mark one first)'],
    ['probes', can.probes ? 'Between the probes (red is A)' : 'Between the probes (place both first)']];
  h += `<label class="field inline"><span>Terminals</span><select data-th-terms aria-label="Thevenin terminals">${opts.map(([v, l]) =>
    `<option value="${v}" ${mode === v ? 'selected' : ''} ${can[v] ? '' : 'disabled'}>${l}</option>`).join('')}</select></label>`;
  if (!mode) {
    return `${h}<p class="help">Pick the two points to look into. Tick <b>This is the load</b> on a resistor (its two ends become A and B),
      or put both meter probes on the two points you want (red is A, black is B).</p>`;
  }
  if (th.error) return `${h}<div class="verdict amber"><span class="lamp amber"></span><div><b>Can’t find it here</b><p>${esc(th.error)}</p></div></div>`;
  const F = ctx.formulas;
  const btn = (n) => `<button class="stepbtn ${step === n ? 'on' : ''}" data-act="th-step" data-step="${n}" aria-pressed="${step === n}"
    title="Show this step on the board">${n}</button>`;
  h += `<p class="help small">A is ${esc(input.aName)}, B is ${esc(input.bName)}. Tap a step number to see it on the board.</p><ol class="thsteps">`;

  h += `<li>${btn(1)}<div><b>Remove the load.</b> ${th.load ? `${esc(show(th.load.id))} comes out, leaving A and B open.`
    : 'No part marked as the load sits across A–B, so nothing comes out.'}</div></li>`;

  const vth = answerRow(ctx, 'th-vth', 'V<sub>th</sub>', th.Vth, 'V',
    'With the load gone, nothing draws current at A–B. Work out the voltage at A and at B from ground, then subtract.');
  h += `<li>${btn(2)}<div><b>Find the open-circuit voltage.</b> With A and B open, the voltage from A to B is V<sub>th</sub>.${vth.html}
    ${vth.open && F ? eqHTML([[{ q: 'v', t: 'V_th' }, ' = ', { q: 'v', t: 'V_A' }, ' − ', { q: 'v', t: 'V_B' }, ' = ', tv('v', th.VA, 'V'), ' − ',
    tv('v', th.VB, 'V'), ' = ', tv('v', th.Vth, 'V')]]) : ''}</div></li>`;

  const zs = th.zeroed.map((z) => `${esc(show(z.id))} → ${z.how === 'short' ? `a short${z.r ? ` (its ${esc(f3(z.r, 'Ω'))} internal resistance stays)` : ''}`
    : 'an open'}`).join('; ');
  h += `<li>${btn(3)}<div><b>Short the sources.</b> Every voltage source becomes a short, every current source an open: ${zs}.</div></li>`;

  let rth = { open: true, html: `<div class="arow"><span class="alabel">R<sub>th</sub></span><b class="aval q-r">∞ (open)</b></div>` };
  if (Number.isFinite(th.Rth)) {
    rth = answerRow(ctx, 'th-rth', 'R<sub>th</sub>', th.Rth, 'Ω',
      'With the sources shorted, see how the resistors connect between A and B: series, parallel, or a mix. Combine them.');
  }
  h += `<li>${btn(4)}<div><b>Find the resistance.</b> Looking into A–B with the sources shorted, the resistance is R<sub>th</sub>.${rth.html}
    ${rth.open && F && Number.isFinite(th.Rth) ? eqHTML([[{ q: 'r', t: 'R_th' }, ' = ', { q: 'v', t: 'V_test' }, ' ÷ ', { q: 'i', t: 'I_test' }, ' = ',
    tv('v', th.Rth, 'V'), ' ÷ ', { q: 'i', t: '1 A' }, ' = ', tv('r', th.Rth, 'Ω')], ['(the tool pushes a 1 A test current into A)']]) : ''}</div></li>`;

  h += `<li>${btn(5)}<div><b>The equivalent.</b> `;
  if (!(vth.open && rth.open)) {
    h += 'Work out V<sub>th</sub> and R<sub>th</sub> first.</div></li></ol>';
  } else {
    h += `V<sub>th</sub> in series with R<sub>th</sub> acts exactly like the whole circuit at A–B.${equivSVG(th)}`;
    if (th.withLoad) {
      const il = answerRow(ctx, 'th-il', `Load current I<sub>L</sub> <small>(${esc(show(th.load.id))} back on)</small>`, Math.abs(th.withLoad.IL), 'A',
        'One loop: V_th drives R_th and the load in series.');
      const vl = answerRow(ctx, 'th-vl', 'Load voltage V<sub>L</sub>', Math.abs(th.withLoad.VL), 'V',
        'The equivalent and the load make a voltage divider.');
      h += il.html + (il.open && F ? eqHTML([[{ q: 'i', t: 'I_L' }, ' = ', { q: 'v', t: 'V_th' }, ' ÷ (', { q: 'r', t: 'R_th' }, ' + ', { q: 'r', t: 'R_L' }, ')'],
        ['  = ', tv('v', Math.abs(th.Vth), 'V'), ' ÷ (', tv('r', th.Rth, 'Ω'), ' + ', tv('r', th.load.R, 'Ω'), ') = ', tv('i', Math.abs(th.withLoad.IL), 'A')]]) : '');
      h += vl.html + (vl.open && F ? eqHTML([[{ q: 'v', t: 'V_L' }, ' = ', { q: 'i', t: 'I_L' }, ' × ', { q: 'r', t: 'R_L' }, ' = ',
        tv('i', Math.abs(th.withLoad.IL), 'A'), ' × ', tv('r', th.load.R, 'Ω'), ' = ', tv('v', Math.abs(th.withLoad.VL), 'V')]]) : '');
      const act = th.withLoad.actual;
      if (il.open && act && Math.abs(Math.abs(act.IL) - Math.abs(th.withLoad.IL)) <= 1e-6 * Math.abs(th.withLoad.IL) + 1e-12) {
        h += `<p class="okline"><span class="lamp go"></span> Matches the full circuit: ${esc(show(th.load.id))} carries ${esc(f3(Math.abs(act.IL), 'A'))}.</p>`;
      }
    } else if (th.IN !== null) {
      h += '<p class="help small">Mark a resistor across A–B as the load to see its current from the equivalent.</p>';
    }
    h += '</div></li></ol>';
  }
  if (th.limited.length) {
    h += `<p class="help small">${esc(th.limited.join(', '))} ${th.limited.length > 1 ? 'are' : 'is'} in current limit right now. Thevenin treats every supply
      as a plain voltage source, so these numbers assume it holds its set voltage.</p>`;
  }
  h += `<div class="row-btns">${step ? '<button class="btn primary" data-act="th-done">Back to editing</button>'
    : '<button class="btn" data-act="th-step" data-step="1">Show the steps on the board</button>'}</div>`;
  return h;
}

/** The collapsed Thevenin card. */
export function theveninClosed() {
  return `<div class="card-head"><span class="label">Thevenin equivalent</span><button class="btn" data-act="th-open">Open</button></div>
    <p class="help small">Replace everything feeding two points with one source and one resistor, step by step.</p>`;
}

/* ------------------------------------------------------------------ total resistance and total current */

const rName = (e) => (e.kind === 'leaf' ? show(e.id) : e.alias === 'R_T' ? 'R_T' : `R_${e.alias.slice(1)}`);

/** The collapsed R_T card. */
export function totalsClosed() {
  return `<div class="card-head"><span class="label">Total resistance</span><button class="btn" data-act="rt-open">Show R<sub>T</sub></button></div>
    <p class="help small">R<sub>T</sub> and I<sub>T</sub> for the circuit on the board, with each step of combining lit up on the board.</p>`;
}

/**
 * red: reduceCircuit() output, or { ok: false, message }. step: the step lit on the board (0-based) or null.
 * R_T first (a guess when "Let me guess first" is on); once it's showing, the steps from the far end and I_T.
 */
export function totalsPanel(ctx, red, step) {
  let h = `<div class="card-head"><span class="label">Total resistance and current</span>
    <button class="close" data-act="rt-close" aria-label="Close total resistance" title="Close">×</button></div>`;
  if (!red.ok) return `${h}<div class="verdict amber"><span class="lamp amber"></span><div><b>Can’t combine this one</b><p>${esc(red.message)}</p></div></div>`;
  const F = ctx.formulas;
  const src = esc(show(red.source.id));
  const rt = answerRow(ctx, 'rt-rt', 'R<sub>T</sub>', red.RT, 'Ω',
    'Start at the end farthest from the supply. Combine parallel groups and series pairs until one resistance is left.');
  h += `<p class="help small">The resistance ${src} sees across its terminals.</p>${rt.html}`;
  if (!rt.open) return h;

  const idle = [...red.leaves].filter(([, l]) => l.idle).map(([id]) => esc(show(id)));
  if (idle.length) {
    h += `<p class="help small">${idle.join(', ')} ${idle.length > 1 ? 'carry' : 'carries'} no current (shorted, or hanging off one end), so
      ${idle.length > 1 ? 'they’re' : 'it’s'} left out.</p>`;
  }
  if (!red.steps.length) {
    h += `<p class="help small">Only ${esc(show(red.root.id))} is in the path, so R<sub>T</sub> is just ${esc(show(red.root.id))}.</p>`;
  } else {
    const btn = (i) => `<button class="stepbtn ${step === i ? 'on' : ''}" data-act="rt-step" data-step="${i}" aria-pressed="${step === i}"
      title="Light this step’s parts on the board">${i + 1}</button>`;
    h += `<h3 class="eq-h">Combine from the far end</h3><p class="help small">Tap a step number to light its parts on the board.</p><ol class="thsteps">`;
    red.steps.forEach((s, i) => {
      // the mono font draws ∥ as a solid block, so it goes in its own span (sans, see editor.css)
      const kids = s.kids.map(rName).flatMap((k, j) => (j ? [s.kind === 'series' ? ' + ' : { q: 'par', t: ' ∥ ' }, k] : [k]));
      const lines = [[{ q: 'r', t: rName(s) }, ' = ', ...kids, ' = ', tv('r', s.R, 'Ω')]];
      if (F) {
        const v = s.kids.map((k) => tv('r', k.R, 'Ω'));
        if (s.kind === 'series') lines.push(['  = ', ...v.flatMap((x, j) => (j ? [' + ', x] : [x]))]);
        else if (v.length === 2) lines.push(['  = (', v[0], ' × ', v[1], ') ÷ (', v[0], ' + ', v[1], ')']);
        else lines.push(['  = 1 ÷ (', ...v.flatMap((x, j) => [j ? ' + 1 ÷ ' : '1 ÷ ', x]), ')']);
      }
      h += `<li>${btn(i)}<div><b>${s.kind === 'series' ? 'Series' : 'Parallel'}.</b>${eqHTML(lines)}</div></li>`;
    });
    h += '</ol>';
    const last = red.steps.length - 1;
    h += `<div class="row-btns">${step === null ? '<button class="btn" data-act="rt-step" data-step="0">Light the steps on the board</button>'
      : `${step < last ? `<button class="btn" data-act="rt-step" data-step="${step + 1}">Next step</button>` : ''}
        <button class="btn primary" data-act="rt-done">Done</button>`}</div>`;
  }

  const r = red.source.r;
  const it = answerRow(ctx, 'rt-it', 'I<sub>T</sub>', red.IT, 'A', r > 0
    ? 'The supply voltage divided by the total resistance plus the supply’s own internal resistance.'
    : 'The supply voltage divided by the total resistance.');
  h += `<h3 class="eq-h">Total current</h3><p class="help small">The current ${src} sends out.</p>${it.html}`;
  if (it.open && F) {
    h += eqHTML(r > 0
      ? [[{ q: 'i', t: 'I_T' }, ' = ', { q: 'v', t: 'V_S' }, ' ÷ (', { q: 'r', t: 'R_T' }, ' + ', { q: 'r', t: 'r' }, ')'],
        ['  = ', tv('v', red.source.V, 'V'), ' ÷ (', tv('r', red.RT, 'Ω'), ' + ', tv('r', r, 'Ω'), ') = ', tv('i', red.IT, 'A')]]
      : [[{ q: 'i', t: 'I_T' }, ' = ', { q: 'v', t: 'V_S' }, ' ÷ ', { q: 'r', t: 'R_T' }, ' = ', tv('v', red.source.V, 'V'), ' ÷ ',
        tv('r', red.RT, 'Ω'), ' = ', tv('i', red.IT, 'A')]]);
  }
  return h;
}

/* ------------------------------------------------------------------ potentiometer */

/** a: potUse() output. */
export function potPanel(ctx, a) {
  if (!a || a.mode === 'other') return '';
  const pct = Math.round(a.pos * 100);
  let h = `<div class="card-head"><span class="label">Potentiometer</span><span class="model">${esc(show(a.id))} · ${esc(f3(a.R, 'Ω'))}</span></div>`;
  if (a.mode === 'divider') {
    h += `<p class="help small">Used as a <b>voltage divider</b>: both ends are across ${esc(f3(Math.abs(a.Vab), 'V'))}, and the output is at the wiper,
      ${pct} % of the way from end a. Drag the wiper arrow on the board, or use the slider in its settings.</p>`;
    const row = answerRow(ctx, 'pot-vw', 'Wiper to end b', a.Vwb, 'V',
      'The wiper splits the track into two resistors in series. The output is across the piece between the wiper and end b.');
    h += row.html;
    if (row.open && ctx.formulas) {
      h += eqHTML([[{ q: 'v', t: 'V_wb' }, ' = ', { q: 'v', t: 'V_ab' }, ' × ', { q: 'r', t: 'R_wb' }, ' ÷ ', { q: 'r', t: 'R' }],
        ['  = ', tv('v', a.Vab, 'V'), ' × ', tv('r', a.Rwb, 'Ω'), ' ÷ ', tv('r', a.R, 'Ω'), ' = ', tv('v', a.formula, 'V')]]);
    }
    if (a.wiperOpen) {
      h += `<p class="help small"><b>Nothing is wired to the wiper.</b> The current runs the whole track, a fixed ${esc(f3(a.R, 'Ω'))} from end to end,
        so moving the wiper changes only the voltage at the wiper. Every current and every other voltage on the board stays the same.</p>`;
    }
    if (row.open && a.loaded) {
      h += `<p class="help small">Something on the wiper draws current, so the output is ${esc(f3(a.Vwb, 'V'))} instead of the unloaded
        ${esc(f3(a.formula, 'V'))}. The Thevenin card shows why.</p>`;
    }
  } else {
    const other = a.end === 'a' ? 'b' : 'a';
    h += `<p class="help small">Used as a <b>rheostat</b> (a variable resistor): only end ${a.end} and the wiper carry current; end ${other}
      is ${a.tied ? 'tied to the wiper' : 'left open'}. Turning it changes the resistance, so it changes the current.</p>`;
    const row = answerRow(ctx, 'pot-reff', `Resistance in use (${a.end} to wiper)`, a.Reff, 'Ω',
      'Only the piece of track between the used end and the wiper carries current. Take that fraction of the full resistance.');
    h += row.html;
    if (row.open && ctx.formulas) {
      h += eqHTML([[{ q: 'r', t: 'R' }, ` = fraction × `, { q: 'r', t: 'R_total' }, ' = ', `${(+a.frac.toFixed(3)).toString()}`, ' × ', tv('r', a.R, 'Ω'), ' = ', tv('r', a.Reff, 'Ω')]]);
    }
    h += `<div class="arow"><span class="alabel">Current through it</span><b class="aval q-i">${esc(f3(a.I, 'A'))}</b></div>
      <p class="help small">End to end it goes from about 0 Ω to ${esc(f3(a.R, 'Ω'))}. Keep a fixed resistor in series so it can’t become a short.</p>`;
  }
  return h;
}

/* ------------------------------------------------------------------ LED and its series resistor */

/**
 * a: { id, color, Vf, Irated, Imax, state: 'lit'|'dark'|'burned', burned, I, V, series (resistor id or null),
 *      calc: ledResistor() output, vs, iF } built by app.js.
 */
export function ledPanel(ctx, a) {
  if (!a) return '';
  const st = a.state === 'burned' ? `<b class="bad">burned out</b> (${a.burned === 'reversed' ? 'reverse breakdown' : 'too much current'})`
    : a.state === 'lit' ? `lit, <span class="q-i">${esc(f3(a.I, 'A'))}</span> (rated ${esc(f3(a.Irated, 'A'))}, max ${esc(f3(a.Imax, 'A'))})`
      : 'dark: below its forward voltage, or in backwards';
  let h = `<div class="card-head"><span class="label">LED</span><span class="model">${esc(show(a.id))} · ${esc(a.color)} · V<sub>f</sub> ${esc(f3(a.Vf, 'V'))}</span></div>
    <p class="help small">Right now it’s ${st}.${a.state === 'burned' ? ' Fix the circuit, then press Replace LED in its settings.' : ''}</p>
    <h3 class="eq-h">Series resistor calculator</h3>
    <div class="lcalc"><label class="field"><span>Supply V<sub>s</sub></span><input class="num lcin" data-led-calc="vs" value="${esc(f3(a.vs, 'V'))}" autocomplete="off" spellcheck="false"></label>
      <label class="field"><span>LED current I<sub>f</sub></span><input class="num lcin" data-led-calc="if" value="${esc(f3(a.iF, 'A'))}" autocomplete="off" spellcheck="false"></label></div>`;
  const c = a.calc;
  if (c.error) return `${h}<p class="gmsg">${esc(c.error)}</p>`;
  const row = answerRow(ctx, 'led-r', 'Series resistor R', c.R, 'Ω',
    'The resistor drops whatever the LED doesn’t. Find that voltage, then Ohm’s law with the current you want.');
  h += row.html;
  if (row.open && ctx.formulas) {
    h += eqHTML([[{ q: 'r', t: 'R' }, ' = (', { q: 'v', t: 'V_s' }, ' − ', { q: 'v', t: 'V_f' }, ') ÷ ', { q: 'i', t: 'I_f' }],
      ['  = (', tv('v', a.vs, 'V'), ' − ', tv('v', a.Vf, 'V'), ') ÷ ', tv('i', a.iF, 'A'), ' = ', tv('r', c.R, 'Ω')]]);
  }
  if (row.open) {
    const pw = (w) => (w < 1 ? `${{ 0.125: '⅛', 0.25: '¼', 0.5: '½' }[w]} W` : `${w} W`);
    h += `<div class="arow"><span class="alabel">Next standard value up</span><b class="aval q-r">${esc(f3(c.Rstd, 'Ω'))}</b></div>
      <p class="help small">With ${esc(f3(c.Rstd, 'Ω'))} the LED gets ${esc(f3(c.Istd, 'A'))}, a little under ${esc(f3(a.iF, 'A'))}, and the resistor
      dissipates ${esc(f3(c.P, 'W'))}${c.rating ? `: use a ${pw(c.rating)} resistor or bigger (twice the power, so it runs cool)` : ''}.</p>`;
    if (ctx.formulas) {
      h += eqHTML([[{ q: 'p', t: 'P_R' }, ' = ', { q: 'i', t: 'I' }, '² × ', { q: 'r', t: 'R' }, ' = (', tv('i', c.Istd, 'A'), ')² × ', tv('r', c.Rstd, 'Ω'), ' = ', tv('p', c.P, 'W')]]);
    }
    if (a.series) {
      h += `<div class="row-btns"><button class="btn" data-act="led-set-r" data-id="${esc(a.series)}" data-value="${c.Rstd}">
        Set ${esc(show(a.series))} to ${esc(f3(c.Rstd, 'Ω'))}</button></div>`;
    }
  }
  return h;
}

/* ------------------------------------------------------------------ fuses */

const PCT = (x) => `${Math.round(x * 100)} %`;

/** fuses: [{ id, rating, I, blown, verdict }] */
export function fusePanel(ctx, fuses) {
  if (!fuses || !fuses.length) return '';
  let h = '<div class="card-head"><span class="label">Fuses</span></div>';
  for (const f of fuses) {
    const head = `<b>${esc(show(f.id))}</b> <span class="q-i">${esc(f3(f.rating, 'A'))}</span> rating`;
    if (f.blown) {
      h += `<div class="verdict stop"><span class="lamp stop strike"></span><div><b>${head}: BLOWN</b>
        <p>It's open, so nothing after it gets power. Fix the fault, then replace it.</p>
        <div class="row-btns"><button class="btn primary" data-act="fuse-replace" data-id="${esc(f.id)}">Replace ${esc(show(f.id))}</button></div></div></div>`;
      continue;
    }
    const row = answerRow(ctx, `fuse-i-${f.id}`, `Current through ${esc(show(f.id))}`, Math.abs(f.I), 'A',
      'All the current to everything after the fuse goes through it. Add up the branch currents.');
    h += row.html;
    if (row.open) {
      h += `<div class="verdict ${f.verdict.tone}"><span class="lamp ${f.verdict.tone}"></span><div><b>${esc(f.verdict.label)}</b>
        <p>${head}: carrying ${PCT(Math.abs(f.I) / f.rating)} of it.${f.verdict.tier === 'near' ? ' A little more and it blows.' : ''}</p></div></div>`;
    }
  }
  return h;
}

/* ------------------------------------------------------------------ capacitors and RC */

/** The charge (solid) and discharge (dashed) curves from 0 to 5 τ, with 1 τ … 5 τ marked. */
function rcGraph(a) {
  const W = 310, H = 160, x0 = 54, x1 = 300, y0 = 14, y1 = 124;
  const X = (t) => x0 + ((x1 - x0) * t) / (5 * a.tau);
  const Y = (v) => y1 - ((y1 - y0) * v) / Math.abs(a.V || 1);
  const n = 80;
  const pts = (f) => Array.from({ length: n + 1 }, (_, k) => {
    const t = (5 * a.tau * k) / n;
    return `${X(t).toFixed(1)},${Y(Math.abs(f(t))).toFixed(1)}`;
  }).join(' ');
  const V = Math.abs(a.V);
  const grid = [1, 2, 3, 4, 5].map((k) => `<path class="g" d="M${X(k * a.tau).toFixed(1)} ${y0}V${y1}"/>
    <text class="ax" x="${X(k * a.tau).toFixed(1)}" y="${y1 + 14}" text-anchor="middle">${k}τ</text>`).join('');
  const m1 = { x: X(a.tau), y: Y(V * (1 - Math.exp(-1))) };
  return `<svg class="rcgraph" viewBox="0 0 ${W} ${H}" role="img" aria-label="Charging toward ${esc(f3(V, 'V'))} with a time constant of ${esc(f3(a.tau, 's'))}">
    ${grid}<path class="axis" d="M${x0} ${y0}V${y1}H${x1}"/>
    <path class="g" d="M${x0} ${Y(V)}H${x1}"/>
    <polyline class="chg" points="${pts((t) => V * (1 - Math.exp(-t / a.tau)))}"/>
    <polyline class="dis" points="${pts((t) => V * Math.exp(-t / a.tau))}"/>
    <circle class="dot" cx="${m1.x.toFixed(1)}" cy="${m1.y.toFixed(1)}" r="3.5"/>
    <text class="ax v" x="${x0 - 4}" y="${Y(V) + 4}" text-anchor="end">${esc(f3(V, 'V'))}</text>
    <text class="ax" x="${x0 - 4}" y="${y1 + 4}" text-anchor="end">0</text>
    <text class="ax pct" x="${(m1.x + 6).toFixed(1)}" y="${(m1.y + 14).toFixed(1)}">63.2 %</text>
    <text class="ax" x="${x1}" y="${H - 2}" text-anchor="end">1τ = ${esc(f3(a.tau, 's'))}</text>
  </svg>`;
}

/** a: analyzeRC() output; t: the time asked about, in seconds (null: 1 τ). */
export function rcPanel(ctx, a, t) {
  if (!a) return '';
  let h = `<div class="card-head"><span class="label">Capacitor · RC</span><span class="model">${esc(show(a.id))} · ${esc(f3(a.C, 'F'))}</span></div>`;
  if (a.error) return `${h}<p class="help small">${esc(a.error)}</p>`;
  h += `<p class="help small">At DC, once it has charged, a capacitor is an open circuit: no current flows, and it holds
    ${esc(f3(Math.abs(a.V), 'V'))}. The rest of the circuit, seen from its pins, is a Thevenin source: that’s what charges it.</p>`;
  const F = ctx.formulas;
  const rr = answerRow(ctx, 'rc-r', 'R it charges through', a.R, 'Ω',
    'Look back from the capacitor’s two pins with the supply shorted. Which resistors does it see, and how are they connected?');
  const vv = answerRow(ctx, 'rc-v', 'Voltage it charges toward', Math.abs(a.V), 'V',
    'Take the capacitor out. What voltage is left across its two pins?');
  const tt = answerRow(ctx, 'rc-tau', 'Time constant τ', a.tau, 's', 'Multiply the resistance by the capacitance, in farads.');
  h += rr.html + vv.html + tt.html;
  if (tt.open && F) {
    h += eqHTML([['τ = ', { q: 'r', t: 'R' }, ' × C = ', tv('r', a.R, 'Ω'), ' × ', esc(f3(a.C, 'F')), ' = ', f3(a.tau, 's')]]);
  }
  if (!(rr.open && vv.open && tt.open)) return h;
  h += `<h3 class="eq-h">Charging (solid) and discharging (dashed)</h3>${rcGraph(a)}
    <table class="whatif"><thead><tr><th>Time</th><th>Charged</th><th>v<sub>C</sub></th></tr></thead><tbody>${a.marks.map((m) =>
    `<tr><td>${m.n}τ = ${esc(f3(m.t, 's'))}</td><td>${m.pct.toFixed(1)} %</td><td class="q-v">${esc(f3(Math.abs(m.v), 'V'))}</td></tr>`).join('')}</tbody></table>
    <p class="help small">After 5 τ it counts as full. Discharging is the mirror image: it falls to 36.8 % after 1 τ.</p>`;
  const T = t ?? a.tau;
  const vc = Math.abs(a.V) * (1 - Math.exp(-T / a.tau)), vd = Math.abs(a.V) * Math.exp(-T / a.tau);
  h += `<label class="field inline"><span>At time t</span><input class="num rcin" data-rc-t value="${esc(f3(T, 's'))}" autocomplete="off" spellcheck="false"></label>`;
  const cr = answerRow(ctx, 'rc-vt', 'Charging, v<sub>C</sub> at t', vc, 'V',
    'It closes the gap to the final voltage by 63.2 % every τ. Work out t ÷ τ first.');
  h += cr.html;
  if (cr.open && F) {
    h += eqHTML([[{ q: 'v', t: 'v_C' }, ' = ', { q: 'v', t: 'V' }, ' × (1 − e^(−t ÷ τ))'],
      ['  = ', tv('v', Math.abs(a.V), 'V'), ` × (1 − e^(−${(+(T / a.tau).toPrecision(3))})) = `, tv('v', vc, 'V')]]);
  }
  h += `<div class="arow"><span class="alabel">Discharging from full, at t</span><b class="aval q-v">${cr.open ? esc(f3(vd, 'V')) : '?'}</b></div>
    <p class="help small">The discharge assumes the supply is switched off (a short), so it drains back through the same resistance.</p>`;
  return h;
}

/* ------------------------------------------------------------------ transducers */

/** a: { id, type: 'rtd'|'gauge', p (params), R, bridge: null | { output, Vs, quarter } } */
export function transducerPanel(ctx, a) {
  if (!a) return '';
  const F = ctx.formulas;
  const f5 = (x, u) => formatEng(x, u, 5);
  const { p } = a;
  let h;
  if (a.type === 'rtd') {
    h = `<div class="card-head"><span class="label">Transducer · RTD</span><span class="model">${esc(show(a.id))} · Pt${Math.round(p.R0)}</span></div>
      <p class="help small">A transducer turns a physical quantity into an electrical one. This RTD’s resistance rises with temperature:
      ${esc(f3(p.R0, 'Ω'))} at 0 °C, about ${esc(f3(p.R0 * p.alpha, 'Ω'))} more per °C. Slide the temperature in its settings.</p>
      <div class="arow"><span class="alabel">Temperature</span><b class="aval">${(+p.T.toFixed(1))} °C</b></div>`;
    const row = answerRow(ctx, 'td-r', 'Its resistance', a.R, 'Ω',
      'Start from its resistance at 0 °C. Each degree adds the coefficient times that resistance.');
    h += row.html.replace(esc(f3(a.R, 'Ω')), esc(f5(a.R, 'Ω')));
    if (row.open && F) {
      h += eqHTML([[{ q: 'r', t: 'R_T' }, ' = ', { q: 'r', t: 'R_0' }, ' × (1 + α × T)'],
        ['  = ', tv('r', p.R0, 'Ω'), ` × (1 + ${p.alpha} × ${(+p.T.toFixed(2))}) = `, { q: 'r', t: f5(a.R, 'Ω') }]]);
    }
  } else {
    const dR = p.R0 * p.GF * p.ue * 1e-6;
    h = `<div class="card-head"><span class="label">Transducer · strain gauge</span><span class="model">${esc(show(a.id))} · GF ${p.GF}</span></div>
      <p class="help small">A transducer turns a physical quantity into an electrical one. Stretch this gauge (positive strain) and its
      resistance rises a tiny amount; squeeze it and it falls. Slide the strain in its settings.</p>
      <div class="arow"><span class="alabel">Strain ε</span><b class="aval">${Math.round(p.ue)} µε</b></div>`;
    const row = answerRow(ctx, 'td-dr', 'Change in resistance ΔR', dR, 'Ω',
      'The fractional change in resistance is the gauge factor times the strain. Strain in µε is millionths.');
    h += row.html;
    if (row.open) {
      h += `<div class="arow"><span class="alabel">Resistance now</span><b class="aval q-r">${esc(f5(a.R, 'Ω'))}</b></div>`;
      if (F) {
        h += eqHTML([['ΔR = ', { q: 'r', t: 'R_0' }, ' × GF × ε = ', tv('r', p.R0, 'Ω'), ` × ${p.GF} × ${Math.round(p.ue)} × 10`, '⁻⁶ = ', { q: 'r', t: f3(dR, 'Ω') }]]);
      }
    }
  }
  if (a.bridge) {
    h += `<h3 class="eq-h">In the bridge</h3><div class="arow"><span class="alabel">Bridge output now</span><b class="aval q-v">${esc(f3(a.bridge.output, 'V'))}</b></div>
      <p class="help small">The resistance change unbalances the bridge, and that small voltage is the signal. The Wheatstone bridge panel shows the
      whole calculation.</p>`;
    if (a.bridge.quarter && F && a.type === 'gauge') {
      h += eqHTML([['Quarter bridge: |', { q: 'v', t: 'V_out' }, '| ≈ ', { q: 'v', t: 'V_s' }, ' × GF × ε ÷ 4'],
        ['  = ', tv('v', a.bridge.Vs, 'V'), ` × ${p.GF} × ${Math.abs(Math.round(p.ue))} × 10⁻⁶ ÷ 4 = `, tv('v', Math.abs(a.bridge.Vs * p.GF * p.ue * 1e-6 / 4), 'V')]]);
    }
  }
  return h;
}

/* ------------------------------------------------------------------ resistor color code */


/** A resistor body drawn with its bands. */
export function bandsSVG(names) {
  const n = names.length;
  const xs = n === 5 ? [30, 41, 52, 63, 86] : n === 4 ? [32, 44, 56, 84] : [34, 47, 60];
  return `<svg class="ccbody" viewBox="0 0 120 30" aria-hidden="true"><path class="lead" d="M0 15H120"/>
    <rect class="body" x="20" y="3" width="80" height="24" rx="10"/>${names.map((c, i) =>
    `<rect x="${xs[i]}" y="3" width="7" height="24" fill="${SWATCH[c] || 'transparent'}"/>`).join('')}</svg>`;
}

/** cc: { R, n, bands, selected: resistor id or null, selectedR } */
export function colorCodePanel(ctx, cc) {
  let h = `<div class="card-head"><span class="label">Resistor color code</span>
    <button class="close" data-act="cc-close" aria-label="Close the color code" title="Close">×</button></div>
    <h3 class="eq-h">Value → bands</h3>
    <label class="field inline"><span>Value</span><input class="num ccin" data-cc-r value="${esc(f3(cc.R, 'Ω'))}" autocomplete="off" spellcheck="false"></label>`;
  for (const n of [4, 5]) {
    const e = ccEncode(cc.R, n);
    h += e.error ? `<p class="gmsg">${esc(e.error)}</p>`
      : `<div class="ccrow">${bandsSVG(e.bands)}<span>${n} bands: ${esc(e.bands.join(' · '))}${e.exact ? '' : ` <small>(that's ${esc(f3(e.R, 'Ω'))}: ${n} bands can't show more figures)</small>`}</span></div>`;
  }
  const digitN = cc.n === 5 ? 3 : 2;
  const opt = (list, cur) => list.map((c) => `<option value="${c}" ${c === cur ? 'selected' : ''}>${c}</option>`).join('');
  const sel = cc.bands.map((c, i) => {
    const list = i < digitN ? CC_DIGITS.slice(i === 0 ? 1 : 0) : i === digitN ? Object.keys(CC_MULT) : Object.keys(CC_TOL);
    const what = i < digitN ? `digit ${i + 1}` : i === digitN ? 'multiplier' : 'tolerance';
    return `<label class="ccband"><span>${what}</span><select data-cc-band="${i}" aria-label="Band ${i + 1}, ${what}">${opt(list, c)}</select></label>`;
  }).join('');
  h += `<h3 class="eq-h">Bands → value</h3>
    <div class="seg" role="group" aria-label="Number of bands">${[4, 5].map((n) => `<button data-act="cc-n" data-n="${n}" class="${cc.n === n ? 'on' : ''}"
      aria-pressed="${cc.n === n}">${n} bands</button>`).join('')}</div>
    <div class="ccrow">${bandsSVG(cc.bands)}</div><div class="ccbands">${sel}</div>`;
  const d = ccDecode(cc.bands);
  if (d.error) return `${h}<p class="gmsg">${esc(d.error)}</p>`;
  const row = answerRow(ctx, 'cc-dec', 'Resistance', d.R, 'Ω',
    'The digit bands give the digits, the multiplier band says how many zeros (gold divides by 10, silver by 100).');
  h += row.html;
  if (row.open) {
    h += `<p class="help small">±${d.tol} %: anywhere from ${esc(f3(d.min, 'Ω'))} to ${esc(f3(d.max, 'Ω'))} is in spec.</p>`;
    if (ctx.formulas) {
      const digits = cc.bands.slice(0, digitN).map((c) => CC_DIGITS.indexOf(c)).join('');
      h += eqHTML([[`R = ${digits} × ${CC_MULT[cc.bands[digitN]]} = `, tv('r', d.R, 'Ω')]]);
    }
    if (cc.selected) {
      h += `<div class="row-btns"><button class="btn" data-act="cc-set" data-id="${esc(cc.selected)}" data-value="${d.R}">Set ${esc(show(cc.selected))} to ${esc(f3(d.R, 'Ω'))}</button></div>`;
    }
  }
  return h;
}

export function colorCodeClosed() {
  return `<div class="card-head"><span class="label">Resistor color code</span><button class="btn" data-act="cc-open">Open</button></div>
    <p class="help small">Read a resistor's bands, or find the bands for a value.</p>`;
}
