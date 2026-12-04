/* Fuse: a thin wire that melts open when the current through it passes its rating.

   Intact it's a small resistance: about 0.1 V dropped at its rated current (R = 0.1 ÷ rating), close to a
   real glass fuse. Blown (params.blown, latched by js/core/trips.js the way the meter's own fuse is) it's
   1 GΩ, an open circuit that still lets a voltmeter read the full voltage across it: the classic way to
   find a blown fuse.

   The verdict reuses the meter fuse's idea and colors: SAFE, NEAR RATING (over 80 %), BLOWS. The meter's
   fuses (js/meter/fuse.js) stay separate; this part is the circuit's own protection. */

import { stampAdmittance } from '../core/mna.js';
import { formatEng } from '../core/units.js';

export const G_OPEN = 1e-9;
export const RATINGS = [0.05, 0.1, 0.25, 0.5, 1, 2, 3, 5, 10, 15, 20];
export const NEAR = 0.8;
export const coldR = (rating) => Math.min(10, Math.max(0.002, 0.1 / rating));

export function fuseVerdict(I, rating, blown) {
  if (blown) return { tier: 'blown', label: 'BLOWN', tone: 'stop' };
  const f = Math.abs(I) / rating;
  if (f > 1) return { tier: 'blows', label: 'FUSE BLOWS', tone: 'stop' };
  if (f > NEAR) return { tier: 'near', label: 'NEAR RATING', tone: 'amber' };
  return { tier: 'safe', label: 'SAFE', tone: 'go' };
}

export default {
  type: 'fuse',
  label: 'Fuse',
  prefix: 'F',
  pins: ['a', 'b'],
  defaults: { rating: 1 },

  validate(p, id) {
    if (!Number.isFinite(p.rating) || p.rating <= 0 || p.rating > 1000) return [`${id}'s rating must be between 0 and 1000 A.`];
    return [];
  },
  paths: () => [['a', 'b']],

  stamp(A, rhs, ctx) {
    const p = ctx.params;
    stampAdmittance(A, ctx.node('a'), ctx.node('b'), p.blown ? G_OPEN : 1 / coldR(p.rating));
  },

  pinCurrents(ctx) {
    const p = ctx.params;
    const i = ctx.v('a').sub(ctx.v('b')).scale(p.blown ? G_OPEN : 1 / coldR(p.rating));
    return { a: i, b: i.neg() };
  },

  extra(ctx, r) {
    const p = ctx.params;
    return { blown: !!p.blown, fraction: Math.abs(r.i) / p.rating, R: coldR(p.rating), verdict: fuseVerdict(r.i, p.rating, p.blown) };
  },

  trip(r, p) {
    if (p.blown || Math.abs(r.i) <= p.rating * 1.0001) return null;
    return { ratio: Math.abs(r.i) / p.rating, set: { blown: true }, verb: 'blew',
      reason: `${formatEng(Math.abs(r.i), 'A')} through it, over its ${formatEng(p.rating, 'A')} rating` };
  },

  checks(ctx, r) {
    const p = ctx.params;
    if (p.blown) {
      return [{ level: 'warning', code: 'fuse-open', ids: [ctx.id], message: `${ctx.id} is blown, so everything after it is dead. `
        + `With a voltmeter, a blown fuse reads the full voltage across it (${formatEng(Math.abs(r.v), 'V')} here); a good one reads about 0 V. `
        + 'Find and fix the fault, then replace it.' }];
    }
    if (Math.abs(r.i) > p.rating * NEAR) {
      return [{ level: 'info', code: 'fuse-near', ids: [ctx.id], message: `${ctx.id} is carrying ${formatEng(Math.abs(r.i), 'A')}, `
        + `${Math.round((100 * Math.abs(r.i)) / p.rating)} % of its ${formatEng(p.rating, 'A')} rating. A little more and it blows.` }];
    }
    return [];
  },
};
