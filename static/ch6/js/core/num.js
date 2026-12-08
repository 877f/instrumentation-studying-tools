/* Numbers for Chapter 6 Final Prep: a seeded random source, standard resistor values, and the one rounding
   rule the tool uses everywhere. Pure; no DOM. */

import { formatEng } from '../../../circuit/js/core/units.js';

/** A seeded random source (mulberry32): the same seed always gives the same problem. */
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const newSeed = () => (Math.random() * 4294967296) >>> 0;
export const pick = (rnd, list) => list[Math.floor(rnd() * list.length)];
export const chance = (rnd, p) => rnd() < p;

/** E12 mantissas ×10, so every value is an exact integer times a power of ten (8.2 kΩ is 82 × 100, never 8199.999…). */
export const E12 = [10, 12, 15, 18, 22, 27, 33, 39, 47, 56, 68, 82];
/** A standard E12 value from the decades given (1e3 means 1.0 kΩ to 8.2 kΩ). */
export function e12(rnd, decades = [1e3]) {
  const d = pick(rnd, decades);
  return d >= 10 ? pick(rnd, E12) * (d / 10) : (pick(rnd, E12) * d) / 10;
}

/** Resistors in parallel. */
export const par = (...rs) => 1 / rs.reduce((s, r) => s + 1 / r, 0);

/** How the tool shows a value: 3 significant figures with a prefix, trailing zeros kept ("6.80 V"). */
export const fmt = (v, unit) => formatEng(v, unit, 3);
/** More figures, for values the solution says to keep at full precision ("6.80272 V"). */
export const fmtFull = (v, unit) => formatEng(v, unit, 6);

const PFX = { T: 12, G: 9, M: 6, k: 3, '': 0, m: -3, 'µ': -6, n: -9, p: -12 };

/** The value as shown: rounded once to 3 significant figures (half up, as on paper). Read back from fmt() so the
    key a student is graded against is exactly the number the answer screen shows. */
export function round3(v) {
  if (!Number.isFinite(v) || v === 0) return v;
  const m = /^(-?[\d.]+) ?([TGMkmµnp]?)$/.exec(fmt(v, ''));
  return Number(m[1]) * 10 ** PFX[m[2]];
}

/** Are a and b the same number, allowing only for floating-point noise? */
export const same = (a, b, tol = 1e-9) => Math.abs(a - b) <= tol * Math.max(Math.abs(a), Math.abs(b), 1e-300);
