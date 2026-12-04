/* Resistor color code: decode bands to a value, encode a value to bands.

   4-band: digit, digit, multiplier, tolerance          yellow violet red gold = 47 × 100 = 4.7 kΩ ±5 %
   5-band: digit, digit, digit, multiplier, tolerance   brown black black red brown = 100 × 100 = 10 kΩ ±1 %
   3 bands means no tolerance band: ±20 %. */

export const DIGITS = ['black', 'brown', 'red', 'orange', 'yellow', 'green', 'blue', 'violet', 'gray', 'white'];
export const MULT = { ...Object.fromEntries(DIGITS.map((c, i) => [c, 10 ** i])), gold: 0.1, silver: 0.01 };
export const TOL = { brown: 1, red: 2, green: 0.5, blue: 0.25, violet: 0.1, gray: 0.05, gold: 5, silver: 10 };
export const SWATCH = {
  black: '#111', brown: '#7b4a1e', red: '#d0312d', orange: '#f08a24', yellow: '#f5d000', green: '#2e9a48',
  blue: '#2a63c9', violet: '#8a46b8', gray: '#8a8a8a', white: '#f4f4f4', gold: '#c9a23a', silver: '#b9bec4',
};

/** bands: color names, 3, 4 or 5 of them. → { R, tol, min, max } or { error } */
export function decode(bands) {
  const n = bands.length;
  if (n < 3 || n > 5) return { error: 'A resistor has 3, 4 or 5 bands.' };
  const digitCount = n === 5 ? 3 : 2;
  const digits = bands.slice(0, digitCount);
  if (digits.some((c) => !DIGITS.includes(c))) return { error: 'The digit bands are black through white (no gold or silver).' };
  if (digits[0] === 'black') return { error: 'The first band is never black. Read it from the other end.' };
  const mult = bands[digitCount];
  if (!(mult in MULT)) return { error: `${mult} isn’t a multiplier color.` };
  const tb = n === 3 ? null : bands[n - 1];
  if (tb !== null && !(tb in TOL)) return { error: `${tb} isn’t a tolerance color.` };
  const sig = Number(digits.map((c) => DIGITS.indexOf(c)).join(''));
  const R = Math.round(sig * MULT[mult] * 1e6) / 1e6;
  const tol = tb === null ? 20 : TOL[tb];
  return { R, tol, min: R * (1 - tol / 100), max: R * (1 + tol / 100) };
}

/** R in ohms → { bands, R (what the bands say), exact } or { error }. n: 4 or 5 bands. */
export function encode(R, n = 4, tol = n === 5 ? 'brown' : 'gold') {
  if (!(R >= 0.1) || R > 99.9e9) return { error: 'The color code covers 0.1 Ω to 99.9 GΩ.' };
  const digitCount = n === 5 ? 3 : 2;
  let exp = Math.floor(Math.log10(R)) - (digitCount - 1);
  let sig = Math.round(R / 10 ** exp);
  if (sig >= 10 ** digitCount) { sig = Math.round(sig / 10); exp += 1; }
  if (exp < -2 || exp > 9) return { error: 'That value is outside the color code’s multipliers.' };
  const mult = exp === -1 ? 'gold' : exp === -2 ? 'silver' : DIGITS[exp];
  const digits = String(sig).padStart(digitCount, '0').split('').map((d) => DIGITS[Number(d)]);
  const shown = Math.round(sig * 10 ** exp * 1e6) / 1e6;
  return { bands: [...digits, mult, tol], R: shown, exact: Math.abs(shown - R) <= 1e-9 * R };
}
