/* "Show formulas": the formula behind a meter reading, with the circuit's own numbers plugged in.

   readingFormula(circuit, m, probes, opts) looks at what the probes are across and returns
     { id, title, lines: [[token…]…], text } or null
   id is the formula's id on the study guide's formula page (/guide#/study/dc-circuits/formulas/<id>),
   or null when the formula isn't on that page.
   A token is a plain string or { q: 'v'|'i'|'r'|'p', t: '4.00 mA' }, so the view can color
   resistance blue, current green and voltage red. text is the same thing as plain text (for tests).

   Values come from m.result, the solve WITH the meter in the circuit, so the numbers always agree
   with the display (a 10 MΩ voltmeter loads a high-resistance circuit a little, and that shows). */

import { buildNetlist } from './netlist.js';
import { formatEng } from './units.js';
import { registry as defaultRegistry } from '../components/registry.js';

const f3 = (x, unit) => formatEng(x, unit, 3);
const tok = (q, x, unit) => ({ q, t: f3(x, unit) });
const sym = (q, s) => ({ q, t: s });
const show = (id) => String(id).replace(/\//g, ' › ');

function plain(lines) {
  return lines.map((l) => l.map((x) => (typeof x === 'string' ? x : x.t)).join('')).join('\n');
}
function out(id, title, lines, m) {
  if (m && m.display.value < 0 && m.dial.function === 'voltage') {
    lines.push(['The meter shows a minus sign because the red lead is on the lower-voltage end.']);
  }
  return { id, title, lines, text: plain(lines) };
}

/**
 * circuit: the board's circuit (Req blocks allowed). m: measure() output. probes: { red, black } terminals.
 * opts.locked(id) → true when a part sits inside a Req block whose Req isn't checked yet; those parts'
 * I and V stay hidden, so no formula is offered for them.
 */
export function readingFormula(circuit, m, probes, opts = {}) {
  const registry = opts.registry || defaultRegistry;
  const locked = opts.locked || (() => false);
  if (!m || !m.placed || !m.result || !m.result.ok || !m.display) return null;
  const d = m.display;
  if (d.alert || d.ol || d.value === null || d.value === undefined || !Number.isFinite(d.value)) return null;
  const { red, black } = probes || {};
  if (!red || !black) return null;
  const fn = m.dial.function;
  const net = buildNetlist(circuit, registry);
  const nr = net.nodeOf(red), nb = net.nodeOf(black);
  if (nr < 0 || nb < 0) return null;
  const res = m.result.components;
  const visible = (c) => !c.hidden && !c.def.isGround && !c.def.isJunction && !locked(c.id);
  const across = net.comps.filter((c) => visible(c) && c.def.pins.length === 2 && (() => {
    const [a, b] = c.def.pins.map((p) => c.pins[p]);
    return (a === nr && b === nb) || (a === nb && b === nr);
  })());

  if (fn === 'voltage' && m.jack.kind !== 'current') {
    if (nr === nb) return null;
    const r = across.find((c) => c.type === 'resistor');
    if (r) {
      const i = Math.abs(res[r.id].i), R = r.params.R, v = Math.abs(d.value);
      const name = show(r.id);
      return out('ohm', `Ohm's law across ${name}`, [
        [sym('v', 'V'), ' = ', sym('i', 'I'), ' × ', sym('r', 'R')],
        ['  = ', tok('i', i, 'A'), ' × ', tok('r', R, 'Ω')],
        ['  = ', tok('v', i * R, 'V')],
        [sym('p', 'P'), ' = ', sym('v', 'V'), ' × ', sym('i', 'I'), ' = ', tok('v', v, 'V'), ' × ', tok('i', i, 'A'), ' = ', tok('p', v * i, 'W')],
      ], m);
    }
    const led = across.find((c) => c.type === 'led');
    if (led) {
      const lit = res[led.id].extra.on;
      return out(lit ? 'led' : null, `${show(led.id)} is ${lit ? 'lit' : 'dark'}`, lit
        ? [['A lit LED drops about its forward voltage, whatever the current:'],
          [sym('v', 'V'), ' ≈ ', sym('v', 'V_f'), ' = ', tok('v', led.params.Vf, 'V'), `  (${led.params.color})`]]
        : [['Below its forward voltage (', tok('v', led.params.Vf, 'V'), ') or in backwards, an LED passes almost no current,'],
          ['so it has nearly the whole voltage across it and stays dark.']], m);
    }
    const s = across.find((c) => c.type === 'vsource' && res[c.id].extra.mode === 'CV');
    if (s) {
      const i = res[s.id].extra.supplyCurrent, rint = s.params.r;
      return out('ohm', `${show(s.id)}'s terminal voltage`, [
        [sym('v', 'V'), ' = ', sym('v', 'V_set'), ' − ', sym('i', 'I'), ' × ', sym('r', 'r_internal')],
        ['  = ', tok('v', s.params.V, 'V'), ' − ', tok('i', i, 'A'), ' × ', tok('r', rint, 'Ω')],
        ['  = ', tok('v', s.params.V - i * rint, 'V')],
      ], m);
    }
    // Between any two points: the difference of their voltages from ground.
    const vr = m.result.voltage(red), vb = m.result.voltage(black);
    if (vr === null || vb === null) return null;
    return out(null, 'Voltage between two points', [
      [sym('v', 'V'), ' = ', sym('v', 'V_red'), ' − ', sym('v', 'V_black'), '  (each measured from ground)'],
      ['  = ', tok('v', vr, 'V'), ' − ', tok('v', vb, 'V'), ' = ', tok('v', vr - vb, 'V')],
    ]);
  }

  if (fn === 'current' && m.jack.kind === 'current' && res['~shunt']) {
    if (nr === nb || across.length) return null;           // not in series: mismatch warnings cover it
    const I = Math.abs(res['~shunt'].i);
    if (I < 1e-12) return null;
    // A resistor touching either probe's node that carries the same current is in series with the meter.
    const series = net.comps.find((c) => visible(c) && c.type === 'resistor'
      && c.def.pins.some((p) => c.pins[p] === nr || c.pins[p] === nb)
      && Math.abs(Math.abs(res[c.id].i) - I) <= 0.005 * I);
    if (!series) return null;
    const R = series.params.R, vR = Math.abs(res[series.id].v);
    const name = show(series.id);
    return out('ohm', `The same current flows through ${name}`, [
      [sym('i', 'I'), ' = ', sym('v', `V(${name})`), ' ÷ ', sym('r', name)],
      ['  = ', tok('v', vR, 'V'), ' ÷ ', tok('r', R, 'Ω'), ' = ', tok('i', vR / R, 'A')],
    ]);
  }

  if (fn === 'resistance' && m.jack.kind !== 'current' && res['~ohms']) {
    if ((m.warnings || []).some((w) => w.code === 'ohms-live')) return null;   // the reading is garbage anyway
    const I = Math.abs(res['~ohms'].extra.supplyCurrent);
    const v = Math.abs(m.result.voltage(red, black) ?? 0);
    if (!(I > 1e-15)) return null;
    return out('ohm', 'How the ohmmeter gets R', [
      ['The meter pushes a small test current and measures the voltage it makes:'],
      [sym('r', 'R'), ' = ', sym('v', 'V'), ' ÷ ', sym('i', 'I'), ' = ', tok('v', v, 'V'), ' ÷ ', tok('i', I, 'A'), ' = ', tok('r', v / I, 'Ω')],
    ]);
  }
  return null;
}
