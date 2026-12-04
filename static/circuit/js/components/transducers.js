/* Resistive transducers: a physical input changes the resistance.

   RTD (resistance temperature detector), platinum Pt100 by default:
       R = R0 × (1 + α × T)          R0 = 100 Ω at 0 °C, α = 0.00385 per °C (the IEC 60751 value)
       This is the linear form taught in class; real platinum curves slightly above about 100 °C.
   Strain gauge, a foil gauge glued to a part that stretches or squeezes:
       R = R0 × (1 + GF × ε)         R0 = 120 Ω, gauge factor GF = 2.0, ε in strain (1 µε = 10⁻⁶)
       Positive strain is tension (stretching), negative is compression.

   Both are two-pin resistors as far as the solver is concerned, and both define resistance(), so the
   Wheatstone bridge finder treats them as bridge arms. The input (params.T or params.ue) is set with
   the slider in the inspector. */

import { stampAdmittance } from '../core/mna.js';
import { formatEng } from '../core/units.js';

export const rtdR = (p) => p.R0 * (1 + p.alpha * p.T);
export const gaugeR = (p) => p.R0 * (1 + p.GF * p.ue * 1e-6);

function resistive(base) {
  return {
    pins: ['a', 'b'],
    paths: () => [['a', 'b']],
    stamp(A, rhs, ctx) { stampAdmittance(A, ctx.node('a'), ctx.node('b'), 1 / base.resistance(ctx.params)); },
    pinCurrents(ctx) {
      const i = ctx.v('a').sub(ctx.v('b')).scale(1 / base.resistance(ctx.params));
      return { a: i, b: i.neg() };
    },
    extra: (ctx) => ({ R: base.resistance(ctx.params) }),
    ...base,
  };
}

export const rtd = resistive({
  type: 'rtd',
  label: 'RTD (temperature)',
  prefix: 'RTD',
  defaults: { R0: 100, alpha: 0.00385, T: 25 },
  range: { T: [-50, 300] },
  resistance: rtdR,
  validate(p, id) {
    const out = [];
    if (!(p.R0 > 0)) out.push(`${id} needs a resistance at 0 °C above 0 Ω.`);
    if (!(p.alpha > 0 && p.alpha < 0.1)) out.push(`${id}'s temperature coefficient must be between 0 and 0.1 per °C.`);
    if (!Number.isFinite(p.T) || p.T < -200 || p.T > 850) out.push(`${id}'s temperature must be between −200 °C and 850 °C.`);
    else if (!(rtdR(p) > 0)) out.push(`${id} would have no resistance at ${p.T} °C.`);
    return out;
  },
});

export const gauge = resistive({
  type: 'gauge',
  label: 'Strain gauge',
  prefix: 'SG',
  defaults: { R0: 120, GF: 2, ue: 0 },
  range: { ue: [-3000, 3000] },
  resistance: gaugeR,
  validate(p, id) {
    const out = [];
    if (!(p.R0 > 0)) out.push(`${id} needs an unstrained resistance above 0 Ω.`);
    if (!(p.GF > 0 && p.GF < 10)) out.push(`${id}'s gauge factor must be between 0 and 10.`);
    if (!Number.isFinite(p.ue) || Math.abs(p.ue) > 50000) out.push(`${id}'s strain must be within ±50 000 µε (a foil gauge fails long before).`);
    return out;
  },
  checks(ctx, r) {
    const p = ctx.params;
    // Excitation: foil gauges are usually run at a few volts; much more and they heat up and drift.
    if (Math.abs(r.v) > 10) {
      return [{ level: 'info', code: 'gauge-hot', ids: [ctx.id], message: `${ctx.id} has ${formatEng(Math.abs(r.v), 'V')} across it. `
        + 'Strain gauges are usually excited with a few volts; more makes them self-heat and drift.' }];
    }
    void p;
    return [];
  },
});
