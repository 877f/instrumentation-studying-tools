/* LED: anode a, cathode k. Current flows from a to k (the triangle points at the cathode bar).

   Model (piecewise linear, so the MNA solver stays linear):
     off      1 GΩ from a to k: reverse-biased or below V_f, it passes next to nothing
     on       V_f in series with R_ON (0.1 Ω): it drops about V_f whatever the current, the way the
              textbook treats it, so hand calculations with R = (V_s − V_f) ÷ I match to 3 figures
   The solver starts it off and flips it on (or back off) until the state agrees with the voltages,
   the same re-solve loop a bench supply uses for its current limit.

   Burning out is latched in params.burned, like the meter's blown fuse: trip() reports it after a solve
   and the bench sets it (js/core/trips.js). A burned LED is an open circuit until you press Replace.
     overdriven   forward current above Imax (absolute maximum, 30 mA by default)
     reversed     reverse voltage above Vrmax (5 V by default): reverse breakdown */

import { stampAdmittance, stampCurrent } from '../core/mna.js';
import { formatEng } from '../core/units.js';

export const R_ON = 0.1;
export const G_OFF = 1e-9;
/** Typical forward voltage for a 5 mm LED of each color, in volts. */
export const VF = { red: 2.0, orange: 2.1, yellow: 2.1, green: 2.2, blue: 3.2, white: 3.2 };
export const COLORS = Object.keys(VF);

const on = (ctx) => !ctx.params.burned && ctx.state.on;

export default {
  type: 'led',
  label: 'LED',
  prefix: 'LED',
  pins: ['a', 'k'],
  nonlinear: true,
  defaults: { color: 'red', Vf: VF.red, Irated: 0.02, Imax: 0.03, Vrmax: 5 },

  validate(p, id) {
    const out = [];
    if (!Number.isFinite(p.Vf) || p.Vf <= 0 || p.Vf > 10) out.push(`${id}'s forward voltage must be between 0 and 10 V.`);
    for (const [k, what] of [['Irated', 'rated current'], ['Imax', 'maximum current'], ['Vrmax', 'reverse voltage rating']]) {
      if (!Number.isFinite(p[k]) || p[k] <= 0) out.push(`${id}'s ${what} must be above 0.`);
    }
    return out;
  },
  paths: () => [['a', 'k']],
  initState: () => ({ on: false }),

  stamp(A, rhs, ctx) {
    const a = ctx.node('a'), k = ctx.node('k');
    if (on(ctx)) {
      // Norton form of V_f + R_ON: i(a→k) = (V_ak − V_f) ÷ R_ON
      stampAdmittance(A, a, k, 1 / R_ON);
      stampCurrent(rhs, k, a, ctx.params.Vf / R_ON);
    } else {
      stampAdmittance(A, a, k, G_OFF);
    }
  },

  pinCurrents(ctx) {
    const v = ctx.v('a').sub(ctx.v('k'));
    const i = on(ctx) ? v.sub(ctx.complex(ctx.params.Vf)).scale(1 / R_ON) : v.scale(G_OFF);
    return { a: i, k: i.neg() };
  },

  update(ctx) {
    if (ctx.params.burned) return false;
    const v = ctx.v('a').sub(ctx.v('k')).re;
    if (!ctx.state.on && v > ctx.params.Vf + 1e-9) { ctx.state.on = true; return true; }
    if (ctx.state.on && v < ctx.params.Vf - 1e-12) { ctx.state.on = false; return true; }
    return false;
  },

  extra(ctx, r) {
    return { lit: on(ctx) && r.i > 1e-4, on: on(ctx), burned: !!ctx.params.burned, brightness: on(ctx) ? Math.min(1.5, r.i / ctx.params.Irated) : 0 };
  },

  /** After a solve: a reason to burn out, or null. ratio ranks it against other trips (worst goes first). */
  trip(r, p) {
    if (p.burned) return null;
    if (r.i > p.Imax * 1.0001) {
      return { ratio: r.i / p.Imax, set: { burned: 'overdriven' },
        reason: `${formatEng(r.i, 'A')} through it, over its ${formatEng(p.Imax, 'A')} absolute maximum` };
    }
    if (-r.v > p.Vrmax * 1.0001) {
      return { ratio: -r.v / p.Vrmax, set: { burned: 'reversed' },
        reason: `${formatEng(-r.v, 'V')} across it backwards, over its ${formatEng(p.Vrmax, 'V')} reverse rating` };
    }
    return null;
  },

  checks(ctx, r) {
    const p = ctx.params;
    if (p.burned) {
      return [{ level: 'warning', code: 'led-burned', ids: [ctx.id], message: `${ctx.id} is burned out (${p.burned === 'reversed'
        ? 'reverse breakdown' : 'too much current'}), so it's an open circuit now. Fix the circuit, then replace it.` }];
    }
    if (r.i > p.Irated * 1.0001) {
      return [{ level: 'warning', code: 'led-over', ids: [ctx.id], message: `${ctx.id} has ${formatEng(r.i, 'A')} through it, over its `
        + `${formatEng(p.Irated, 'A')} rating. It's very bright and running hot, which shortens its life. Use a bigger series resistor.` }];
    }
    return [];
  },
};
