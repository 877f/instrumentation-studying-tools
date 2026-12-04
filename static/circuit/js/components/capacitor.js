/* Capacitor: two plates, C farads between pins a and b.

   DC steady state (what the bench solves today): once it has charged, no current flows through a
   capacitor, so it's an open circuit. Its voltage is whatever the rest of the circuit puts across it.
   The RC panel (js/core/rc.js) shows how it gets there: it charges toward that voltage with τ = R × C.

   AC: this is where it plugs in. The solver already runs in complex numbers and passes ctx.omega
   (2πf); stamping the admittance jωC below is all a capacitor needs for an AC sweep. At DC (omega = 0)
   that admittance is 0, which is the open circuit above. When AC arrives, paths() should report a
   connection for omega > 0 too, so the floating-node check doesn't flag AC-coupled nodes. */

import { stampAdmittance } from '../core/mna.js';
import { formatEng } from '../core/units.js';

export default {
  type: 'capacitor',
  label: 'Capacitor',
  prefix: 'C',
  pins: ['a', 'b'],
  defaults: { C: 100e-6 },

  validate(p, id) {
    if (!Number.isFinite(p.C) || p.C <= 0) return [`${id} needs a capacitance above 0 F.`];
    if (p.C < 1e-12 || p.C > 10) return [`${id} = ${formatEng(p.C, 'F')} is outside what the bench handles (1 pF to 10 F).`];
    return [];
  },
  paths: () => [],                 // open at DC

  stamp(A, rhs, ctx) {
    // AC hook: Y = jωC. At DC ctx.omega is 0, so nothing is stamped: an open circuit.
    if (ctx.omega) stampAdmittance(A, ctx.node('a'), ctx.node('b'), ctx.complex(0, ctx.omega * ctx.params.C));
  },

  pinCurrents(ctx) {
    const i = ctx.omega ? ctx.v('a').sub(ctx.v('b')).mul(ctx.complex(0, ctx.omega * ctx.params.C)) : ctx.complex(0);
    return { a: i, b: i.neg() };
  },

  extra(ctx, r) {
    const C = ctx.params.C;
    return { Q: C * r.v, E: 0.5 * C * r.v * r.v };
  },
};
