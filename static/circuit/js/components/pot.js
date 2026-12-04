/* Potentiometer: a resistive track from end a to end b, with a wiper w that slides along it.

   params.R    the whole track, end to end
   params.pos  where the wiper sits, 0 at end a to 1 at end b
   It stamps as two resistors: a–w is pos × R and w–b is (1 − pos) × R. At the very end of the
   track a real pot still has a little contact resistance, so each piece is at least END_R; that also
   keeps the matrix away from dividing by zero.

   Used two ways:
     voltage divider  both ends across a supply, the output taken from the wiper
     rheostat         one end and the wiper in series with a load (a variable resistor); the unused
                      end is left open or tied to the wiper */

import { stampAdmittance } from '../core/mna.js';
import { formatEng } from '../core/units.js';

export const END_R = 0.01;     // ohms: the wiper's contact resistance at the very end of the track

export const segments = (p) => ({ aw: Math.max(p.R * p.pos, END_R), wb: Math.max(p.R * (1 - p.pos), END_R) });

export default {
  type: 'pot',
  label: 'Potentiometer',
  prefix: 'P',
  pins: ['a', 'w', 'b'],
  minPins: 2,                   // two connected pins is a complete rheostat; don't warn about the third
  defaults: { R: 10000, pos: 0.5, Pmax: 0.5 },

  validate(p, id) {
    const out = [];
    if (!Number.isFinite(p.R) || p.R <= 0) out.push(`${id} needs a resistance above 0 Ω.`);
    else if (p.R < 1 || p.R > 1e8) out.push(`${id} = ${formatEng(p.R, 'Ω')} is outside the range for a pot (1 Ω to 100 MΩ).`);
    if (!Number.isFinite(p.pos) || p.pos < 0 || p.pos > 1) out.push(`${id}'s wiper must be between 0 % and 100 %.`);
    if (!Number.isFinite(p.Pmax) || p.Pmax <= 0) out.push(`${id} needs a power rating above 0 W.`);
    return out;
  },
  paths: () => [['a', 'w'], ['w', 'b']],

  stamp(A, rhs, ctx) {
    const s = segments(ctx.params);
    stampAdmittance(A, ctx.node('a'), ctx.node('w'), 1 / s.aw);
    stampAdmittance(A, ctx.node('w'), ctx.node('b'), 1 / s.wb);
  },

  pinCurrents(ctx) {
    const s = segments(ctx.params);
    const iaw = ctx.v('a').sub(ctx.v('w')).scale(1 / s.aw);     // a → w
    const iwb = ctx.v('w').sub(ctx.v('b')).scale(1 / s.wb);     // w → b
    return { a: iaw, w: iwb.sub(iaw), b: iwb.neg() };
  },

  extra(ctx) {
    const s = segments(ctx.params);
    const vaw = ctx.v('a').sub(ctx.v('w')).re, vwb = ctx.v('w').sub(ctx.v('b')).re;
    return { Raw: s.aw, Rwb: s.wb, Vaw: vaw, Vwb: vwb, Iaw: vaw / s.aw, Iwb: vwb / s.wb, Vab: vaw + vwb };
  },

  checks(ctx, r) {
    const { R, Pmax } = ctx.params;
    const imax = Math.sqrt(Pmax / R);          // the most current any part of the track can carry
    const worst = Math.max(Math.abs(r.extra.Iaw), Math.abs(r.extra.Iwb));
    if (r.p > Pmax * 1.0001 || worst > imax * 1.0001) {
      return [{
        level: 'warning', code: 'overpower', ids: [ctx.id],
        message: `${ctx.id} is past its rating: ${formatEng(worst, 'A')} through its track, but a ${formatEng(Pmax, 'W')}, `
          + `${formatEng(R, 'Ω')} pot can carry only ${formatEng(imax, 'A')} anywhere along it. As a rheostat turned near one end, `
          + 'all of that current crowds into a short piece of track and burns it.',
      }];
    }
    return [];
  },
};
