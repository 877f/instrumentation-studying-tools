/* Grading for Chapter 6 Final Prep. The rule (the user's): an answer is right when it equals the true value
   rounded once to 3 significant figures. Trailing zeros are optional (4.7k = 4.70k). An answer with more than
   3 significant figures is wrong, with a note to round. The key is computed at full precision. Pure; no DOM. */

import { round3, fmt } from './num.js';

const PREFIX = { p: -12, n: -9, u: -6, 'µ': -6, 'μ': -6, m: -3, '': 0, k: 3, K: 3, M: 6, G: 9 };
const UNIT_WORDS = [['Ω', /(ohms?|Ω|ω)$/i], ['V', /(volts?|v)$/i], ['A', /(amps?|a)$/i]];
export const UNIT_NAME = { V: 'volts', A: 'amps', 'Ω': 'ohms' };

/** The prefix choices a box's dropdown offers, smallest first. */
export const PREFIX_CHOICES = {
  A: [['µ', 'µA'], ['m', 'mA'], ['', 'A']],
  V: [['m', 'mV'], ['', 'V'], ['k', 'kV']],
  'Ω': [['', 'Ω'], ['k', 'kΩ'], ['M', 'MΩ']],
};

/** Significant figures in a typed mantissa ("6.190" → 4, "0.0062" → 2, "1200" → 2: a whole number's trailing
    zeros don't count, so "1000" is fine for 1.00 kΩ). */
export function sigFigs(mant) {
  const s = mant.replace(/^[+-]/, '');
  if (s.includes('.')) {
    const d = s.replace('.', '').replace(/^0+/, '');
    return Math.max(d.length, 1);
  }
  const d = s.replace(/^0+/, '').replace(/0+$/, '');
  return Math.max(d.length, 1);
}

/**
 * Read what a student typed: "4.7k", "4.70 kΩ", "2.5m", "10M", "3.3µ", "3.3u", "6.19e-3", "1,240 µA".
 * Returns { value (in base units), sig, prefix (typed, or null), unit (typed, or null) } or { error }.
 * dropPrefix: the box's dropdown, used when nothing typed names a prefix.
 */
export function readAnswer(text, dropPrefix = '') {
  let s = String(text ?? '').trim().replace(/[\s,]/g, '').replace(/[−–]/g, '-');
  if (!s) return { error: 'blank' };
  const m = /^([+-]?(?:\d+\.?\d*|\.\d+))(?:[eE]([+-]?\d+))?(.*)$/.exec(s);
  if (!m) return { error: 'unreadable' };
  let rest = m[3];
  let unit = null;
  for (const [u, re] of UNIT_WORDS) {
    const um = re.exec(rest);
    if (um) { unit = u; rest = rest.slice(0, um.index); break; }
  }
  if (/^meg$/i.test(rest)) rest = 'M';
  if (!Object.hasOwn(PREFIX, rest)) return { error: 'unreadable' };
  // A typed unit with no prefix ("6.19 V") means the base unit, whatever the dropdown says.
  const prefix = rest === '' ? (unit ? '' : null) : rest === 'K' ? 'k' : rest === 'u' || rest === 'μ' ? 'µ' : rest;
  const p = prefix === null ? (dropPrefix || '') : prefix;
  const value = Number(m[1]) * 10 ** (Number(m[2] || 0) + PREFIX[p]);
  if (!Number.isFinite(value)) return { error: 'unreadable' };
  return { value, sig: sigFigs(m[1]), prefix, unit };
}

/** The 3-figure values that count as right: normally one, two when the true value sits exactly on a half
    (1.125 mA rounds to 1.13 on paper, but a student rounding 1.12499… from a calculator is also right). */
export function acceptable(key) {
  const k3 = round3(key);
  const a = Math.abs(key);
  const e = Math.floor(Math.log10(a));
  const scaled = a / 10 ** (e - 2);
  const frac = scaled - Math.floor(scaled);
  if (Math.abs(frac - 0.5) > 1e-7) return [k3];
  const sign = Math.sign(key);
  return [k3, sign * Math.floor(scaled) * 10 ** (e - 2), sign * Math.ceil(scaled) * 10 ** (e - 2)];
}

const near = (a, b) => Math.abs(a - b) <= 1e-9 * Math.max(Math.abs(a), Math.abs(b));

/**
 * Grade a number box. part: { unit: 'V' | 'A' | 'Ω', key } (key at full precision).
 * Returns { status: 'right' | 'wrong' | 'blank' | 'unreadable', note, readAs }.
 */
export function gradeNumber(text, dropPrefix, part) {
  const r = readAnswer(text, dropPrefix);
  if (r.error === 'blank') return { status: 'blank', note: 'No answer.' };
  if (r.error) return { status: 'unreadable', note: 'Couldn’t read that. Type a number, like 6.19 or 4.7k.' };
  const readAs = fmt(r.value, part.unit);
  if (r.unit && r.unit !== part.unit) {
    return { status: 'wrong', readAs, note: `That’s in ${UNIT_NAME[r.unit]}; this box wants ${UNIT_NAME[part.unit]}.` };
  }
  const ok = acceptable(part.key);
  const rounded = round3(r.value);
  if (r.sig > 3) {
    return { status: 'wrong', readAs, tooMany: true,
      note: ok.some((k) => near(k, rounded))
        ? `Round to 3 significant figures. Rounded, ${fmt(part.key, part.unit)} would be right.`
        : 'Round to 3 significant figures.' };
  }
  if (ok.some((k) => near(k, r.value))) return { status: 'right', readAs };
  return { status: 'wrong', readAs, note: wrongNote(r.value, part.key) };
}

function wrongNote(v, key) {
  if (v === 0 || key === 0) return '';
  const ratio = Math.abs(v / key);
  const p = Math.round(Math.log10(ratio));
  if (p !== 0 && Math.abs(Math.log10(ratio) - p) < 0.003) return `Check the prefix: that’s off by a factor of ${(10 ** Math.abs(p)).toLocaleString('en-US')}.`;
  if (Math.sign(v) !== Math.sign(key)) return '';
  if (Math.abs(ratio - 1) < 0.01) return 'Close. Keep full precision until the last step, then round once.';
  return '';
}

/** A dropdown answer (direction, polarity, which point is higher). */
export function gradeChoice(choice, part) {
  if (!choice) return { status: 'blank', note: 'Not picked.' };
  return choice === part.key ? { status: 'right', readAs: choice } : { status: 'wrong', readAs: choice };
}

/** Tick boxes: right only when exactly the true statements are ticked. */
export function gradeTicks(ticked, part) {
  const t = new Set(ticked || []);
  const k = new Set(part.key);
  const missed = part.options.filter((o) => k.has(o.id) && !t.has(o.id));
  const extra = part.options.filter((o) => !k.has(o.id) && t.has(o.id));
  if (!missed.length && !extra.length) return { status: 'right' };
  const bits = [];
  if (missed.length) bits.push(`Also true: ${missed.map((o) => `“${o.text}”`).join(', ')}.`);
  if (extra.length) bits.push(`Not true: ${extra.map((o) => `“${o.text}”`).join(', ')}.`);
  return { status: 'wrong', note: bits.join(' ') };
}

/**
 * Grade one ask. response: { [partIndex]: { text, prefix } | choice | [ticked ids] }.
 * Returns { right (every part right), parts: [{ status, note, readAs }] }.
 */
export function gradeAsk(ask, response = {}) {
  const parts = ask.parts.map((p, i) => {
    const r = response[i];
    if (p.kind === 'num') return gradeNumber(r && r.text, r && r.prefix, p);
    if (p.kind === 'choice') return gradeChoice(r, p);
    return gradeTicks(r, p);
  });
  return { right: parts.every((g) => g.status === 'right'), parts };
}

/** How a part's right answer is written on the answer screen. */
export function answerText(p) {
  if (p.kind === 'num') return fmt(p.key, p.unit);
  if (p.kind === 'choice') return p.key;
  return p.options.filter((o) => p.key.includes(o.id)).map((o) => o.text).join('; ') || 'none of them';
}
